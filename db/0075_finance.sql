-- 0075 · Finance: expenses, staff claims that reach payroll, and the month's money.
--
-- Revenue already has a home: invoices (0018) and the owner assistant's
-- figures (0029). Money going out had none. A clinic's owner could ask Rami
-- what came in this month and nobody could say what went out, so there was no
-- answer to the question an owner actually asks, "what's left?".
--
-- What this adds, on the same tag -> validate -> execute contract as payroll:
--
--   expenses   one row per amount spent. Either a business expense the owner
--              or a manager records (status 'recorded'), or a claim a member
--              of staff files for money they paid themselves ('pending', then
--              'approved' or 'rejected').
--
-- An approved claim is paid through payroll: payroll_recalc (0073) now counts
-- the person's approved, not-yet-paid claims as reimbursements, and approving
-- the month marks them paid in it (paid_in). A claim is therefore paid once,
-- in the first month approved after it, and never typed in twice.
--
-- finance_month is arithmetic on what is recorded here, not accounts: money
-- in is invoices paid that month; money out is recorded expenses, approved
-- claims, and the month's payroll cost if a run exists. It says which parts
-- are missing rather than reporting a profit built on nothing.
--
-- Also fixes payroll_approve from 0073: it compared the total stored when the
-- draft was last shown, so unpaid leave approved in HR afterwards would not be
-- deducted. It now recomputes the month first, so a changed total is refused.
--
-- Callable by the service role only; who may do what is the chat route's
-- decision, as in 0057 and 0073. Safe to run twice.

create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  staff_id    uuid references public.staff(id) on delete set null,
  kind        text not null check (kind in ('expense', 'claim')),
  spent_on    date not null,
  category    text not null default 'other',
  supplier    text,
  amount      numeric(12,2) not null check (amount > 0 and amount <= 1000000),
  currency    text not null default 'MYR',
  note        text,
  status      text not null check (status in ('recorded', 'pending', 'approved', 'rejected')),
  decided_by  text,
  decided_at  timestamptz,
  paid_in     text check (paid_in ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  created_by  text,
  created_at  timestamptz not null default now(),
  constraint expense_claim_has_staff check (kind = 'expense' or staff_id is not null),
  constraint expense_status_by_kind check (
    (kind = 'expense' and status = 'recorded') or
    (kind = 'claim' and status in ('pending', 'approved', 'rejected')))
);
create index if not exists expenses_tenant_month_idx on public.expenses (tenant_id, spent_on);
create index if not exists expenses_claims_idx on public.expenses (staff_id, status) where kind = 'claim';

alter table public.expenses enable row level security;
revoke all on public.expenses from anon, authenticated;
grant select, insert, update, delete on public.expenses to service_role;

-- A category is a short lowercase word or two; anything else becomes 'other'
-- rather than a refusal, so a claim is never lost over its label.
create or replace function finance_category(p text)
returns text language sql immutable set search_path = public as $$
  select coalesce(nullif(left(regexp_replace(lower(trim(coalesce(p, ''))), '[^a-z0-9 &/-]', '', 'g'), 40), ''), 'other');
$$;

-- A date the agent wrote, or today in the business's own time zone. A date
-- more than a year back or any day ahead is refused: both are typing errors
-- far more often than real spending.
create or replace function finance_date(p_tenant uuid, p text)
returns date language plpgsql stable set search_path = public as $$
declare v_today date; v date;
begin
  select (now() at time zone coalesce(timezone, 'Asia/Kuala_Lumpur'))::date into v_today from tenants where id = p_tenant;
  if nullif(trim(coalesce(p, '')), '') is null then return v_today; end if;
  begin v := trim(p)::date; exception when others then return null; end;
  if v > v_today or v < v_today - 366 then return null; end if;
  return v;
end $$;

