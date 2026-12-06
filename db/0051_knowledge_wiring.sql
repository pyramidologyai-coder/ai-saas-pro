-- 0051 — wire the knowledge base into every agent, per agent.
--
-- Three faults, fixed together, because fixing one without the others either
-- does nothing or opens a leak:
--
--  1. No sector template contained the {{KNOWLEDGE}} placeholder. rebuild_prompt
--     has always substituted it, but with nothing to substitute into, so every
--     typed note and every uploaded document was stored and then never compiled
--     into any agent. The whole knowledge base was dead on arrival.
--
--  2. rebuild_prompt only ever recompiled the primary agent
--     (order by is_primary desc limit 1). A business running HR, payroll,
--     finance or owner-insights agents alongside its receptionist never had
--     those recompiled, so they never picked up a template change or new
--     knowledge. It now recompiles every active agent, each from its own
--     template.
--
--  3. Knowledge was read tenant-wide, ignoring knowledge.agent_slug. Now that
--     {{KNOWLEDGE}} actually injects, that would have poured an internal HR
--     handbook straight into the public receptionist's prompt. Each agent now
--     receives only the knowledge scoped to it (agent_slug = its own slug) plus
--     business-wide notes left unscoped (agent_slug is null). Internal material
--     must therefore be saved against its agent — which is why save_document
--     below now accepts an agent_slug, as save_knowledge already did.

-- 1 · Give every template a knowledge section, but only where it has none, so
--     re-running this migration is harmless and a hand-edited template keeps its
--     own wording.
update sector_templates
   set prompt_template = prompt_template || E'\n\n'
     || 'WHAT THIS BUSINESS HAS TOLD YOU' || E'\n'
     || 'Below are the business''s own notes — its policies, FAQs, and any '
     || 'documents staff have added (a price list, an FAQ sheet, a staff '
     || 'handbook). Treat them as true and more authoritative than your general '
     || 'knowledge, and answer from them whenever they are relevant. If they do '
     || 'not cover the question, say you will check and have a colleague follow '
     || 'up — never invent a policy, price, figure or fact.' || E'\n\n'
     || '{{KNOWLEDGE}}'
 where position('{{KNOWLEDGE}}' in prompt_template) = 0;

-- 1b · Every existing agent carries its OWN copy of the template, taken when
--      the agent was created, and rebuild_prompt compiles from that copy — not
--      from sector_templates. So the agents already out there need the same
--      patch, or step 1 only ever helps agents created from now on. Append-only
--      and guarded on the placeholder, so a per-agent edited template keeps its
--      wording and is not re-seeded.
update ai_employees
   set prompt_template = prompt_template || E'\n\n'
     || 'WHAT THIS BUSINESS HAS TOLD YOU' || E'\n'
     || 'Below are the business''s own notes — its policies, FAQs, and any '
     || 'documents staff have added (a price list, an FAQ sheet, a staff '
     || 'handbook). Treat them as true and more authoritative than your general '
     || 'knowledge, and answer from them whenever they are relevant. If they do '
     || 'not cover the question, say you will check and have a colleague follow '
     || 'up — never invent a policy, price, figure or fact.' || E'\n\n'
     || '{{KNOWLEDGE}}'
 where status = 'active' and prompt_template is not null
   and position('{{KNOWLEDGE}}' in prompt_template) = 0;

