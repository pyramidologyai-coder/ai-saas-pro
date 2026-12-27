-- 0063 — A session is checked against the person it belongs to.
--
-- session_role() answers one question for lib/auth.ts on each API request: does
-- this login still stand, and as what role today? The cookie names who signed
-- in, and the role comes from here rather than from the cookie, so suspending
-- somebody or changing their role takes effect on their next request.
--
-- Who signed in, as the cookie writes it:
--   t        the business's own key          s.<id>  one of its staff
--   u.<id>   a Google account                o.<id>  staff of a group
--   a        an agency's own key             g.<id>  one of its staff
--
-- RUN THIS BEFORE DEPLOYING THE CODE THAT CALLS IT. The check throws when the
-- function is missing, on purpose: "cannot tell" must not look like "allowed",
-- and must not look like a permissions problem either.
--
-- Applied live on 27 Dec 2026. The probe below passed and smoke_test() 9/9.

create or replace function public.session_role(p_slug text, p_sub text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_kind text := split_part(p_sub, '.', 1); v_id uuid; v_role text;
begin
  if v_kind in ('s', 'o', 'g', 'u') then
    begin
      v_id := split_part(p_sub, '.', 2)::uuid;
    exception when invalid_text_representation then
      return null;
    end;
  end if;

  case v_kind
    when 't' then
      select 'owner' into v_role from tenants t where t.slug = p_slug;
    when 's' then
      select s.role into v_role from staff s join tenants t on t.id = s.tenant_id
       where s.id = v_id and s.status = 'active' and t.slug = p_slug;
    when 'u' then
      select membership_role(v_id, p_slug) into v_role;
    when 'o' then
      select s.role into v_role from staff s join organisations o on o.id = s.organisation_id
       where s.id = v_id and s.status = 'active' and o.slug = p_slug;
    when 'a' then
      select 'principal' into v_role from agencies a
       where a.slug = p_slug and a.status = 'active';
    when 'g' then
      select g.role into v_role from agency_staff g join agencies a on a.id = g.agency_id
       where g.id = v_id and g.status = 'active' and a.status = 'active' and a.slug = p_slug;
    else v_role := null;
  end case;
  return v_role;
end; $$;

revoke execute on function public.session_role(text, text) from public, anon, authenticated;
grant execute on function public.session_role(text, text) to service_role;

-- resolve_key already returned staff_id for a business's staff. Agency and group
-- staff now carry it too, so their cookie can name them. Nothing else changes.
create or replace function public.resolve_key(p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare v_code text := upper(trim(coalesce(p_code, ''))); v_row record;
begin
  if v_code = '' then return json_build_object('ok', false); end if;

  -- agency staff
  select st.id, st.name, st.role, st.status, a.slug, a.name as agency_name, a.status as ag_status
    into v_row
  from agency_staff st join agencies a on a.id = st.agency_id
  where upper(st.access_code) = v_code limit 1;

  if found then
    if v_row.status <> 'active' or v_row.ag_status <> 'active' then
      return json_build_object('ok', false, 'reason', 'suspended');
    end if;
    return json_build_object('ok', true, 'scope', 'agency',
      'agency_slug', v_row.slug, 'role', v_row.role,
      'name', v_row.name, 'business', v_row.agency_name,
      'staff_id', v_row.id);
  end if;

  -- the agency's own key
  select a.slug, a.name, a.status into v_row from agencies a
  where upper(a.access_code) = v_code limit 1;
  if found then
    if v_row.status <> 'active' then
      return json_build_object('ok', false, 'reason', 'suspended');
    end if;
    return json_build_object('ok', true, 'scope', 'agency',
      'agency_slug', v_row.slug, 'role', 'principal',
      'name', 'Principal', 'business', v_row.name);
  end if;

  -- group (multi-branch business)
  select s.id, s.name, s.role, s.status, o.slug as org_slug, o.name as org_name
    into v_row
  from staff s join organisations o on o.id = s.organisation_id
  where upper(s.access_code) = v_code and s.organisation_id is not null limit 1;

  if found then
    if v_row.status <> 'active' then
      return json_build_object('ok', false, 'reason', 'suspended');
    end if;
    return json_build_object('ok', true, 'scope', 'organisation',
      'org_slug', v_row.org_slug, 'role', v_row.role,
      'name', v_row.name, 'business', v_row.org_name,
      'staff_id', v_row.id);
  end if;

  -- business staff
  select s.id, s.name, s.role, s.status, t.slug, t.name as business into v_row
  from staff s join tenants t on t.id = s.tenant_id
  where upper(s.access_code) = v_code limit 1;

  if found then
    if v_row.status <> 'active' then
      return json_build_object('ok', false, 'reason', 'suspended');
    end if;
    return json_build_object('ok', true, 'scope', 'tenant', 'slug', v_row.slug,
      'role', v_row.role, 'name', v_row.name, 'business', v_row.business,
      'staff_id', v_row.id);
  end if;

  -- the business owner key
  select t.slug, t.name as business into v_row from tenants t
  where upper(t.access_code) = v_code limit 1;
  if found then
    return json_build_object('ok', true, 'scope', 'tenant', 'slug', v_row.slug,
      'role', 'owner', 'name', 'Owner', 'business', v_row.business);
  end if;

  return json_build_object('ok', false);
end; $$;

revoke execute on function public.resolve_key(text) from public, anon, authenticated;
grant execute on function public.resolve_key(text) to service_role;

-- Prove it, on throwaway rows undone by the raise at the end.
do $$
declare v_t uuid; v_slug text; v_other text; v_s uuid; v_ag uuid; v_g uuid; v_o uuid; v_os uuid; r json;
begin
  select id, slug into v_t, v_slug from tenants order by created_at limit 1;
  select slug into v_other from tenants where id <> v_t limit 1;
  if v_t is null then return; end if;

  begin
    insert into staff (tenant_id, name, role, access_code, status)
    values (v_t, '0063 probe', 'manager', 'PROBE63-S', 'active') returning id into v_s;
    if session_role(v_slug, 's.' || v_s) is distinct from 'manager' then raise exception '0063: active staff refused'; end if;
    if session_role(v_other, 's.' || v_s) is not null then raise exception '0063: staff accepted at another business'; end if;
    update staff set role = 'viewer' where id = v_s;
    if session_role(v_slug, 's.' || v_s) is distinct from 'viewer' then raise exception '0063: old role still answered'; end if;
    r := set_staff(v_s, '', 'suspended');
    if session_role(v_slug, 's.' || v_s) is not null then raise exception '0063: suspended staff still signed in'; end if;

    if session_role(v_slug, 't') is distinct from 'owner' then raise exception '0063: owner key refused'; end if;
    if session_role('0063-no-such-business', 't') is not null then raise exception '0063: unknown business accepted'; end if;
    if session_role(v_slug, 'u.' || gen_random_uuid()) is not null then raise exception '0063: stranger accepted'; end if;
    if session_role(v_slug, 's.nonsense') is not null or session_role(v_slug, '') is not null
       or session_role(v_slug, null) is not null then raise exception '0063: malformed subject accepted'; end if;

    insert into agencies (name, slug, access_code) values ('0063 probe', '0063-probe', 'PROBE63-A') returning id into v_ag;
    insert into agency_staff (agency_id, name, role, access_code) values (v_ag, 'p', 'agent', 'PROBE63-G') returning id into v_g;
    if session_role('0063-probe', 'a') is distinct from 'principal' then raise exception '0063: agency key refused'; end if;
    if session_role('0063-probe', 'g.' || v_g) is distinct from 'agent' then raise exception '0063: agency staff refused'; end if;
    if (resolve_key('PROBE63-G')->>'staff_id') is distinct from v_g::text then raise exception '0063: agency staff_id missing'; end if;
    update agencies set status = 'suspended' where id = v_ag;
    if session_role('0063-probe', 'g.' || v_g) is not null or session_role('0063-probe', 'a') is not null then
      raise exception '0063: suspended agency still signed in'; end if;

    insert into organisations (name, slug) values ('0063 probe', '0063-probe') returning id into v_o;
    insert into staff (organisation_id, name, role, access_code, status)
    values (v_o, '0063 group probe', 'owner', 'PROBE63-O', 'active') returning id into v_os;
    if session_role('0063-probe', 'o.' || v_os) is distinct from 'owner' then raise exception '0063: group staff refused'; end if;
    if (resolve_key('PROBE63-O')->>'staff_id') is distinct from v_os::text then raise exception '0063: group staff_id missing'; end if;

    if has_function_privilege('anon', 'public.session_role(text,text)', 'execute')
       or has_function_privilege('anon', 'public.resolve_key(text)', 'execute') then
      raise exception '0063: anon can call the session check'; end if;
    raise exception using errcode = 'P0042', message = 'undo probe';
  exception when sqlstate 'P0042' then null;
  end;
end $$;

-- CHECK
--   select session_role('damai-clinic', 't');                          -- owner
--   select count(*) from staff where name like '0063%';               -- 0
