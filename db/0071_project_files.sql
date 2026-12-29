-- 0071 — pictures and pages shown on the project page, such as the designs.
--
-- Kept here and not in the code for the same reason as the words (0066): the
-- repository can be read by anyone, and these are not published yet.
--
-- Safe to run twice.

create table if not exists public.project_files (
  slug       text primary key,
  title      text not null,
  position   int  not null default 0,
  mime       text not null check (mime in ('text/html', 'image/jpeg')),
  -- A page is stored as it is, a picture as base64.
  body       text not null,
  updated_at timestamptz not null default now()
);

-- Row security with no policies: only the server, through the service role.
alter table public.project_files enable row level security;
revoke all on public.project_files from anon, authenticated;
grant select, insert, update, delete on public.project_files to service_role;

-- What the page shows about the AI employees: how many of each kind, what the
-- businesses have taught them, and how long an answer takes. Worked out here
-- because the database's API returns at most 1,000 rows of a table, and a
-- middle value taken from the first 1,000 replies would quietly be wrong.
--
-- The time is the server's own: from the question arriving to the answer being
-- ready. The journey to the customer's phone is not in it.
create or replace function public.project_agents()
returns json
language sql
stable
security definer
set search_path = public
as $$
  with kinds as (
    select e.sector_id as kind, count(*) as agents
    from ai_employees e where e.status = 'active' group by e.sector_id
  )
  select coalesce(json_agg(json_build_object(
    'kind', k.kind,
    'agents', k.agents,
    'rule_words', (select array_length(regexp_split_to_array(trim(s.prompt_template), '\s+'), 1)
                   from sector_templates s where s.sector_id = k.kind),
    'notes', n.notes, 'note_words', n.words,
    'chats', (select count(*) from conversations c join ai_employees e on e.id = c.ai_employee_id
              where e.sector_id = k.kind and e.status = 'active'),
    'replies', r.replies, 'middle_ms', r.middle_ms, 'slow_ms', r.slow_ms, 'last_reply', r.last_reply,
    'list', (select json_agg(json_build_object(
               'name', e.persona_name, 'business', t.name, 'middle_ms', a.middle_ms, 'replies', a.replies,
               'notes', (select count(*) from knowledge w where w.tenant_id = e.tenant_id and w.is_active
                         and (w.agent_slug is null or w.agent_slug = e.slug)))
               order by a.replies desc, t.name, e.persona_name)
             from ai_employees e join tenants t on t.id = e.tenant_id
             cross join lateral (
               select count(*) as replies,
                      round(percentile_cont(0.5) within group (order by d.latency_ms)) as middle_ms
               from ai_decision_log d where d.ai_employee_id = e.id and d.latency_ms > 0) a
             where e.sector_id = k.kind and e.status = 'active')
  )), '[]'::json)
  from kinds k
  cross join lateral (
    -- A note shared by three agents of one business is still one note.
    select count(*) as notes,
           coalesce(sum(array_length(regexp_split_to_array(trim(w.body), '\s+'), 1)), 0) as words
    from knowledge w where w.is_active and exists (
      select 1 from ai_employees e where e.tenant_id = w.tenant_id and e.sector_id = k.kind
        and e.status = 'active' and (w.agent_slug is null or w.agent_slug = e.slug))) n
  cross join lateral (
    select count(*) as replies,
           round(percentile_cont(0.5) within group (order by d.latency_ms)) as middle_ms,
           round(percentile_cont(0.9) within group (order by d.latency_ms)) as slow_ms,
           max(d.created_at) as last_reply
    from ai_decision_log d join ai_employees e on e.id = d.ai_employee_id
    where e.sector_id = k.kind and e.status = 'active' and d.latency_ms > 0) r;
$$;

revoke all on function public.project_agents() from public, anon, authenticated;
grant execute on function public.project_agents() to service_role;
