-- ============================================================================
-- 0056_agent_actions.sql — real in-chat actions, beyond taking a booking.
-- Run AFTER 0055. Safe to re-run.
--
-- Until now a public agent could do exactly one thing that changed the world:
-- take a booking. It could not move one, cancel one, take a message, or know it
-- had met you before. That is the whole of "it only answers, it doesn't work".
--
-- These add the actions a real receptionist actually performs:
--   • reschedule an existing appointment, in the conversation
--   • cancel an existing appointment, in the conversation
--   • take a message (a lead / callback) when the answer needs a human
--   • recall a returning customer, so the agent can greet them by name
--
-- Same contract as [[BOOK]] (see docs/RUNTIME.md and the chat route): the model
-- emits a tag, the server validates and executes here, and the model never sees
-- an id and never writes SQL.
--
-- WHY FIND THE BOOKING THIS WAY. The model is never handed a booking id. We find
-- the booking the way a receptionist does: it belongs to whoever is speaking —
-- this conversation, or the phone they give. The actual change then reuses
-- cancel_by_token / reschedule_by_token from 0030 unchanged, so every guard
-- (opening hours, the two-hour cut-off, whether a resource is free) still holds
-- and the business still gets its outbox alert. We only resolve "which booking";
-- 0030 still decides "may this change happen".
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- Cancel, from inside the conversation.
--
-- Returns the same shape as cancel_by_token on success. Adds two reasons of its
-- own before it gets that far: no_booking (nothing upcoming we can match to this
-- person) and multiple (more than one — the agent must ask which, and is handed
-- a plain list to read back).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function cancel_in_chat(
  p_tenant_slug text,
  p_conversation_id uuid,
  p_phone text default null,
  p_reason text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_n int; v_token text; v_list text; v_phone text;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- digits only, so "+60 12-345 6789" and "0123456789" compare the same
  v_phone := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');

  with cand as (
    select b.manage_token, b.scheduled_at,
           coalesce(i.name, 'appointment') as service
    from bookings b
    left join items i on i.id = b.item_id
    where b.tenant_id = v_tenant
      and b.status in ('pending', 'confirmed')
      and b.scheduled_at > now()
      and (b.conversation_id = p_conversation_id
           or (v_phone is not null
               and regexp_replace(coalesce(b.contact_phone, ''), '\D', '', 'g') = v_phone))
  )
  select count(*)::int,
         (array_agg(manage_token order by scheduled_at))[1],
         string_agg(to_char(scheduled_at, 'Dy DD Mon HH24:MI') || ' (' || service || ')',
                    '; ' order by scheduled_at)
    into v_n, v_token, v_list
  from cand;

  if coalesce(v_n, 0) = 0 then
    return json_build_object('ok', false, 'reason', 'no_booking');
  end if;
  if v_n > 1 then
    return json_build_object('ok', false, 'reason', 'multiple', 'options', v_list);
  end if;

  -- reuse 0030: every cancellation guard and the owner alert live there
  return cancel_by_token(v_token, p_reason);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Reschedule, from inside the conversation. p_new_local is a local wall-clock
-- time ("2026-12-22T15:00"), the same format [[BOOK]] uses, resolved against the
-- business's timezone by reschedule_by_token.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function reschedule_in_chat(
  p_tenant_slug text,
  p_conversation_id uuid,
  p_new_local text,
  p_phone text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_n int; v_token text; v_list text; v_phone text;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;

  v_phone := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');

  with cand as (
    select b.manage_token, b.scheduled_at,
           coalesce(i.name, 'appointment') as service
    from bookings b
    left join items i on i.id = b.item_id
    where b.tenant_id = v_tenant
      and b.status in ('pending', 'confirmed')
      and b.scheduled_at > now()
      and (b.conversation_id = p_conversation_id
           or (v_phone is not null
               and regexp_replace(coalesce(b.contact_phone, ''), '\D', '', 'g') = v_phone))
  )
  select count(*)::int,
         (array_agg(manage_token order by scheduled_at))[1],
         string_agg(to_char(scheduled_at, 'Dy DD Mon HH24:MI') || ' (' || service || ')',
                    '; ' order by scheduled_at)
    into v_n, v_token, v_list
  from cand;

  if coalesce(v_n, 0) = 0 then
    return json_build_object('ok', false, 'reason', 'no_booking');
  end if;
  if v_n > 1 then
    return json_build_object('ok', false, 'reason', 'multiple', 'options', v_list);
  end if;

  -- reuse 0030: hours, past-date, too-soon and free-resource checks all apply
  return reschedule_by_token(v_token, p_new_local);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Take a message. When the agent cannot finish something itself and it is not an
-- emergency escalation, it captures who to call back and about what, so a
-- conversation that would have drifted off becomes a follow-up the owner sees.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists leads (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id) on delete cascade,
  conversation_id uuid references conversations(id) on delete set null,
  name            text,
  phone           text,
  topic           text,
  status          text not null default 'new',   -- new | contacted | closed
  created_at      timestamptz not null default now()
);