create or replace function finance_record_expense(p_slug text, p_payload json, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_amount numeric; v_date date; v_row expenses;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  begin v_amount := round((p_payload->>'amount')::numeric, 2);
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;
  v_date := finance_date(v_tenant, p_payload->>'date');
  if v_date is null then return json_build_object('ok', false, 'reason', 'bad_date'); end if;

  insert into expenses (tenant_id, kind, spent_on, category, supplier, amount, note, status, created_by)
  values (v_tenant, 'expense', v_date, finance_category(p_payload->>'category'),
          nullif(left(trim(coalesce(p_payload->>'supplier', '')), 80), ''), v_amount,
          nullif(left(trim(coalesce(p_payload->>'note', '')), 200), ''), 'recorded', left(p_actor, 80))
  returning * into v_row;
  return json_build_object('ok', true, 'amount', v_row.amount, 'category', v_row.category,
    'supplier', v_row.supplier, 'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
end $$;

-- A member of staff claims back money they spent. The owner and managers are
-- told by email, the same outbox path a leave request uses (0057).
create or replace function file_claim(p_staff_id uuid, p_payload json)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_name text; v_amount numeric; v_date date; v_row expenses;
begin
  select tenant_id, name into v_tenant, v_name from staff where id = p_staff_id and status = 'active';
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;
  begin v_amount := round((p_payload->>'amount')::numeric, 2);
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;
  v_date := finance_date(v_tenant, p_payload->>'date');
  if v_date is null then return json_build_object('ok', false, 'reason', 'bad_date'); end if;

  insert into expenses (tenant_id, staff_id, kind, spent_on, category, amount, note, status, created_by)
  values (v_tenant, p_staff_id, 'claim', v_date, finance_category(p_payload->>'category'), v_amount,
          nullif(left(trim(coalesce(p_payload->>'note', '')), 200), ''), 'pending', 's.' || p_staff_id)
  returning * into v_row;

  insert into outbox (tenant_id, booking_id, source, to_address, subject, body, send_after)
  select v_tenant, null, 'expense_claim', e,
    'Expense claim: ' || v_name,
    v_name || ' has claimed MYR ' || to_char(v_row.amount, 'FM999G999G990D00') || ' for ' || v_row.category ||
    ', spent ' || to_char(v_row.spent_on, 'DD Mon YYYY') || '.' ||
    coalesce(E'\nNote: ' || v_row.note, '') || E'\n' ||
    'Ask your finance assistant to approve or decline it.',
    now()
  from (
    select s.email as e from staff s
     where s.tenant_id = v_tenant and s.role in ('owner', 'manager')
       and s.status = 'active' and s.email is not null
    union
    select t.email from tenants t
     where t.id = v_tenant and t.email is not null and t.email not like '%.local'
  ) x where e is not null
  on conflict do nothing;

  return json_build_object('ok', true, 'amount', v_row.amount, 'category', v_row.category,
    'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
end $$;

-- The person's own claims, newest first, with where each one stands.
create or replace function my_claims(p_staff_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ok', true, 'claims', coalesce((select json_agg(x order by x.created_at desc) from (
    select e.amount, e.category, to_char(e.spent_on, 'DD Mon YYYY') as date, e.status, e.paid_in, e.created_at
      from expenses e where e.staff_id = p_staff_id and e.kind = 'claim'
     order by e.created_at desc limit 10) x), '[]'::json));
$$;

-- Claims waiting on a decision, numbered in the order they were filed. The
-- numbers are what the agent quotes back; no id reaches the model.
create or replace function pending_claims(p_slug text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ok', true, 'pending', coalesce((select json_agg(x order by x.ref) from (
    select row_number() over (order by e.created_at, e.id) as ref, s.name as who, e.amount, e.category,
           to_char(e.spent_on, 'DD Mon YYYY') as date, e.note
      from expenses e join staff s on s.id = e.staff_id join tenants t on t.id = e.tenant_id
     where t.slug = p_slug and e.kind = 'claim' and e.status = 'pending') x), '[]'::json));
$$;

