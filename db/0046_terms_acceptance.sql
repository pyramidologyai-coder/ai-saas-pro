-- 0046 — Record when an owner accepted the terms, and which version.
--
-- 0044 added consent_emails / consent_at / consent_version, but those record the
-- marketing opt-in, and consent_at is only stamped when the box is ticked. Once
-- that box correctly started unticked, the ordinary signup left no record at all
-- that the owner had agreed to the terms and privacy policy, or to which wording.
-- Found by a test signup on the preview on 5 Dec 2026: every consent column null.
--
-- Terms acceptance and marketing consent are different things and stay in
-- different columns. Every owner accepts the terms (the form says so on the
-- button); only some opt in to marketing.
--
-- Stamped only when the payload carries terms_version. add_branch,
-- agency_add_client and smoke_test also call create_tenant, and none of those is
-- an owner agreeing to anything, so they must leave these null rather than
-- claim an acceptance that never happened. Only /api/signup sends it, and that
-- route refuses a signup without it.
--
-- Also: the colour fallback was still the old teal #1D6A8C. Signup always sends
-- a colour, so this only shows for a branch or agency client created without
-- one; it now falls back to the current tenant default, #3A2EFF.
--
-- Otherwise create_tenant is exactly as 0044 left it. Idempotent.

alter table tenants
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text;

create or replace function public.create_tenant(p_payload json)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_name     text := trim(p_payload->>'name');
  v_sector   text := coalesce(p_payload->>'sector', 'general');
  v_email    text := nullif(trim(p_payload->>'email'), '');
  v_phone    text := nullif(trim(p_payload->>'phone'), '');
  v_address  text := nullif(trim(p_payload->>'address'), '');
  v_tagline  text := nullif(trim(p_payload->>'tagline'), '');
  v_color    text := coalesce(nullif(p_payload->>'color',''), '#3A2EFF');
  v_agent    text := nullif(trim(p_payload->>'agent'), '');
  v_hours    jsonb := nullif(p_payload->>'hours','')::jsonb;
  v_services json := p_payload->'services';
  -- A verified Google user id (passed only after the route checks the token).
  -- When present we link the business to the person directly, so it can never
  -- be orphaned by an email that does not match. Consent is captured here too,
  -- so there is a record of who agreed to be emailed, and when.
  v_user     uuid := nullif(p_payload->>'user_id','')::uuid;
  v_consent  boolean := coalesce((p_payload->>'consent')::boolean, false);
  v_cons_ver text := nullif(trim(p_payload->>'consent_version'), '');
  -- Present only from the signup form. See the header for why it is not
  -- defaulted.
  v_terms    text := nullif(left(trim(p_payload->>'terms_version'), 20), '');
  v_tpl      sector_templates%rowtype;
  v_slug     text; v_base text; v_n int := 1;
  v_tenant   uuid; v_agent_id uuid; v_code text; v_svc json;
  v_persona  text; v_agent_slug text;
begin
  if v_name is null or length(v_name) < 2 then
    return json_build_object('ok', false, 'reason', 'name_required');
  end if;

  select * into v_tpl from sector_templates where sector_id = v_sector;
  if not found then
    select * into v_tpl from sector_templates where sector_id = 'general';
    v_sector := 'general';
  end if;
  if not found then
    return json_build_object('ok', false, 'reason', 'no_sector_templates');
  end if;

  -- A customer signs up a public business, never an internal agent role
  -- (HR, payroll, finance, owner insights). The form only offers public
  -- types; this stops a crafted request creating an internal one.
  if sector_audience(v_sector) <> 'public' then
    return json_build_object('ok', false, 'reason', 'sector_not_public');
  end if;

  v_base := slugify(v_name);
  if v_base = '' then v_base := 'business'; end if;
  v_slug := v_base;
  while exists (select 1 from tenants where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  loop
    v_code := upper(v_base) || '-' || random_code(6);
    exit when not exists (select 1 from tenants where access_code = v_code);
  end loop;

  insert into tenants (
    name, slug, email, phone, country_code, vertical, status, timezone,
    default_language, wallet_balance_usd, brand_color, brand_subtitle,
    brand_greeting, brand_suggestions, opening_hours, address, tagline, access_code,
    consent_emails, consent_at, consent_version,
    terms_accepted_at, terms_version
  ) values (
    v_name, v_slug, coalesce(v_email, 'owner@' || v_slug || '.local'), v_phone,
    'MY', v_sector, 'trial', 'Asia/Kuala_Lumpur', 'en', 2.0000,
    v_color, v_name || ' · replies instantly',
    v_tpl.greeting, v_tpl.suggestions,
    coalesce(v_hours, v_tpl.hours_default), v_address, v_tagline, v_code,
    v_consent,
    case when v_consent then now() else null end,
    case when v_consent then coalesce(v_cons_ver, 'v1') else null end,
    case when v_terms is not null then now() else null end,
    v_terms
  ) returning id into v_tenant;

  -- Link the owner by their verified Google id, if we have one. Guarded on a
  -- real auth user so a bad id cannot fail the whole signup.
  if v_user is not null and exists (select 1 from auth.users u where u.id = v_user) then
    insert into memberships (user_id, tenant_id, role)
    values (v_user, v_tenant, 'owner')
    on conflict (user_id, tenant_id) do nothing;
  end if;

  v_persona    := coalesce(v_agent, v_tpl.agent_default);
  v_agent_slug := coalesce(nullif(slugify(v_persona), ''), 'agent');

  insert into ai_employees (
    tenant_id, agent_id, sector_id, persona_name, role_name,
    language_default, status, slug, audience, department, is_primary,
    prompt_template
  ) values (
    v_tenant, 'AGENT-001', v_sector,
    v_persona, 'AI Receptionist',
    'en', 'active', v_agent_slug, 'public', 'Front desk', true,
    replace(replace(replace(replace(replace(
      v_tpl.prompt_template,
      '{{AGENT}}',    v_persona),
      '{{BUSINESS}}', v_name),
      '{{HOURS}}',    hours_sentence(coalesce(v_hours, v_tpl.hours_default))),
      '{{PHONE}}',    coalesce(v_phone, 'not listed')),
      '{{TZ}}',       'Asia/Kuala_Lumpur')
  ) returning id into v_agent_id;

  if v_services is not null and json_typeof(v_services) = 'array' then
    for v_svc in select * from json_array_elements(v_services) loop
      if nullif(trim(v_svc->>'name'), '') is not null then
        insert into items (tenant_id, name, description, price_local,
                           currency_code, duration_minutes, is_bookable)
        values (v_tenant, trim(v_svc->>'name'),
                nullif(trim(coalesce(v_svc->>'description','')), ''),
                nullif(v_svc->>'price','')::numeric,
                coalesce(nullif(v_svc->>'currency',''), 'MYR'),
                nullif(v_svc->>'minutes','')::int,
                true);
      end if;
    end loop;
  end if;

  insert into tenant_domains (tenant_id, domain, status)
  values (v_tenant, 'localhost', 'active'), (v_tenant, '*.vercel.app', 'active')
  on conflict (domain) do nothing;

  perform rebuild_prompt(v_slug);

  return json_build_object(
    'ok', true, 'slug', v_slug, 'access_code', v_code,
    'agent', v_persona, 'sector', v_sector
  );
end;
$function$;
