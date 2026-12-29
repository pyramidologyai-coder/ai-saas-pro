-- 0073 · Payroll: pay records, a monthly run, approval, and payslips.
--
-- Until now the payroll agent was an FAQ persona forbidden to state any
-- figure, no business ran one, staff records held no salary, and payslips were
-- rows somebody had to type in (0057: "this product does not run payroll").
-- The HR agent read those payslips back; nothing produced them.
--
-- What this adds, on the same tag -> validate -> execute contract as HR:
--
--   pay_profiles   one per person: base monthly pay, fixed allowances, and the
--                  monthly statutory amounts (EPF, SOCSO, EIS, PCB; employee
--                  and employer shares) AS THE OWNER ENTERS THEM.
--   payroll_runs   one per business per month: draft, then approved.
--   payroll_lines  one per person per run, recomputed from the profile, the
--                  HR leave records and any adjustments until approval.
--   payslips.breakdown
--                  what made up the figures, so a payslip can be explained.
--
-- What this deliberately does not do: work out EPF, SOCSO, EIS or PCB. Those
-- follow KWSP and PERKESO tables and the LHDN schedule, which change, and a
-- wrong figure costs the business money and its staff their contributions.
-- Nothing in this codebase is a checked copy of those tables, so the amounts
-- are the owner's, entered once per person, and every draft says that they
-- are fixed and do not move with overtime, bonus or unpaid leave. Computing
-- them belongs in a later file, from sourced tables.
--
-- Unpaid leave comes from HR's approved 'unpaid' requests, counted as HR
-- counts them (calendar days, 0057), and is deducted at base pay / 26 per day,
-- the Employment Act's ordinary rate of pay for a monthly-paid employee. The
-- draft shows the days and the amount so the owner can correct either.
--
-- Who may do what is decided by the chat route (owner or manager for the team
-- functions, the signed-in person for their own payslip), and these functions
-- are callable by the service role only. Safe to run twice.

create table if not exists public.pay_profiles (
  staff_id        uuid primary key references public.staff(id) on delete cascade,
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  currency        text not null default 'MYR',
  base_monthly    numeric(12,2) not null default 0 check (base_monthly >= 0),
  allowances      numeric(12,2) not null default 0 check (allowances >= 0),
  epf_employee    numeric(12,2) not null default 0 check (epf_employee >= 0),
  socso_employee  numeric(12,2) not null default 0 check (socso_employee >= 0),
  eis_employee    numeric(12,2) not null default 0 check (eis_employee >= 0),
  pcb             numeric(12,2) not null default 0 check (pcb >= 0),
  epf_employer    numeric(12,2) not null default 0 check (epf_employer >= 0),
  socso_employer  numeric(12,2) not null default 0 check (socso_employer >= 0),
  eis_employer    numeric(12,2) not null default 0 check (eis_employer >= 0),
  updated_at      timestamptz not null default now(),
  updated_by      text
);
create index if not exists pay_profiles_tenant_idx on public.pay_profiles (tenant_id);

create table if not exists public.payroll_runs (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  period       text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status       text not null default 'draft' check (status in ('draft', 'approved')),
  created_at   timestamptz not null default now(),
  approved_at  timestamptz,
  approved_by  text,
  unique (tenant_id, period)
);

create table if not exists public.payroll_lines (
  id                  uuid primary key default gen_random_uuid(),
  run_id              uuid not null references public.payroll_runs(id) on delete cascade,
  tenant_id           uuid not null references public.tenants(id) on delete cascade,
  staff_id            uuid not null references public.staff(id) on delete cascade,
  base                numeric(12,2) not null default 0,
  allowances          numeric(12,2) not null default 0,
  unpaid_days         numeric(6,2)  not null default 0,
  unpaid_deduction    numeric(12,2) not null default 0,
  -- [{ "kind": "overtime" | "bonus" | "allowance" | "claim" | "deduction",
  --    "amount": 150.00, "note": "..." }], added by the owner through the agent
  adjustments         jsonb not null default '[]'::jsonb,
  earnings            numeric(12,2) not null default 0,
  reimbursements      numeric(12,2) not null default 0,
  statutory_employee  numeric(12,2) not null default 0,
  other_deductions    numeric(12,2) not null default 0,
  statutory_employer  numeric(12,2) not null default 0,
  net                 numeric(12,2) not null default 0,
  unique (run_id, staff_id)
);

alter table public.payslips add column if not exists breakdown jsonb;