create index if not exists leads_tenant_idx on leads(tenant_id, created_at desc);

create or replace function capture_lead(
  p_tenant_slug text,
  p_conversation_id uuid,
  p_name text default null,
  p_phone text default null,
  p_topic text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_name text; v_lead uuid;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- a message with no way to reach anyone back is not worth recording
  if nullif(trim(coalesce(p_phone, '')), '') is null then
    return json_build_object('ok', false, 'reason', 'no_contact');
  end if;

  v_name := coalesce(nullif(trim(coalesce(p_name, '')), ''), 'A customer');

  insert into leads (tenant_id, conversation_id, name, phone, topic)
  values (v_tenant, p_conversation_id, v_name,
          trim(p_phone), nullif(trim(coalesce(p_topic, '')), ''))
  returning id into v_lead;

  -- tell the business, the same way a cancellation does (0030): a message nobody
  -- sees is a lost customer. booking_id is null — this is not about a booking.
  insert into outbox (tenant_id, booking_id, source, to_address, subject, body, send_after)
  select v_tenant, null, 'lead_alert', e,
    'Callback: ' || v_name || coalesce(' — ' || nullif(trim(coalesce(p_topic, '')), ''), ''),
    v_name || ' asked for a callback.' || E'\n' ||
    'Phone: ' || trim(p_phone) || E'\n' ||
    coalesce('About: ' || nullif(trim(coalesce(p_topic, '')), '') || E'\n', '') ||
    'Captured by your assistant.',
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

  return json_build_object('ok', true, 'name', v_name);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Recall a returning customer. The chat route calls this on resolve and, if it
-- finds them, tells the agent in one line so it can greet them properly instead
-- of treating every regular like a stranger. Keyed on the session, which is
-- stable per browser (localStorage) and per WhatsApp number (wa:<phone>).
--
-- It returns a last visit, never a record to quote: a name to use and what they
-- last came in for, so "good to see you again" is possible, not "your balance".
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function customer_recall(p_tenant_slug text, p_session text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_tenant uuid; v_cust uuid; v record; v_count int;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then return json_build_object('seen', false); end if;

  select id into v_cust from customers
   where tenant_id = v_tenant and external_id = p_session;
  if v_cust is null then return json_build_object('seen', false); end if;

  select count(*)::int into v_count
    from bookings
   where tenant_id = v_tenant and customer_id = v_cust
     and status in ('pending', 'confirmed', 'completed');

  if coalesce(v_count, 0) = 0 then
    return json_build_object('seen', false);
  end if;

  select coalesce(c.name, '') as name, i.name as service, b.scheduled_at
    into v
  from bookings b
  left join items i on i.id = b.item_id
  left join customers c on c.id = b.customer_id
  where b.tenant_id = v_tenant and b.customer_id = v_cust
    and b.status in ('pending', 'confirmed', 'completed')
  order by b.scheduled_at desc
  limit 1;

  return json_build_object(
    'seen', true,
    'name', nullif(v.name, ''),
    'last_service', v.service,
    'last_when', v.scheduled_at,
    'visits', v_count);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Locked down like every other action function (0030, 0036): never callable by a
-- browser session, only by the server through the service role.
-- ─────────────────────────────────────────────────────────────────────────────
revoke execute on function
  cancel_in_chat(text, uuid, text, text),
  reschedule_in_chat(text, uuid, text, text),
  capture_lead(text, uuid, text, text, text),
  customer_recall(text, text)
  from public, anon, authenticated;

grant execute on function
  cancel_in_chat(text, uuid, text, text),
  reschedule_in_chat(text, uuid, text, text),
  capture_lead(text, uuid, text, text, text),
  customer_recall(text, text)
  to service_role;

-- ============================================================================
-- CHECK (run after)
--   -- against a real upcoming booking's conversation:
--   select reschedule_in_chat('damai-clinic', '<conversation_id>', '2026-12-30T15:00');
--   select cancel_in_chat('damai-clinic', '<conversation_id>', null, 'changed plans');
--   select cancel_in_chat('damai-clinic', gen_random_uuid(), null);   -> no_booking
--   select capture_lead('damai-clinic', null, 'Sara', '0123456789', 'insurance');
--   select capture_lead('damai-clinic', null, 'Sara', null);          -> no_contact
--   select customer_recall('damai-clinic', 'web-xxxx');               -> seen true/false
-- ============================================================================
