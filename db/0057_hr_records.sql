-- ============================================================================
-- 0057_hr_records.sql — make the HR agent real: leave and payslips.
-- Run AFTER 0056. Safe to re-run.
--
-- Until now an internal HR agent was a policy FAQ with a persona and nothing
-- behind it. It could recite the leave policy; it could not tell you your own
-- balance, file a request, or show you a payslip. That is "it answers, it
-- doesn't work" for the staff-facing side, exactly as 0056 fixed it for the
-- customer-facing side.
--
-- Same contract as every other action (0030, 0056, and the chat route): the
-- model emits a tag, the server validates and executes here, and the model
-- never sees a staff id and never writes SQL. The crucial difference from the
-- public actions is WHO is asking: these functions are told the staff_id by the
-- server, taken from a signed staff session (lib/auth.ts), never from the model
-- and never from the message. "My balance" means the balance of whoever is
-- signed in, and nobody can name someone else's id to read theirs.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- Tables.
--
-- leave_balances: one row per (staff, leave type, year). entitlement is what
-- they are given for the year; used is what approved leave has consumed.
-- Remaining is entitlement - used - whatever is still pending, computed at read
-- time so a pending request cannot be spent twice.
--
-- leave_requests: a request moves pending -> approved | rejected. Approval is
-- the only thing that increments used_days, so the balance and the requests can
-- never disagree.
--
-- payslips: a flat record per staff per month. We store the figures already
-- computed elsewhere (this product does not run payroll); the agent only reads
-- them back to the person they belong to.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists leave_balances (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id) on delete cascade,
  staff_id        uuid not null references staff(id) on delete cascade,
  leave_type      text not null,                       -- annual | sick | unpaid
  year            int  not null,
  entitlement_days numeric not null default 0,
  used_days       numeric not null default 0,
  created_at      timestamptz not null default now()
);

-- one balance per staff, type and year; the request functions upsert on this
create unique index if not exists leave_balances_unique
  on leave_balances(staff_id, leave_type, year);

create table if not exists leave_requests (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id) on delete cascade,
  staff_id        uuid not null references staff(id) on delete cascade,
  leave_type      text not null default 'annual',
  start_date      date not null,
  end_date        date not null,
  days            numeric not null,
  note            text,
  status          text not null default 'pending',     -- pending | approved | rejected
  decided_by      uuid references staff(id) on delete set null,
  decided_at      timestamptz,
  created_at      timestamptz not null default now()
);

create index if not exists leave_requests_staff_idx
  on leave_requests(staff_id, created_at desc);
create index if not exists leave_requests_tenant_pending_idx
  on leave_requests(tenant_id, status, start_date);

create table if not exists payslips (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id) on delete cascade,
  staff_id        uuid not null references staff(id) on delete cascade,
  period          text not null,                       -- 'YYYY-MM'
  currency        text not null default 'MYR',
  gross           numeric not null default 0,
  deductions      numeric not null default 0,
  net             numeric not null default 0,
  issued_at       timestamptz not null default now()
);

create unique index if not exists payslips_unique
  on payslips(staff_id, period);

