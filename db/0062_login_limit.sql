-- 0062 — A limit on guessing access codes.
--
-- Used by /api/login and /api/staff/login, through lib/login-limit.ts.
--
-- Ten tries per address in fifteen minutes, shared by both routes. The try is
-- recorded before the code is checked, under a lock: counting only afterwards
-- would let a hundred parallel requests all see a count of zero.
--
-- A correct code takes back its own row and nothing else. Clearing the whole
-- address on success would let anyone with a free account reset the count by
-- signing in to it between guesses.
--
-- The address is stored hashed, like signup_attempts: we count, we do not need
-- to know who.
--
-- Applied live on 27 Dec 2026. The probe below passed and smoke_test() 9/9.

create table if not exists public.login_attempts (
  id         uuid primary key default gen_random_uuid(),
  ip_hash    text not null,
  created_at timestamptz not null default now()
);

create index if not exists login_ip_idx on public.login_attempts (ip_hash, created_at desc);

-- Server only. No policies on purpose: the service role is the one caller.
alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from public, anon, authenticated;
grant select, insert, delete on table public.login_attempts to service_role;

create or replace function public.login_attempt(p_ip_hash text, p_max int default 10)
returns json language plpgsql security definer set search_path = public as $$
declare v_count int; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('login:' || p_ip_hash));

  delete from login_attempts where created_at < now() - interval '1 day';

  select count(*) into v_count from login_attempts
   where ip_hash = p_ip_hash and created_at > now() - interval '15 minutes';

  -- A refused try is not recorded, so the wait is fifteen minutes from the
  -- tries that counted and does not grow each time somebody presses the button.
  if v_count >= p_max then
    return json_build_object('ok', false, 'reason', 'too_many');
  end if;

  insert into login_attempts (ip_hash) values (p_ip_hash) returning id into v_id;
  return json_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function public.login_succeeded(p_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from login_attempts where id = p_id;
$$;

revoke execute on function public.login_attempt(text, int) from public, anon, authenticated;
revoke execute on function public.login_succeeded(uuid) from public, anon, authenticated;
grant execute on function public.login_attempt(text, int) to service_role;
grant execute on function public.login_succeeded(uuid) to service_role;

-- Prove it runs. The probe's rows are undone by the raise at the end; a failure
-- here rolls the whole file back.
do $$
declare r json; v_first uuid; i int;
begin
  begin
    for i in 1..10 loop
      r := login_attempt('0062-probe');
      if not (r->>'ok')::boolean then raise exception '0062: try % was refused', i; end if;
      if i = 1 then v_first := (r->>'id')::uuid; end if;
    end loop;
    if (login_attempt('0062-probe')->>'ok')::boolean then
      raise exception '0062: the eleventh try was allowed';
    end if;
    if not (login_attempt('0062-other')->>'ok')::boolean then
      raise exception '0062: a different address was refused';
    end if;
    perform login_succeeded(v_first);
    if not (login_attempt('0062-probe')->>'ok')::boolean then
      raise exception '0062: a correct code did not give its try back';
    end if;
    if (login_attempt('0062-probe')->>'ok')::boolean then
      raise exception '0062: a correct code cleared more than its own try';
    end if;
    if has_function_privilege('anon', 'public.login_attempt(text,int)', 'execute')
       or has_table_privilege('anon', 'public.login_attempts', 'select') then
      raise exception '0062: anon can reach the login limit';
    end if;
    raise exception using errcode = 'P0042', message = 'undo probe';
  exception when sqlstate 'P0042' then
    null;
  end;
end $$;

-- CHECK
--   select count(*) from login_attempts where ip_hash like '0062-%';   -- 0
--   Then on /login, eleven wrong codes: the eleventh says to wait.
