-- 0052 — the price list is for customer-facing agents only, and one compiler.
--
-- 0051 taught rebuild_prompt to fill {{SERVICES}} for every active agent. But
-- internal agents (HR, payroll, finance) whose template still carried
-- {{SERVICES}} — a legacy slot add_agent used to pour their own starter notes
-- into — were then handed the business's customer price list, which they have
-- no business quoting. An HR agent does not read out consultation fees.
--
-- Two other things were off and are tidied here:
--  - rebuild_agent (compile one agent) and rebuild_prompt (compile the lot) had
--    grown two near-identical copies of the same substitution. rebuild_prompt
--    now simply loops over rebuild_agent, so there is one place that compiles an
--    agent and one place to change.
--  - add_agent seeded an internal agent's compiled_prompt by hand, pouring the
--    'knows' payload into {{SERVICES}} and skipping the compiler entirely, so a
--    freshly created internal agent never had {{KNOWLEDGE}} substituted until
--    something else rebuilt it. It now stores starter notes as the agent's own
--    scoped knowledge and compiles through rebuild_agent like everything else.

-- rebuild_agent: the single compiler. Services (a customer price list) go only
-- to public agents; internal agents get an empty services slot, whatever their
-- template says. Knowledge stays scoped: the agent's own plus unscoped,
-- business-wide notes, never another agent's.
create or replace function public.rebuild_agent(p_agent_id uuid)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant uuid; v_tpl text; v_slug text; v_aud text;
  v_services text; v_know text; v_prompt text; v_v int;
begin
  select tenant_id, prompt_template, slug, audience
    into v_tenant, v_tpl, v_slug, v_aud
  from ai_employees where id = p_agent_id;
  if v_tpl is null then return json_build_object('ok',false,'reason','no_template'); end if;

  if v_aud = 'public' then
    select string_agg(
             '- ' || name
             || case when price_local is null then ' (price on enquiry)'
                     else ' — ' || currency_code || ' ' ||
                          trim(to_char(price_local,'FM999999990.00')) end
             || case when duration_minutes is null then ''
                     else ', about ' || duration_minutes || ' minutes' end
             || case when description is null or description = '' then ''
                     else '. ' || description end,
             E'\n' order by price_local nulls last)
      into v_services
    from items where tenant_id = v_tenant and is_active;
  end if;

  select string_agg('## ' || title || E'\n' || body, E'\n\n' order by created_at)
    into v_know
  from knowledge
  where tenant_id = v_tenant and is_active
    and (agent_slug is null or agent_slug = v_slug);

  v_prompt := replace(v_tpl, '{{SERVICES}}',
                case when v_aud = 'public' then coalesce(v_services, '(none listed)')
                     else coalesce(v_services, '') end);
  v_prompt := replace(v_prompt, '{{KNOWLEDGE}}',
                coalesce(v_know, '(nothing added yet — say you will check and have a colleague follow up)'));

  update ai_employees
     set compiled_prompt = v_prompt,
         compiled_tokens = ceil(length(v_prompt)/4.0),
         config_version = config_version + 1,
         updated_at = now()
   where id = p_agent_id
  returning config_version into v_v;

  return json_build_object('ok',true,'config_version',v_v);
end; $function$;

-- rebuild_prompt: compile every active agent for a business, through the one
-- compiler above. Keeps the old return shape (ok/tokens/services_listed) and
-- adds the count.
create or replace function public.rebuild_prompt(p_slug text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant uuid; r record; v_n int := 0; v_primary_tokens int := 0; v_count int;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  select count(*) into v_count from items where tenant_id = v_tenant and is_active;

  for r in
    select id, is_primary from ai_employees
    where tenant_id = v_tenant and status = 'active' and prompt_template is not null
  loop
    perform rebuild_agent(r.id);
    v_n := v_n + 1;
    if r.is_primary then
      select compiled_tokens into v_primary_tokens from ai_employees where id = r.id;
    end if;
  end loop;

  if v_n = 0 then return json_build_object('ok',false,'reason','no_agent'); end if;
  return json_build_object('ok',true,'agents_rebuilt',v_n,
                           'tokens',v_primary_tokens,
                           'services_listed',coalesce(v_count,0));
end; $function$;

-- add_agent: internal agents now compile through rebuild_agent too. Starter
-- notes passed as 'knows' become the agent's own scoped knowledge instead of
-- being forced into the services slot.
create or replace function public.add_agent(p_tenant_slug text, p_payload json)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant   uuid;
  v_name     text;
  v_tz       text;
  v_phone    text;
  v_sector   text := coalesce(p_payload->>'sector', 'general');
  v_persona  text := nullif(trim(p_payload->>'agent'), '');
  v_dept     text := nullif(trim(p_payload->>'department'), '');
  v_know     text := nullif(trim(p_payload->>'knows'), '');
  v_tpl      sector_templates%rowtype;
  v_slug     text;
  v_base     text;
  v_n        int := 1;
  v_id       uuid;
  v_audience text;
begin
  select id, name, coalesce(timezone,'Asia/Kuala_Lumpur'), phone
    into v_tenant, v_name, v_tz, v_phone
  from tenants where slug = p_tenant_slug;

  if v_tenant is null then
    return json_build_object('ok', false, 'reason', 'unknown_tenant');
  end if;

  select * into v_tpl from sector_templates where sector_id = v_sector;
  if not found then
    return json_build_object('ok', false, 'reason', 'unknown_sector');
  end if;

  v_persona  := coalesce(v_persona, v_tpl.agent_default);
  v_audience := sector_audience(v_sector);

  v_base := slugify(v_persona);
  if v_base = '' then v_base := v_sector; end if;
  v_slug := v_base;
  while exists (select 1 from ai_employees
                 where tenant_id = v_tenant and slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into ai_employees (
    tenant_id, agent_id, sector_id, persona_name, role_name, language_default,
    status, slug, audience, department, is_primary, prompt_template
  ) values (
    v_tenant, 'AGENT-' || lpad((
      select count(*) + 1 from ai_employees where tenant_id = v_tenant
    )::text, 3, '0'),
    v_sector, v_persona,
    coalesce(v_dept, v_tpl.label), 'en', 'active',
    v_slug, v_audience, coalesce(v_dept, v_tpl.label), false,
    replace(replace(replace(replace(replace(
      v_tpl.prompt_template,
      '{{AGENT}}',    v_persona),
      '{{BUSINESS}}', v_name),
      '{{HOURS}}',    hours_sentence(v_tpl.hours_default)),
      '{{PHONE}}',    coalesce(v_phone, 'not listed')),
      '{{TZ}}',       v_tz)
  ) returning id into v_id;

  -- Starter notes, if any, are this agent's own knowledge — scoped to it, kept
  -- out of the customer price list and out of every other agent.
  if v_know is not null then
    insert into knowledge (tenant_id, title, body, agent_slug, is_active)
    values (v_tenant, 'Starter notes', v_know, v_slug, true);
  end if;

  perform rebuild_agent(v_id);

  return json_build_object('ok', true, 'agent_slug', v_slug,
                           'agent', v_persona, 'audience', v_audience);
end;
$function$;
