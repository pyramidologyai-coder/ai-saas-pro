-- 0069 — Groups and agencies, made to work before the first one exists.
--
-- Tried on 29 Dec 2026 with throwaway rows, because no group or agency had ever
-- been created on the live database:
--
--   1. agency_add_client always failed. It joined two json values with ||, which
--      only jsonb has, and only after the client had been created, so the whole
--      thing was undone and the agency was told "unavailable".
--   2. create_organisation answered with a key that signs nobody in. The one
--      that worked had an O on the end, and nothing said so. Forgotten-key
--      emails sent the same dead key.
--   3. A group could see its branches and not open them, and an agency the same
--      with its clients. session_reach() says which businesses a group or agency
--      session may open, and as what, so lib/auth.ts can let those through and
--      nothing else.
--
-- RUN THIS BEFORE DEPLOYING THE CODE THAT CALLS session_reach(). Safe to run
-- again. Only groups and agencies use any of it.

create or replace function public.session_reach(p_slug text, p_sub text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_kind text := split_part(coalesce(p_sub, ''), '.', 1);
  -- Whether this person still stands is session_role's question, not a second
  -- copy of it here.
  v_role text := session_role(p_slug, p_sub);
begin
  if v_role is null then return null; end if;

  if v_kind = 'o' then
    -- The same person, the same job, in each branch.
    return json_build_object('role', v_role, 'business_role', v_role,
      'slugs', (select coalesce(json_agg(t.slug order by t.slug), '[]'::json)
                  from tenants t join organisations o on o.id = t.organisation_id
                 where o.slug = p_slug));
  end if;

  if v_kind in ('a', 'g') then
    -- Agency roles are not business roles, so they are translated by the rule
    -- 0033 already wrote down: who may configure a client, and who may look.
    return json_build_object('role', v_role,
      'business_role', case when agency_can(v_role, 'configure_client')
                            then 'owner' else 'viewer' end,
      'slugs', (select coalesce(json_agg(t.slug order by t.slug), '[]'::json)
                  from tenants t join agencies a on a.id = t.agency_id
                 where a.slug = p_slug and a.status = 'active'));
  end if;

  return null;                                  -- one business needs no list
end; $$;

create or replace function public.agency_add_client(
  p_agency_slug text, p_role text, p_payload json
) returns json language plpgsql security definer set search_path = public as $$
declare v_agency uuid; v_limit int; v_count int; v_res json; v_slug text;
begin
  if not agency_can(p_role, 'onboard_client') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;

  select id, client_limit into v_agency, v_limit
  from agencies where slug = p_agency_slug and status = 'active';
  if v_agency is null then
    return json_build_object('ok', false, 'reason', 'unknown_agency');
  end if;

  select count(*) into v_count from tenants where agency_id = v_agency;
  if v_count >= v_limit then
    return json_build_object('ok', false, 'reason', 'at_limit',
      'hint', 'This agency is at its client limit of ' || v_limit || '.');
  end if;

  v_res := create_tenant(p_payload);
  if not (v_res->>'ok')::boolean then return v_res; end if;
  v_slug := v_res->>'slug';

  update tenants set
    agency_id = v_agency,
    -- the client keeps their own colour if they chose one
    brand_color = coalesce(nullif(p_payload->>'color', ''), brand_color)
  where slug = v_slug;

  return (v_res::jsonb || jsonb_build_object('agency', p_agency_slug))::json;
end; $$;

create or replace function public.create_organisation(p_payload json)
returns json language plpgsql security definer set search_path = public as $$
declare v_name text := trim(p_payload->>'name'); v_slug text; v_base text;
        v_n int := 1; v_id uuid; v_code text;
begin
  if v_name is null or length(v_name) < 2 then
    return json_build_object('ok', false, 'reason', 'name_required');
  end if;

  v_base := slugify(v_name); if v_base = '' then v_base := 'group'; end if;
  v_slug := v_base;
  while exists (select 1 from organisations where slug = v_slug) loop
    v_n := v_n + 1; v_slug := v_base || '-' || v_n;
  end loop;

  loop
    v_code := upper(v_base) || '-GRP-' || random_code(5);
    exit when not exists (select 1 from organisations where access_code = v_code)
          and not exists (select 1 from staff where access_code = v_code);
  end loop;

  insert into organisations (name, slug, owner_email, access_code)
  values (v_name, v_slug, nullif(trim(p_payload->>'email'),''), v_code)
  returning id into v_id;

  -- The group's key and its owner's are one key. resolve_key only looks at
  -- staff, so a different code on the organisation row would open nothing.
  insert into staff (organisation_id, name, role, access_code)
  values (v_id, 'Group owner', 'owner', v_code);

  return json_build_object('ok', true, 'id', v_id, 'slug', v_slug, 'access_code', v_code);
end; $$;

revoke execute on function
  public.session_reach(text, text), public.agency_add_client(text, text, json),
  public.create_organisation(json)
  from public, anon, authenticated;
grant execute on function
  public.session_reach(text, text), public.agency_add_client(text, text, json),
  public.create_organisation(json)
  to service_role;

-- Prove it, on throwaway rows undone by the raise at the end. Two agencies and a
-- group are all given one name, and a business has it too, because that is the
-- case that went wrong: they share one set of names in the sign-in cookie.
do $$
declare
  v_a json; v_b json; v_g json; v_c json; v_c2 json; v_b1 json; v_b2 json; v_own json; v_d json;
  v_os text; v_gs text;
begin
  begin
    v_own := create_tenant('{"name":"Probe 0069","sector":"clinic","email":"t@0069.test"}'::json);
    v_a := create_agency('{"name":"Probe 0069"}'::json);
    v_b := create_agency('{"name":"Probe 0069 other"}'::json);
    v_g := create_organisation('{"name":"Probe 0069"}'::json);
    if v_a->>'slug' <> v_own->>'slug' or v_g->>'slug' <> v_own->>'slug' then
      raise exception '0069: the three names were meant to be the same'; end if;

    -- agency: add, see, reach
    v_c  := agency_add_client(v_a->>'slug', 'principal', '{"name":"Probe 0069 client","sector":"salon"}'::json);
    v_c2 := agency_add_client(v_b->>'slug', 'agent',     '{"name":"Probe 0069 rival","sector":"salon"}'::json);
    if not (v_c->>'ok')::boolean or v_c->>'access_code' is null then raise exception '0069: client not added'; end if;
    if (agency_add_client(v_a->>'slug', 'viewer', '{"name":"Probe no"}'::json)->>'ok')::boolean then
      raise exception '0069: a viewer added a client'; end if;
    v_d := agency_data(v_a->>'slug');
    if json_array_length(v_d->'clients') <> 1 or v_d->'clients'->0->>'slug' <> v_c->>'slug' then
      raise exception '0069: agency sees the wrong clients'; end if;
    v_d := session_reach(v_a->>'slug', 'a');
    if (v_d->'slugs')::text <> json_build_array(v_c->>'slug')::text or v_d->>'business_role' <> 'owner' then
      raise exception '0069: agency reaches %', v_d; end if;
    perform agency_add_staff(v_a->>'slug', 'principal', '{"name":"Look","role":"viewer"}'::json);
    select 'g.' || st.id into v_gs from agency_staff st join agencies a on a.id = st.agency_id
     where a.slug = v_a->>'slug' and st.role = 'viewer';
    if session_reach(v_a->>'slug', v_gs)->>'business_role' <> 'viewer' then
      raise exception '0069: an agency viewer may change things'; end if;
    if session_reach(v_b->>'slug', v_gs) is not null then raise exception '0069: agency staff accepted elsewhere'; end if;
    update tenants set agency_id = null where slug = v_c->>'slug';
    if (session_reach(v_a->>'slug', 'a')->'slugs')::text <> '[]' then raise exception '0069: removed client still open'; end if;
    update agencies set status = 'suspended' where slug = v_a->>'slug';
    if session_reach(v_a->>'slug', 'a') is not null then raise exception '0069: suspended agency still in'; end if;

    -- group: the key it answers with signs in, branches open, a removed one closes
    if resolve_key(v_g->>'access_code')->>'scope' is distinct from 'organisation' then
      raise exception '0069: the group key does not sign in'; end if;
    v_os := 'o.' || (resolve_key(v_g->>'access_code')->>'staff_id');
    v_b1 := add_branch(v_g->>'slug', 'owner', '{"name":"Probe 0069 Subang","sector":"clinic"}'::json);
    v_b2 := add_branch(v_g->>'slug', 'owner', '{"name":"Probe 0069 Puchong","sector":"clinic","branch_label":"Puchong"}'::json);
    if json_array_length(organisation_data(v_g->>'slug')->'branches') <> 2 then raise exception '0069: branches missing'; end if;
    v_d := session_reach(v_g->>'slug', v_os);
    if (v_d->'slugs')::text <> json_build_array(v_b2->>'slug', v_b1->>'slug')::text or v_d->>'business_role' <> 'owner' then
      raise exception '0069: group reaches %', v_d; end if;
    update tenants set organisation_id = null, branch_label = null where slug = v_b2->>'slug';
    if (session_reach(v_g->>'slug', v_os)->'slugs')::text <> json_build_array(v_b1->>'slug')::text then
      raise exception '0069: removed branch still open'; end if;

    -- a business session has no reach at all, whatever else shares its name
    if session_reach(v_own->>'slug', 't') is not null then raise exception '0069: a business was given reach'; end if;
    if has_function_privilege('anon', 'public.session_reach(text,text)', 'execute') then
      raise exception '0069: anon can call session_reach'; end if;
    raise exception using errcode = 'P0042', message = 'undo probe';
  exception when sqlstate 'P0042' then null;
  end;
end $$;

-- CHECK
--   select count(*) from tenants where name like 'Probe 0069%';        -- 0
--   select session_reach('damai-clinic', 't');                         -- null