-- ─────────────────────────────────────────────────────────────────────────────
-- staff_identify — the login check behind /api/staff/login.
--
-- Validates a tenant slug and an access code and, if they match an active staff
-- member, returns who they are. The route then signs a staff cookie from the
-- staff_id; the code itself is never stored in the cookie, only proven once
-- here. Matching is scoped to the tenant, so a code only works for its own
-- business. We never say whether the slug or the code was the part that failed.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function staff_identify(p_slug text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v record;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then
    return json_build_object('ok', false);
  end if;

  if nullif(trim(coalesce(p_code, '')), '') is null then
    return json_build_object('ok', false);
  end if;

  select s.id, s.name, s.role into v
  from staff s
  where s.tenant_id = v_tenant
    and s.status = 'active'
    and s.access_code = trim(p_code)
  order by s.created_at
  limit 1;

  if v.id is null then
    return json_build_object('ok', false);
  end if;

  return json_build_object('ok', true,
    'staff_id', v.id, 'name', v.name, 'role', v.role);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- staff_leave_balance — what the signed-in person has left, this year.
--
-- Returns every leave type they have a balance row for, with entitlement, used
-- (approved), pending (requested but not yet decided) and remaining. Remaining
-- subtracts pending as well as used, so a second request cannot quietly spend
-- days the first one is already waiting on.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function staff_leave_balance(p_staff_id uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_year int; v_rows json;
begin
  if p_staff_id is null then return json_build_object('ok', false); end if;
  v_year := extract(year from (now() at time zone 'Asia/Kuala_Lumpur'))::int;

  select json_agg(json_build_object(
           'type', b.leave_type,
           'entitlement', b.entitlement_days,
           'used', b.used_days,
           'pending', coalesce(p.pending_days, 0),
           'remaining', b.entitlement_days - b.used_days - coalesce(p.pending_days, 0))
         order by b.leave_type)
    into v_rows
  from leave_balances b
  left join (
    select leave_type, sum(days) as pending_days
    from leave_requests
    where staff_id = p_staff_id and status = 'pending'
      and extract(year from start_date) = v_year
    group by leave_type
  ) p on p.leave_type = b.leave_type
  where b.staff_id = p_staff_id and b.year = v_year;

  return json_build_object('ok', true, 'year', v_year,
    'balances', coalesce(v_rows, '[]'::json));
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- file_leave_request — the employee asks for time off.
--
-- Validates the dates and the type, works out the span in days, refuses to
-- request more than remains, records it pending, and alerts the owner/manager
-- the same way a callback does (0056). Days are counted inclusively and include
-- weekends; a working-day calendar is a later refinement, noted so it is not
-- mistaken for a bug.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function file_leave_request(
  p_staff_id uuid,
  p_type text,
  p_start text,
  p_end text,
  p_note text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tenant uuid; v_name text; v_type text; v_year int;
  v_start date; v_end date; v_days numeric;
  v_entitlement numeric; v_used numeric; v_pending numeric; v_remaining numeric;
begin
  if p_staff_id is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;

  select tenant_id, name into v_tenant, v_name from staff where id = p_staff_id;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;

  -- only the types we track a balance for; default to annual
  v_type := lower(coalesce(nullif(trim(coalesce(p_type, '')), ''), 'annual'));
  if v_type not in ('annual', 'sick', 'unpaid') then
    v_type := 'annual';
  end if;

  begin
    v_start := p_start::date;
    v_end   := coalesce(nullif(trim(coalesce(p_end, '')), '')::date, p_start::date);
  exception when others then
    return json_build_object('ok', false, 'reason', 'bad_dates');
  end;

  if v_end < v_start then
    return json_build_object('ok', false, 'reason', 'bad_dates');
  end if;
  if v_start < (now() at time zone 'Asia/Kuala_Lumpur')::date then
    return json_build_object('ok', false, 'reason', 'in_the_past');
  end if;

  v_days := (v_end - v_start) + 1;
  v_year := extract(year from v_start)::int;

  -- unpaid leave has no balance to check; everything else is capped at what
  -- remains once pending requests are counted
  if v_type <> 'unpaid' then
    select entitlement_days, used_days into v_entitlement, v_used
      from leave_balances
     where staff_id = p_staff_id and leave_type = v_type and year = v_year;

    if v_entitlement is null then
      return json_build_object('ok', false, 'reason', 'no_balance', 'type', v_type);
    end if;

    select coalesce(sum(days), 0) into v_pending
      from leave_requests
     where staff_id = p_staff_id and leave_type = v_type
       and status = 'pending' and extract(year from start_date) = v_year;

    v_remaining := v_entitlement - v_used - v_pending;
    if v_days > v_remaining then
      return json_build_object('ok', false, 'reason', 'exceeds_balance',
        'type', v_type, 'requested', v_days, 'remaining', v_remaining);
    end if;
  end if;

  insert into leave_requests (tenant_id, staff_id, leave_type, start_date, end_date, days, note)
  values (v_tenant, p_staff_id, v_type, v_start, v_end, v_days,
          nullif(trim(coalesce(p_note, '')), ''));

  -- tell the owner/manager a request is waiting, the same outbox path as 0056
  insert into outbox (tenant_id, booking_id, source, to_address, subject, body, send_after)
  select v_tenant, null, 'leave_request', e,
    'Leave request: ' || v_name,
    v_name || ' has requested ' || v_days || ' day(s) ' || v_type || ' leave, ' ||
    to_char(v_start, 'DD Mon YYYY') ||
    case when v_end <> v_start then ' to ' || to_char(v_end, 'DD Mon YYYY') else '' end || '.' ||
    coalesce(E'\nNote: ' || nullif(trim(coalesce(p_note, '')), ''), '') || E'\n' ||
    'Approve or decline it from your dashboard.',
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

  return json_build_object('ok', true, 'type', v_type, 'days', v_days,
    'start', to_char(v_start, 'DD Mon YYYY'),
    'end', to_char(v_end, 'DD Mon YYYY'));
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- decide_leave_request — an owner/manager approves or rejects one.
--
-- Approval is the only path that moves days from entitlement into used, inside
-- the same statement that flips the status, so a request can never be approved
-- without its days being counted. p_decider is the staff_id of the person
-- deciding, taken from their signed session. Rejecting simply closes it.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function decide_leave_request(
  p_request_id uuid,
  p_decision text,
  p_decider uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v record; v_year int; v_decision text;
begin
  v_decision := lower(coalesce(trim(coalesce(p_decision, '')), ''));
  if v_decision not in ('approve', 'reject') then
    return json_build_object('ok', false, 'reason', 'bad_decision');
  end if;

  select * into v from leave_requests where id = p_request_id;
  if v.id is null then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  if v.status <> 'pending' then
    return json_build_object('ok', false, 'reason', 'already_decided', 'status', v.status);
  end if;

  if v_decision = 'reject' then
    update leave_requests
       set status = 'rejected', decided_by = p_decider, decided_at = now()
     where id = p_request_id;
    return json_build_object('ok', true, 'status', 'rejected');
  end if;

  -- approve: count the days against the right year's balance, creating the row
  -- if the person had no balance of that type yet (0 entitlement, so it reads
  -- as an overdraft the owner chose to grant rather than silently vanishing)
  v_year := extract(year from v.start_date)::int;
  if v.leave_type <> 'unpaid' then
    insert into leave_balances (tenant_id, staff_id, leave_type, year, entitlement_days, used_days)
    values (v.tenant_id, v.staff_id, v.leave_type, v_year, 0, v.days)
    on conflict (staff_id, leave_type, year)
    do update set used_days = leave_balances.used_days + v.days;
  end if;

  update leave_requests
     set status = 'approved', decided_by = p_decider, decided_at = now()
   where id = p_request_id;

  return json_build_object('ok', true, 'status', 'approved', 'days', v.days);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- staff_payslip — read back one payslip to the person it belongs to.
-- A month ('YYYY-MM') or, with none given, the most recent. Figures only; the
-- product stores them, it does not compute them.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function staff_payslip(p_staff_id uuid, p_period text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v record; v_period text;
begin
  if p_staff_id is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;
  v_period := nullif(trim(coalesce(p_period, '')), '');

  select period, currency, gross, deductions, net into v
  from payslips
  where staff_id = p_staff_id
    and (v_period is null or period = v_period)
  order by period desc
  limit 1;

  if v.period is null then
    return json_build_object('ok', false, 'reason', 'none');
  end if;

  return json_build_object('ok', true, 'period', v.period, 'currency', v.currency,
    'gross', v.gross, 'deductions', v.deductions, 'net', v.net);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- team_leave_overview — the owner/manager view the HR agent reads to them.
-- Pending requests waiting on a decision, and approved leave still to come.
-- Each pending request carries a ref the agent can quote when deciding one, the
-- same numbered-list contract the owner assistant's [[DO]] already uses.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function team_leave_overview(p_slug text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_tenant uuid; v_pending json; v_upcoming json;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false); end if;

  select json_agg(json_build_object(
           'id', r.id, 'who', s.name, 'type', r.leave_type, 'days', r.days,
           'start', to_char(r.start_date, 'DD Mon YYYY'),
           'end', to_char(r.end_date, 'DD Mon YYYY'),
           'note', r.note)
         order by r.created_at)
    into v_pending
  from leave_requests r join staff s on s.id = r.staff_id
  where r.tenant_id = v_tenant and r.status = 'pending';

  select json_agg(json_build_object(
           'who', s.name, 'type', r.leave_type, 'days', r.days,
           'start', to_char(r.start_date, 'DD Mon YYYY'),
           'end', to_char(r.end_date, 'DD Mon YYYY'))
         order by r.start_date)
    into v_upcoming
  from leave_requests r join staff s on s.id = r.staff_id
  where r.tenant_id = v_tenant and r.status = 'approved'
    and r.end_date >= (now() at time zone 'Asia/Kuala_Lumpur')::date;

  return json_build_object('ok', true,
    'pending', coalesce(v_pending, '[]'::json),
    'upcoming', coalesce(v_upcoming, '[]'::json));
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Locked down like every other action function: never callable by a browser
-- session, only by the server through the service role.
-- ─────────────────────────────────────────────────────────────────────────────
revoke execute on function
  staff_identify(text, text),
  staff_leave_balance(uuid),
  file_leave_request(uuid, text, text, text, text),
  decide_leave_request(uuid, text, uuid),
  staff_payslip(uuid, text),
  team_leave_overview(text)
  from public, anon, authenticated;

grant execute on function
  staff_identify(text, text),
  staff_leave_balance(uuid),
  file_leave_request(uuid, text, text, text, text),
  decide_leave_request(uuid, text, uuid),
  staff_payslip(uuid, text),
  team_leave_overview(text)
  to service_role;

-- ============================================================================
-- CHECK (run after)
--   select staff_identify('damai-clinic', '<code>');          -> ok true, staff_id
--   select staff_leave_balance('<staff_id>');                 -> balances array
--   select file_leave_request('<staff_id>','annual','2027-01-05','2027-01-07','trip');
--   select team_leave_overview('damai-clinic');               -> pending + upcoming
--   select decide_leave_request('<request_id>','approve','<decider_staff_id>');
--   select staff_payslip('<staff_id>');                       -> latest payslip
-- ============================================================================