alter table public.pay_profiles  enable row level security;
alter table public.payroll_runs  enable row level security;
alter table public.payroll_lines enable row level security;
revoke all on public.pay_profiles, public.payroll_runs, public.payroll_lines from anon, authenticated;
grant select, insert, update, delete on public.pay_profiles, public.payroll_runs, public.payroll_lines to service_role;

-- The person a name refers to, within one business. An exact name wins; else a
-- single name starting with it ("Far" for Farah). Two matches is an answer
-- too, so the agent can ask which one rather than paying the wrong person.
create or replace function payroll_staff(p_tenant uuid, p_name text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_name text := lower(trim(coalesce(p_name, ''))); v_ids uuid[]; v_names text[];
begin
  if v_name = '' then return json_build_object('ok', false, 'reason', 'name_required'); end if;
  select array_agg(id), array_agg(name) into v_ids, v_names
    from staff where tenant_id = p_tenant and status = 'active' and lower(name) = v_name;
  if coalesce(array_length(v_ids, 1), 0) = 0 then
    select array_agg(id), array_agg(name) into v_ids, v_names
      from staff where tenant_id = p_tenant and status = 'active' and lower(name) like v_name || '%';
  end if;
  if coalesce(array_length(v_ids, 1), 0) = 1 then
    return json_build_object('ok', true, 'id', v_ids[1], 'name', v_names[1]);
  end if;
  if coalesce(array_length(v_ids, 1), 0) > 1 then
    return json_build_object('ok', false, 'reason', 'ambiguous', 'names', to_json(v_names));
  end if;
  return json_build_object('ok', false, 'reason', 'no_such_staff', 'names',
    (select coalesce(json_agg(name order by name), '[]'::json) from staff
      where tenant_id = p_tenant and status = 'active'));
end $$;

-- Sets the figures given for one person; figures not given keep their value.
create or replace function payroll_set_profile(p_slug text, p_name text, p_fields json, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_who json; v_staff uuid; f text; v numeric; r pay_profiles;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  v_who := payroll_staff(v_tenant, p_name);
  if not (v_who->>'ok')::boolean then return v_who; end if;
  v_staff := (v_who->>'id')::uuid;

  -- Every figure must read as a number of 0 or more before anything is saved.
  foreach f in array array['base_monthly','allowances','epf_employee','socso_employee','eis_employee',
                           'pcb','epf_employer','socso_employer','eis_employer'] loop
    if p_fields->>f is not null then
      begin v := (p_fields->>f)::numeric;
      exception when others then return json_build_object('ok', false, 'reason', 'not_a_number', 'field', f); end;
      if v < 0 or v > 1000000 then return json_build_object('ok', false, 'reason', 'out_of_range', 'field', f); end if;
    end if;
  end loop;

  insert into pay_profiles (staff_id, tenant_id) values (v_staff, v_tenant) on conflict (staff_id) do nothing;
  update pay_profiles set
    base_monthly   = coalesce((p_fields->>'base_monthly')::numeric,   base_monthly),
    allowances     = coalesce((p_fields->>'allowances')::numeric,     allowances),
    epf_employee   = coalesce((p_fields->>'epf_employee')::numeric,   epf_employee),
    socso_employee = coalesce((p_fields->>'socso_employee')::numeric, socso_employee),
    eis_employee   = coalesce((p_fields->>'eis_employee')::numeric,   eis_employee),
    pcb            = coalesce((p_fields->>'pcb')::numeric,            pcb),
    epf_employer   = coalesce((p_fields->>'epf_employer')::numeric,   epf_employer),
    socso_employer = coalesce((p_fields->>'socso_employer')::numeric, socso_employer),
    eis_employer   = coalesce((p_fields->>'eis_employer')::numeric,   eis_employer),
    updated_at = now(), updated_by = left(p_actor, 80)
   where staff_id = v_staff
  returning * into r;

  return json_build_object('ok', true, 'name', v_who->>'name', 'currency', r.currency,
    'base_monthly', r.base_monthly, 'allowances', r.allowances,
    'epf_employee', r.epf_employee, 'socso_employee', r.socso_employee, 'eis_employee', r.eis_employee,
    'pcb', r.pcb, 'epf_employer', r.epf_employer, 'socso_employer', r.socso_employer,
    'eis_employer', r.eis_employer);
end $$;

-- Recomputes one line from its profile, the leave records and its adjustments.
create or replace function payroll_recalc(p_line uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l payroll_lines; r payroll_runs; p pay_profiles; v_start date; v_end date; v_days numeric;
  v_extra numeric; v_claims numeric; v_deduct numeric;
begin
  select * into l from payroll_lines where id = p_line;
  select * into r from payroll_runs where id = l.run_id;
  if r.status <> 'draft' then return; end if;
  select * into p from pay_profiles where staff_id = l.staff_id;

  v_start := to_date(r.period || '-01', 'YYYY-MM-DD');
  v_end := (v_start + interval '1 month - 1 day')::date;
  -- Approved unpaid leave overlapping the month, prorated by the calendar days
  -- that fall inside it, the same way HR counted the request.
  select coalesce(sum(lr.days * (least(lr.end_date, v_end) - greatest(lr.start_date, v_start) + 1)::numeric
                      / nullif(lr.end_date - lr.start_date + 1, 0)), 0)
    into v_days
    from leave_requests lr
   where lr.staff_id = l.staff_id and lr.status = 'approved' and lr.leave_type = 'unpaid'
     and lr.start_date <= v_end and lr.end_date >= v_start;

  select coalesce(sum((a->>'amount')::numeric) filter (where a->>'kind' in ('overtime','bonus','allowance')), 0),
         coalesce(sum((a->>'amount')::numeric) filter (where a->>'kind' = 'claim'), 0),
         coalesce(sum((a->>'amount')::numeric) filter (where a->>'kind' = 'deduction'), 0)
    into v_extra, v_claims, v_deduct
    from jsonb_array_elements(l.adjustments) a;

  update payroll_lines set
    base = coalesce(p.base_monthly, 0),
    allowances = coalesce(p.allowances, 0),
    unpaid_days = round(v_days, 2),
    unpaid_deduction = round(coalesce(p.base_monthly, 0) / 26 * v_days, 2),
    earnings = coalesce(p.base_monthly, 0) + coalesce(p.allowances, 0) + v_extra
               - round(coalesce(p.base_monthly, 0) / 26 * v_days, 2),
    reimbursements = v_claims,
    statutory_employee = coalesce(p.epf_employee, 0) + coalesce(p.socso_employee, 0)
                         + coalesce(p.eis_employee, 0) + coalesce(p.pcb, 0),
    other_deductions = v_deduct,
    statutory_employer = coalesce(p.epf_employer, 0) + coalesce(p.socso_employer, 0) + coalesce(p.eis_employer, 0)
   where id = p_line;
  update payroll_lines set net = earnings + reimbursements - statutory_employee - other_deductions where id = p_line;
end $$;

-- The run as the agent reads it out: one numbered line per person, totals, and
-- who has no pay record. Numbers are positions in name order, the same
-- numbered-list contract as HR's leave list; no id reaches the model.
create or replace function payroll_view(p_run uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ok', true, 'period', r.period, 'status', r.status,
    'approved_at', to_char(r.approved_at at time zone 'Asia/Kuala_Lumpur', 'DD Mon YYYY'),
    'currency', 'MYR',
    'lines', coalesce((select json_agg(x order by x.ref) from (
        select row_number() over (order by s.name, s.id) as ref, s.name,
               l.base, l.allowances, l.unpaid_days, l.unpaid_deduction, l.adjustments,
               l.earnings, l.reimbursements, l.statutory_employee, l.other_deductions,
               l.statutory_employer, l.net
          from payroll_lines l join staff s on s.id = l.staff_id
         where l.run_id = r.id) x), '[]'::json),
    'total_net', (select coalesce(sum(net), 0) from payroll_lines where run_id = r.id),
    'total_employer', (select coalesce(sum(statutory_employer), 0) from payroll_lines where run_id = r.id),
    'total_cost', (select coalesce(sum(earnings + reimbursements + statutory_employer), 0) from payroll_lines where run_id = r.id),
    'missing', (select coalesce(json_agg(s.name order by s.name), '[]'::json) from staff s
                 where s.tenant_id = r.tenant_id and s.status = 'active' and s.role <> 'owner'
                   and not exists (select 1 from pay_profiles p where p.staff_id = s.id)))
  from payroll_runs r where r.id = p_run;
$$;

-- Opens or refreshes the month's draft. Everyone active with a pay record gets
-- a line; a line whose person no longer has one is dropped. Adjustments
-- already made are kept. An approved month is shown, never changed.
create or replace function payroll_prepare(p_slug text, p_period text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_run payroll_runs; l record;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  if coalesce(p_period, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    return json_build_object('ok', false, 'reason', 'bad_month');
  end if;

  insert into payroll_runs (tenant_id, period) values (v_tenant, p_period) on conflict (tenant_id, period) do nothing;
  select * into v_run from payroll_runs where tenant_id = v_tenant and period = p_period;
  if v_run.status = 'draft' then
    insert into payroll_lines (run_id, tenant_id, staff_id)
    select v_run.id, v_tenant, p.staff_id
      from pay_profiles p join staff s on s.id = p.staff_id
     where p.tenant_id = v_tenant and s.status = 'active'
    on conflict (run_id, staff_id) do nothing;
    delete from payroll_lines pl
     where pl.run_id = v_run.id
       and not exists (select 1 from pay_profiles p join staff s on s.id = p.staff_id
                        where p.staff_id = pl.staff_id and s.status = 'active');
    for l in select id from payroll_lines where run_id = v_run.id loop
      perform payroll_recalc(l.id);
    end loop;
  end if;
  return payroll_view(v_run.id);
end $$;

-- Adds overtime, a bonus, an allowance, a claim or a deduction to one person's
-- line in a draft, by their number in the list just shown.
create or replace function payroll_adjust(p_slug text, p_period text, p_ref int, p_kind text, p_amount numeric, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare v_run payroll_runs; v_line uuid; v_name text;
begin
  select r.* into v_run from payroll_runs r join tenants t on t.id = r.tenant_id
   where t.slug = p_slug and r.period = p_period;
  if v_run.id is null then return json_build_object('ok', false, 'reason', 'no_run'); end if;
  if v_run.status <> 'draft' then return json_build_object('ok', false, 'reason', 'already_approved'); end if;
  if p_kind not in ('overtime','bonus','allowance','claim','deduction') then
    return json_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;

  select x.id, x.name into v_line, v_name from (
    select l.id, s.name, row_number() over (order by s.name, s.id) as ref
      from payroll_lines l join staff s on s.id = l.staff_id where l.run_id = v_run.id) x
   where x.ref = p_ref;
  if v_line is null then return json_build_object('ok', false, 'reason', 'no_such_line'); end if;

  update payroll_lines set adjustments = adjustments || jsonb_build_array(jsonb_build_object(
           'kind', p_kind, 'amount', round(p_amount, 2), 'note', left(coalesce(p_note, ''), 120)))
   where id = v_line;
  perform payroll_recalc(v_line);
  return json_build_object('ok', true, 'name', v_name, 'kind', p_kind, 'amount', round(p_amount, 2),
    'view', payroll_view(v_run.id));
end $$;

-- Approves the month and issues a payslip to everyone on it. p_expected_net is
-- the total the owner was told and said yes to: if the draft has changed since
-- (a new adjustment, a leave decision), the totals differ and nothing is
-- approved, the same reason a booking is read back before it is made.
create or replace function payroll_approve(p_slug text, p_period text, p_expected_net numeric, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_run payroll_runs; v_total numeric; v_count int;
begin
  select r.* into v_run from payroll_runs r join tenants t on t.id = r.tenant_id
   where t.slug = p_slug and r.period = p_period;
  if v_run.id is null then return json_build_object('ok', false, 'reason', 'no_run'); end if;
  if v_run.status <> 'draft' then return json_build_object('ok', false, 'reason', 'already_approved'); end if;

  select coalesce(sum(net), 0), count(*) into v_total, v_count from payroll_lines where run_id = v_run.id;
  if v_count = 0 then return json_build_object('ok', false, 'reason', 'empty'); end if;
  if p_expected_net is null or round(p_expected_net, 2) <> round(v_total, 2) then
    return json_build_object('ok', false, 'reason', 'total_changed', 'total_net', v_total);
  end if;

  insert into payslips (tenant_id, staff_id, period, currency, gross, deductions, net, issued_at, breakdown)
  select l.tenant_id, l.staff_id, v_run.period, 'MYR',
         l.earnings + l.reimbursements, l.statutory_employee + l.other_deductions, l.net, now(),
         jsonb_build_object('base', l.base, 'allowances', l.allowances,
           'unpaid_days', l.unpaid_days, 'unpaid_deduction', l.unpaid_deduction,
           'adjustments', l.adjustments, 'reimbursements', l.reimbursements,
           'epf', p.epf_employee, 'socso', p.socso_employee, 'eis', p.eis_employee, 'pcb', p.pcb,
           'other_deductions', l.other_deductions,
           'employer', jsonb_build_object('epf', p.epf_employer, 'socso', p.socso_employer, 'eis', p.eis_employer))
    from payroll_lines l left join pay_profiles p on p.staff_id = l.staff_id
   where l.run_id = v_run.id
  on conflict (staff_id, period) do update
     set gross = excluded.gross, deductions = excluded.deductions, net = excluded.net,
         issued_at = excluded.issued_at, breakdown = excluded.breakdown;

  update payroll_runs set status = 'approved', approved_at = now(), approved_by = left(p_actor, 80)
   where id = v_run.id;
  return json_build_object('ok', true, 'period', v_run.period, 'payslips', v_count, 'total_net', v_total);
end $$;

-- 0057's read-back, now with what made up the figures. Same signature and
-- fields as before, plus breakdown.
create or replace function staff_payslip(p_staff_id uuid, p_period text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v record; v_period text;
begin
  if p_staff_id is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;
  v_period := nullif(trim(coalesce(p_period, '')), '');

  select period, currency, gross, deductions, net, breakdown into v
  from payslips
  where staff_id = p_staff_id
    and (v_period is null or period = v_period)
  order by period desc
  limit 1;

  if v.period is null then
    return json_build_object('ok', false, 'reason', 'none');
  end if;

  return json_build_object('ok', true, 'period', v.period, 'currency', v.currency,
    'gross', v.gross, 'deductions', v.deductions, 'net', v.net, 'breakdown', v.breakdown);
end; $$;

revoke all on function payroll_staff(uuid, text), payroll_set_profile(text, text, json, text),
  payroll_recalc(uuid), payroll_view(uuid), payroll_prepare(text, text),
  payroll_adjust(text, text, int, text, numeric, text), payroll_approve(text, text, numeric, text),
  staff_payslip(uuid, text)
  from public, anon, authenticated;
grant execute on function payroll_staff(uuid, text), payroll_set_profile(text, text, json, text),
  payroll_recalc(uuid), payroll_view(uuid), payroll_prepare(text, text),
  payroll_adjust(text, text, int, text, numeric, text), payroll_approve(text, text, numeric, text),
  staff_payslip(uuid, text)
  to service_role;

-- CHECK: a profile is set by name, a draft computes net from it, an adjustment
-- moves it, approval refuses a stale total and accepts the right one, issues a
-- payslip the person can read back with its breakdown, and the approved month
-- can no longer change. Everything is undone.
do $$
declare r json; v_staff uuid; v_net numeric;
begin
  if not exists (select 1 from staff s join tenants t on t.id = s.tenant_id
                  where t.slug = 'damai-clinic' and s.name = 'Farah') then return; end if;

  r := payroll_set_profile('damai-clinic', 'farah', json_build_object('base_monthly', 3000, 'allowances', 200,
         'epf_employee', 330, 'socso_employee', 15, 'eis_employee', 6, 'pcb', 0, 'epf_employer', 390), '0073');
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0073: profile not set: %', r; end if;
  r := payroll_set_profile('damai-clinic', 'nobody-here', json_build_object('base_monthly', 1), '0073');
  if r->>'reason' is distinct from 'no_such_staff' then raise exception '0073: unknown name accepted: %', r; end if;
  r := payroll_set_profile('damai-clinic', 'farah', json_build_object('base_monthly', 'lots'), '0073');
  if r->>'reason' is distinct from 'not_a_number' then raise exception '0073: a word was taken as pay: %', r; end if;

  r := payroll_prepare('damai-clinic', '2031-01');
  select (x->>'net')::numeric into v_net from json_array_elements(r->'lines') x where x->>'name' = 'Farah';
  -- 3000 + 200 - (330 + 15 + 6 + 0) = 2849
  if v_net is distinct from 2849 then raise exception '0073: draft net % for Farah, expected 2849: %', v_net, r; end if;

  r := payroll_adjust('damai-clinic', '2031-01',
         (select (x->>'ref')::int from json_array_elements(payroll_prepare('damai-clinic','2031-01')->'lines') x where x->>'name' = 'Farah'),
         'overtime', 150, 'probe');
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0073: adjustment failed: %', r; end if;

  r := payroll_approve('damai-clinic', '2031-01', 2849, '0073');
  if r->>'reason' is distinct from 'total_changed' then raise exception '0073: a stale total was approved: %', r; end if;
  r := payroll_approve('damai-clinic', '2031-01', 2999, '0073');
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0073: approval failed: %', r; end if;

  select id into v_staff from staff s where s.name = 'Farah'
     and s.tenant_id = (select id from tenants where slug = 'damai-clinic');
  r := staff_payslip(v_staff, '2031-01');
  if (r->>'net')::numeric is distinct from 2999 or r->'breakdown'->>'epf' is null then
    raise exception '0073: payslip not issued as computed: %', r;
  end if;
  r := payroll_adjust('damai-clinic', '2031-01', 1, 'bonus', 10, 'x');
  if r->>'reason' is distinct from 'already_approved' then raise exception '0073: an approved month changed: %', r; end if;

  raise exception using errcode = 'P0073', message = 'probe done';
exception when sqlstate 'P0073' then null;
end $$;
