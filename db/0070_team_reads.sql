-- 0070 — Team chat: what each person has not read yet.
--
-- Nobody was told when somebody wrote in the team chat, so a message waited
-- until a colleague happened to open the page. The dashboard and the staff page
-- now ask for a number and show it next to "Team chat".
--
-- Kept here rather than in the browser, so that reading on a phone clears the
-- mark on the laptop too. reader_key is the sign-in, written as lib/auth.ts
-- names it and as team_messages.author_key already stores it. An employee has
-- the same key in the dashboard and on the staff page.
--
-- Who may ask is decided in app/api/team-chat, on every request. Only the
-- service role can reach the table or the functions.
--
-- New objects only, safe to run twice. Run it before deploying the code that
-- uses it.

create table if not exists public.team_reads (
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  reader_key  text not null,
  -- The time of the newest message they have had on screen, not the time they
  -- looked: a message saved in between would otherwise count as read.
  read_at     timestamptz not null,
  primary key (tenant_id, reader_key)
);

alter table public.team_reads enable row level security;
revoke all on public.team_reads from anon, authenticated;
grant select, insert, update, delete on public.team_reads to service_role;

create or replace function public.team_unread(p_tenant uuid, p_key text)
returns int language sql stable security definer set search_path = public as $$
  -- Somebody who has never opened the chat is told about the last week, not
  -- about everything said before they joined.
  select count(*)::int from (
    select 1 from team_messages m
     where m.tenant_id = p_tenant
       and m.author_key is distinct from p_key
       and m.created_at > coalesce(
             (select r.read_at from team_reads r
               where r.tenant_id = p_tenant and r.reader_key = p_key),
             now() - interval '7 days')
     limit 100) x;
$$;

create or replace function public.team_mark_read(p_tenant uuid, p_key text, p_message uuid)
returns void language sql security definer set search_path = public as $$
  -- The message is looked up within the business, so an id from another one
  -- changes nothing. greatest() because a second, slower device may report an
  -- older message after a newer one.
  insert into team_reads (tenant_id, reader_key, read_at)
  select m.tenant_id, p_key, m.created_at from team_messages m
   where m.id = p_message and m.tenant_id = p_tenant
  on conflict (tenant_id, reader_key)
  do update set read_at = greatest(team_reads.read_at, excluded.read_at);
$$;

revoke execute on function public.team_unread(uuid, text) from public, anon, authenticated;
revoke execute on function public.team_mark_read(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.team_unread(uuid, text) to service_role;
grant execute on function public.team_mark_read(uuid, text, uuid) to service_role;

-- PROBE: undoes itself, and stops the file if the rules above do not hold.
do $$
declare v_t uuid; v_o uuid; m1 uuid; m2 uuid; m3 uuid; n int;
begin
  select id into v_t from tenants order by created_at limit 1;
  select id into v_o from tenants where id <> v_t order by created_at limit 1;
  if v_t is null then return; end if;
  begin
    -- Counted from what is already there, so that nothing has to be cleared.
    n := team_unread(v_t, 'probe.b');
    if n > 90 then return; end if;
    insert into team_messages (tenant_id, author_kind, author_key, author_name, body, created_at)
      values (v_t, 'person', 'probe.old', 'p', 'old', now() - interval '8 days');
    insert into team_messages (tenant_id, author_kind, author_key, author_name, body)
      values (v_t, 'person', 'probe.a', 'p', 'one') returning id into m1;
    insert into team_messages (tenant_id, author_kind, author_name, body)
      values (v_t, 'agent', 'p', 'two') returning id into m2;
    if team_unread(v_t, 'probe.b') <> n + 2 then raise exception '0070: new reader should see two more'; end if;
    if team_unread(v_t, 'probe.a') <> n + 1 then raise exception '0070: own message counted'; end if;
    perform team_mark_read(v_t, 'probe.b', m1);
    if team_unread(v_t, 'probe.b') <> 1 then raise exception '0070: later message lost'; end if;
    perform team_mark_read(v_t, 'probe.b', m2);
    perform team_mark_read(v_t, 'probe.b', m1);
    if team_unread(v_t, 'probe.b') <> 0 then raise exception '0070: older device moved it back'; end if;
    if v_o is not null then
      insert into team_messages (tenant_id, author_kind, author_key, author_name, body)
        values (v_t, 'person', 'probe.a', 'p', 'three') returning id into m3;
      perform team_mark_read(v_o, 'probe.b', m3);
      if exists (select 1 from team_reads where tenant_id = v_o and reader_key = 'probe.b') then
        raise exception '0070: a message of another business was accepted'; end if;
    end if;
    if has_function_privilege('anon', 'public.team_unread(uuid,text)', 'execute')
       or has_function_privilege('anon', 'public.team_mark_read(uuid,text,uuid)', 'execute')
       or has_table_privilege('anon', 'public.team_reads', 'select') then
      raise exception '0070: anon can reach the read marks'; end if;
    raise exception using errcode = 'P0042', message = 'undo probe';
  exception when sqlstate 'P0042' then null;
  end;
end $$;

-- CHECK
--   select relrowsecurity from pg_class where oid = 'public.team_reads'::regclass;  -- true