-- 2 · rebuild_prompt: recompile EVERY active agent, each from its own template,
--     with services (shared across the business) and its own knowledge.
create or replace function public.rebuild_prompt(p_slug text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant uuid; v_services text; v_count int;
  v_prompt text; v_know text; r record;
  v_n int := 0; v_primary_tokens int := 0;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  -- Services are the same for the whole business, so compile the list once.
  select string_agg(
           '- ' || name
           || case when price_local is null then ' (price on enquiry)'
                   else ' — ' || currency_code || ' ' ||
                        trim(to_char(price_local,'FM999999990.00')) end
           || case when duration_minutes is null then ''
                   else ', about ' || duration_minutes || ' minutes' end
           || case when description is null or description = '' then ''
                   else '. ' || description end,
           E'\n' order by price_local nulls last), count(*)
    into v_services, v_count
  from items where tenant_id = v_tenant and is_active;

  for r in
    select id, slug, prompt_template, is_primary
    from ai_employees
    where tenant_id = v_tenant and status = 'active' and prompt_template is not null
  loop
    -- This agent's knowledge: its own, plus business-wide notes left unscoped.
    -- An entry scoped to another agent (e.g. the HR handbook) is never included,
    -- so a public agent cannot be handed staff-only material.
    select string_agg('## ' || title || E'\n' || body, E'\n\n' order by created_at)
      into v_know
    from knowledge
    where tenant_id = v_tenant and is_active
      and (agent_slug is null or agent_slug = r.slug);

    v_prompt := replace(r.prompt_template, '{{SERVICES}}', coalesce(v_services, '(none listed)'));
    v_prompt := replace(v_prompt, '{{KNOWLEDGE}}',
                  coalesce(v_know, '(nothing added yet — say you will check and have a colleague follow up)'));

    update ai_employees
       set compiled_prompt = v_prompt,
           compiled_tokens = ceil(length(v_prompt)/4.0),
           config_version = config_version + 1,
           updated_at = now()
     where id = r.id;

    v_n := v_n + 1;
    if r.is_primary then v_primary_tokens := ceil(length(v_prompt)/4.0); end if;
  end loop;

  if v_n = 0 then return json_build_object('ok',false,'reason','no_agent'); end if;

  -- Keep the old shape (callers read ok/tokens/services_listed); add the count.
  return json_build_object('ok',true,'agents_rebuilt',v_n,
                           'tokens',v_primary_tokens,
                           'services_listed',coalesce(v_count,0));
end; $function$;

-- 3 · save_document: accept an optional agent_slug and stamp it on every chunk,
--     so an uploaded staff handbook can belong to the HR agent alone. Unchanged
--     otherwise. Without a slug the document stays business-wide, as before.
create or replace function public.save_document(p_slug text, p_role text, p_payload json)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_tenant uuid; v_doc uuid; v_chunk json; v_i int := 0;
  v_words int := 0; v_title text; v_budget json; v_agent text;
begin
  if not guard(p_role, 'settings') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;

  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  -- A missing key makes json_typeof return NULL, and NULL <> 'array' is NULL,
  -- not true — so the guard would pass and we'd import nothing silently.
  if coalesce(json_typeof(p_payload->'chunks'), 'null') <> 'array'
     or json_array_length(coalesce(p_payload->'chunks', '[]'::json)) = 0 then
    return json_build_object('ok', false, 'reason', 'no_text',
      'hint', 'The file had no readable text. A scanned PDF needs OCR first.');
  end if;

  v_title := coalesce(nullif(trim(p_payload->>'filename'), ''), 'Document');
  v_agent := nullif(trim(coalesce(p_payload->>'agent_slug','')), '');

  insert into documents (tenant_id, filename, mime, bytes, pages, status, uploaded_by)
  values (v_tenant, v_title, nullif(p_payload->>'mime',''),
          nullif(p_payload->>'bytes','')::int,
          nullif(p_payload->>'pages','')::int,
          'processing', nullif(p_payload->>'by',''))
  returning id into v_doc;

  for v_chunk in select * from json_array_elements(p_payload->'chunks') loop
    if nullif(trim(v_chunk->>'text'), '') is not null then
      insert into knowledge (tenant_id, title, body, document_id, chunk_index, agent_slug)
      values (v_tenant,
              coalesce(nullif(trim(v_chunk->>'heading'), ''),
                       v_title || ' (' || (v_i + 1) || ')'),
              trim(v_chunk->>'text'), v_doc, v_i, v_agent);
      v_words := v_words + coalesce(
        array_length(regexp_split_to_array(trim(v_chunk->>'text'), '\s+'), 1), 0);
      v_i := v_i + 1;
    end if;
  end loop;

  if v_i = 0 then
    update documents set status = 'failed', error = 'no usable text' where id = v_doc;
    return json_build_object('ok', false, 'reason', 'no_text');
  end if;

  update documents
     set status = 'ready', chunk_count = v_i, word_count = v_words
   where id = v_doc;

  perform rebuild_prompt(p_slug);
  v_budget := knowledge_budget(v_tenant);

  return json_build_object('ok', true, 'document_id', v_doc,
    'chunks', v_i, 'words', v_words, 'budget', v_budget);
end; $function$;