create or replace function decide_claim(p_slug text, p_ref int, p_decision text, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_who text; v_amount numeric; v_status text;
begin
  v_status := case lower(coalesce(p_decision, '')) when 'approve' then 'approved' when 'approved' then 'approved'
                when 'reject' then 'rejected' when 'rejected' then 'rejected' when 'decline' then 'rejected'
                when 'declined' then 'rejected' end;
  if v_status is null then return json_build_object('ok', false, 'reason', 'bad_decision'); end if;

  select x.id, x.who, x.amount into v_id, v_who, v_amount from (
    select e.id, s.name as who, e.amount, row_number() over (order by e.created_at, e.id) as ref
      from expenses e join staff s on s.id = e.staff_id join tenants t on t.id = e.tenant_id
     where t.slug = p_slug and e.kind = 'claim' and e.status = 'pending') x
   where x.ref = p_ref;
  if v_id is null then return json_build_object('ok', false, 'reason', 'no_such_claim'); end if;

  -- status = 'pending' again here, so two managers deciding the same claim at
  -- once cannot both succeed.
  update expenses set status = v_status, decided_by = left(p_actor, 80), decided_at = now()
   where id = v_id and status = 'pending';
  if not found then return json_build_object('ok', false, 'reason', 'no_such_claim'); end if;
  return json_build_object('ok', true, 'who', v_who, 'amount', v_amount, 'status', v_status);
end $$;

-- The month's money, from what is recorded here. Each part says whether it
-- has anything in it, so the agent can say what is missing.
create or replace function finance_month(p_slug text, p_period text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_tenant uuid; v_start date; v_end date; v_in numeric; v_in_n int; v_unpaid numeric; v_unpaid_n int;
  v_exp numeric; v_claims numeric; v_cats json; v_run payroll_runs; v_pay numeric;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  if coalesce(p_period, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    return json_build_object('ok', false, 'reason', 'bad_month');
  end if;
  v_start := to_date(p_period || '-01', 'YYYY-MM-DD');
  v_end := (v_start + interval '1 month - 1 day')::date;

  select coalesce(sum(amount), 0), count(*) into v_in, v_in_n from invoices
   where tenant_id = v_tenant and status = 'paid'
     and (paid_at at time zone 'Asia/Kuala_Lumpur')::date between v_start and v_end;
  select coalesce(sum(amount), 0), count(*) into v_unpaid, v_unpaid_n from invoices
   where tenant_id = v_tenant and status = 'unpaid' and issued_on <= v_end;

  select coalesce(sum(amount) filter (where kind = 'expense'), 0),
         coalesce(sum(amount) filter (where kind = 'claim' and status = 'approved'), 0)
    into v_exp, v_claims
    from expenses where tenant_id = v_tenant and spent_on between v_start and v_end;
  select coalesce(json_agg(json_build_object('category', category, 'amount', total) order by total desc), '[]'::json)
    into v_cats from (
      select category, sum(amount) as total from expenses
       where tenant_id = v_tenant and spent_on between v_start and v_end
         and (kind = 'expense' or status = 'approved')
       group by category) c;

  select * into v_run from payroll_runs where tenant_id = v_tenant and period = p_period;
  if v_run.id is not null then
    -- Earnings plus the employer's share. Reimbursements are left out: those
    -- are the approved claims, already counted on the claims line above.
    select coalesce(sum(earnings + statutory_employer), 0) into v_pay from payroll_lines where run_id = v_run.id;
  end if;

  return json_build_object('ok', true, 'period', p_period,
    'money_in', v_in, 'paid_invoices', v_in_n,
    'unpaid', v_unpaid, 'unpaid_invoices', v_unpaid_n,
    'expenses', v_exp, 'claims', v_claims, 'by_category', v_cats,
    'payroll', v_pay, 'payroll_status', v_run.status,
    'money_out', v_exp + v_claims + coalesce(v_pay, 0),
    'left', v_in - (v_exp + v_claims + coalesce(v_pay, 0)));
end $$;

-- 0073's line computation, now counting the person's approved claims that are
-- not yet paid (or were paid in this very month) as reimbursements. Otherwise
-- unchanged.
create or replace function payroll_recalc(p_line uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l payroll_lines; r payroll_runs; p pay_profiles; v_start date; v_end date; v_days numeric;
  v_extra numeric; v_claims numeric; v_deduct numeric; v_staff_claims numeric;
begin
  select * into l from payroll_lines where id = p_line;
  select * into r from payroll_runs where id = l.run_id;
  if r.status <> 'draft' then return; end if;
  select * into p from pay_profiles where staff_id = l.staff_id;

  v_start := to_date(r.period || '-01', 'YYYY-MM-DD');
  v_end := (v_start + interval '1 month - 1 day')::date;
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

  -- Claims spent up to the end of this month, approved, and not paid in
  -- another month. A claim for next month's spending waits for next month.
  select coalesce(sum(amount), 0) into v_staff_claims from expenses
   where staff_id = l.staff_id and kind = 'claim' and status = 'approved'
     and spent_on <= v_end and (paid_in is null or paid_in = r.period);

  update payroll_lines set
    base = coalesce(p.base_monthly, 0),
    allowances = coalesce(p.allowances, 0),
    unpaid_days = round(v_days, 2),
    unpaid_deduction = round(coalesce(p.base_monthly, 0) / 26 * v_days, 2),
    earnings = coalesce(p.base_monthly, 0) + coalesce(p.allowances, 0) + v_extra
               - round(coalesce(p.base_monthly, 0) / 26 * v_days, 2),
    reimbursements = v_claims + v_staff_claims,
    statutory_employee = coalesce(p.epf_employee, 0) + coalesce(p.socso_employee, 0)
                         + coalesce(p.eis_employee, 0) + coalesce(p.pcb, 0),
    other_deductions = v_deduct,
    statutory_employer = coalesce(p.epf_employer, 0) + coalesce(p.socso_employer, 0) + coalesce(p.eis_employer, 0)
   where id = p_line;
  update payroll_lines set net = earnings + reimbursements - statutory_employee - other_deductions where id = p_line;
end $$;

-- 0073's approval, now recomputing the month before comparing totals, and
-- marking the claims it pays.
create or replace function payroll_approve(p_slug text, p_period text, p_expected_net numeric, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_run payroll_runs; v_total numeric; v_count int; v_end date;
begin
  select r.* into v_run from payroll_runs r join tenants t on t.id = r.tenant_id
   where t.slug = p_slug and r.period = p_period;
  if v_run.id is null then return json_build_object('ok', false, 'reason', 'no_run'); end if;
  if v_run.status <> 'draft' then return json_build_object('ok', false, 'reason', 'already_approved'); end if;

  -- Bring the draft up to date: leave decided, claims approved or pay changed
  -- since it was shown all move the total, and then the comparison refuses.
  perform payroll_prepare(p_slug, p_period);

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

  v_end := (to_date(v_run.period || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date;
  update expenses e set paid_in = v_run.period
   where e.kind = 'claim' and e.status = 'approved' and e.paid_in is null and e.spent_on <= v_end
     and e.staff_id in (select staff_id from payroll_lines where run_id = v_run.id);

  update payroll_runs set status = 'approved', approved_at = now(), approved_by = left(p_actor, 80)
   where id = v_run.id;
  return json_build_object('ok', true, 'period', v_run.period, 'payslips', v_count, 'total_net', v_total);
end $$;

revoke all on function finance_category(text), finance_date(uuid, text),
  finance_record_expense(text, json, text), file_claim(uuid, json), my_claims(uuid),
  pending_claims(text), decide_claim(text, int, text, text), finance_month(text, text),
  payroll_recalc(uuid), payroll_approve(text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function finance_category(text), finance_date(uuid, text),
  finance_record_expense(text, json, text), file_claim(uuid, json), my_claims(uuid),
  pending_claims(text), decide_claim(text, int, text, text), finance_month(text, text),
  payroll_recalc(uuid), payroll_approve(text, text, numeric, text)
  to service_role;

-- CHECK: an expense is recorded and a bad one refused; a claim is filed,
-- listed, approved, carried into payroll as a reimbursement and marked paid
-- by the approval, and not carried into the next month; approval refuses a
-- total made stale by leave approved after the draft was shown; the month's
-- money adds up. Everything is undone.
do $$
declare r json; v_farah uuid; v_kai uuid; v_net numeric; v_today date;
begin
  select s.id into v_farah from staff s join tenants t on t.id = s.tenant_id where t.slug = 'damai-clinic' and s.name = 'Farah';
  select s.id into v_kai from staff s join tenants t on t.id = s.tenant_id where t.slug = 'damai-clinic' and s.name = 'Kai';
  if v_farah is null or v_kai is null then return; end if;
  v_today := (now() at time zone 'Asia/Kuala_Lumpur')::date;

  r := finance_record_expense('damai-clinic', json_build_object('amount', '420.50', 'category', 'Supplies',
         'supplier', 'MedSupply', 'date', v_today::text), '0075');
  if not coalesce((r->>'ok')::boolean, false) or r->>'category' <> 'supplies' then raise exception '0075: expense: %', r; end if;
  r := finance_record_expense('damai-clinic', json_build_object('amount', 'lots'), '0075');
  if r->>'reason' is distinct from 'bad_amount' then raise exception '0075: a word was taken as money: %', r; end if;
  r := finance_record_expense('damai-clinic', json_build_object('amount', 10, 'date', (v_today + 3)::text), '0075');
  if r->>'reason' is distinct from 'bad_date' then raise exception '0075: a future date was accepted: %', r; end if;

  r := file_claim(v_farah, json_build_object('amount', 85, 'category', 'travel', 'note', 'Grab to supplier'));
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0075: claim: %', r; end if;
  r := pending_claims('damai-clinic');
  if json_array_length(r->'pending') < 1 then raise exception '0075: claim not listed: %', r; end if;
  r := decide_claim('damai-clinic', json_array_length(r->'pending'), 'approve', '0075');
  if r->>'status' is distinct from 'approved' then raise exception '0075: claim not approved: %', r; end if;
  r := decide_claim('damai-clinic', 999, 'approve', '0075');
  if r->>'reason' is distinct from 'no_such_claim' then raise exception '0075: a missing claim was decided: %', r; end if;

  perform payroll_set_profile('damai-clinic', 'farah', json_build_object('base_monthly', 2600), '0075');
  perform payroll_set_profile('damai-clinic', 'kai', json_build_object('base_monthly', 2600), '0075');
  r := payroll_prepare('damai-clinic', to_char(v_today, 'YYYY-MM'));
  select (x->>'net')::numeric into v_net from json_array_elements(r->'lines') x where x->>'name' = 'Farah';
  if v_net is distinct from 2685 then raise exception '0075: claim not in payroll, net %: %', v_net, r; end if;

  -- Leave approved after the draft was shown: 2 days at 2600/26 = 200 off Kai.
  insert into leave_requests (tenant_id, staff_id, leave_type, start_date, end_date, days, status)
  values ((select tenant_id from staff where id = v_kai), v_kai, 'unpaid',
          date_trunc('month', v_today)::date, date_trunc('month', v_today)::date + 1, 2, 'approved');
  r := payroll_approve('damai-clinic', to_char(v_today, 'YYYY-MM'), 5285, '0075');
  if r->>'reason' is distinct from 'total_changed' or (r->>'total_net')::numeric <> 5085 then
    raise exception '0075: stale total not caught: %', r;
  end if;
  r := payroll_approve('damai-clinic', to_char(v_today, 'YYYY-MM'), 5085, '0075');
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0075: approval: %', r; end if;
  if not exists (select 1 from expenses where staff_id = v_farah and paid_in = to_char(v_today, 'YYYY-MM')) then
    raise exception '0075: claim not marked paid';
  end if;

  r := payroll_prepare('damai-clinic', to_char(v_today + interval '1 month', 'YYYY-MM'));
  select (x->>'net')::numeric into v_net from json_array_elements(r->'lines') x where x->>'name' = 'Farah';
  if v_net is distinct from 2600 then raise exception '0075: claim paid twice, net %', v_net; end if;

  r := finance_month('damai-clinic', to_char(v_today, 'YYYY-MM'));
  -- out = 420.50 expense + 85 claim + payroll earnings (2600 + 2400) = 5505.50
  if (r->>'money_out')::numeric is distinct from 5505.50 then raise exception '0075: month money: %', r; end if;

  raise exception using errcode = 'P0075', message = 'probe done';
exception when sqlstate 'P0075' then null;
end $$;
