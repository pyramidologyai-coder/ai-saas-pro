-- 0064 · The owner can answer a customer, and the agent steps aside while they do.
--
-- Until now a person could read a conversation but not take part in it. When
-- the agent said "a colleague will follow up", the follow-up had to happen by
-- phone or not at all, and the customer, still on the page, heard nothing.
-- messages has always allowed sender_type 'human', and conversations has
-- human_message_count and assigned_to, but nothing ever wrote them.
--
-- What this adds:
--   conversations.human_until  while it is in the future, a person has the
--                              conversation and the chat route saves what the
--                              customer writes without asking the model.
--   owner_reply()   saves the reply and holds the conversation for 30 minutes
--                   from that reply. A timed hold rather than a switch, because
--                   an owner who closes the tab without handing back would
--                   otherwise leave the customer talking to nobody for good.
--   hand_back()     ends the hold at once.
--   inbox()         the conversations, newest first, with who spoke last.
--   staff_replies() what the customer's page polls for: staff messages after
--                   a point in time, for one session.
--   conversation_thread() also returns the channel, the hold and message ids.
--
-- owner_reply and hand_back go through guarded_action like every other
-- dashboard write, so the role is checked (handle_chats: owner, manager,
-- staff) and the reply goes in the audit log. Both take a conversation id and
-- no business, so they join the list guarded_action checks ownership for.
--
-- Delivery is the route's job, not this file's: the web page polls
-- staff_replies, and Telegram and WhatsApp are sent from /api/dashboard.

alter table conversations add column if not exists human_until timestamptz;

create or replace function owner_reply(p_slug text, p_role text, p_payload json)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid := nullif(p_payload->>'id','')::uuid;
  v_body text := trim(coalesce(p_payload->>'body',''));
  v_tenant uuid; v_msg uuid; v_at timestamptz; v_until timestamptz;
  v_channel text; v_session text;
begin
  if not guard(p_role, 'handle_chats') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if v_body = '' then return json_build_object('ok', false, 'reason', 'body_required'); end if;
  if length(v_body) > 2000 then return json_build_object('ok', false, 'reason', 'too_long'); end if;

  select c.tenant_id, c.channel, cu.external_id into v_tenant, v_channel, v_session
    from conversations c
    join tenants t on t.id = c.tenant_id
    left join customers cu on cu.id = c.customer_id
   where c.id = v_conv and t.slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'not_found'); end if;

  insert into messages (tenant_id, conversation_id, sender_type, body)
  values (v_tenant, v_conv, 'human', v_body)
  returning id, created_at into v_msg, v_at;

  v_until := now() + interval '30 minutes';
  -- A reply reopens a conversation that had been closed, because the customer
  -- is being spoken to again.
  update conversations
     set human_until = v_until,
         status = case when status in ('resolved','closed') then 'open' else status end
   where id = v_conv;

  return json_build_object('ok', true, 'message_id', v_msg, 'at', v_at,
                           'channel', v_channel, 'session', v_session,
                           'human_until', v_until);
end $$;

create or replace function hand_back(p_slug text, p_role text, p_payload json)
returns json language plpgsql security definer set search_path = public as $$
declare v_conv uuid := nullif(p_payload->>'id','')::uuid; v_agent text;
begin
  if not guard(p_role, 'handle_chats') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  update conversations c set human_until = null
    from tenants t
   where t.id = c.tenant_id and t.slug = p_slug and c.id = v_conv;
  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  select a.persona_name into v_agent
    from conversations c join ai_employees a on a.id = c.ai_employee_id where c.id = v_conv;
  return json_build_object('ok', true, 'agent', v_agent);
end $$;

create or replace function inbox(p_slug text, p_limit int default 60)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ok', true, 'conversations', coalesce(json_agg(x order by x.sort_at desc), '[]'::json))
  from (
    select c.id,
           coalesce(cu.name, 'Visitor') as customer,
           cu.phone,
           c.channel, c.status,
           a.persona_name as agent,
           left(lm.body, 140) as last_message,
           lm.sender_type as last_sender,
           coalesce(c.last_message_at, c.created_at) as sort_at,
           to_char(coalesce(c.last_message_at, c.created_at) at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'),
                   'DD Mon HH24:MI') as at,
           lm.sender_type = 'customer' as waiting,
           c.human_until is not null and c.human_until > now() as held,
           (select count(*) from escalations e
             where e.conversation_id = c.id and e.status = 'open') as open_escalations
      from conversations c
      join tenants t on t.id = c.tenant_id
      left join customers cu on cu.id = c.customer_id
      left join ai_employees a on a.id = c.ai_employee_id
      left join lateral (
        select m.body, m.sender_type from messages m
         where m.conversation_id = c.id order by m.created_at desc limit 1
      ) lm on true
     where t.slug = p_slug
       and (a.id is null or a.audience = 'public')
     order by coalesce(c.last_message_at, c.created_at) desc
     limit greatest(1, least(coalesce(p_limit, 60), 200))
  ) x;
$$;

create or replace function staff_replies(p_tenant_slug text, p_session text, p_after timestamptz)
returns json language sql stable security definer set search_path = public as $$
  with conv as (
    select c.id, c.human_until, c.last_message_at
      from conversations c
      join tenants t on t.id = c.tenant_id
      join customers cu on cu.id = c.customer_id
     where t.slug = p_tenant_slug and cu.external_id = p_session
     order by c.created_at desc limit 1
  )
  select json_build_object(
    'ok', true,
    'conversation', exists (select 1 from conv),
    'held', coalesce((select human_until > now() from conv), false),
    'last_at', (select last_message_at from conv),
    'messages', coalesce((
      select json_agg(json_build_object('id', m.id, 'body', m.body, 'at', m.created_at) order by m.created_at)
        from (select id, body, created_at from messages
               where conversation_id = (select id from conv) and sender_type = 'human'
                 and created_at > coalesce(p_after, now() - interval '1 day')
               order by created_at limit 20) m), '[]'::json));
$$;

-- The same signature and return type as before, so the dashboard's existing
-- Chats page keeps working. Added: channel, held, human_until, agent, and each
-- message's id, which the inbox uses to avoid drawing a message twice.
create or replace function conversation_thread(p_conversation_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ok', true,
    'customer', (select coalesce(cu.name, 'Visitor')
                   from conversations cv
                   left join customers cu on cu.id = cv.customer_id
                  where cv.id = p_conversation_id),
    'status', (select status from conversations where id = p_conversation_id),
    'cost', (select ai_cost_usd from conversations where id = p_conversation_id),
    'channel', (select channel from conversations where id = p_conversation_id),
    'held', (select coalesce(human_until > now(), false) from conversations where id = p_conversation_id),
    'human_until', (select to_char(human_until at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'), 'HH24:MI')
                      from conversations c join tenants t on t.id = c.tenant_id
                     where c.id = p_conversation_id and c.human_until > now()),
    'agent', (select a.persona_name from conversations c join ai_employees a on a.id = c.ai_employee_id
               where c.id = p_conversation_id),
    'messages', (
      select coalesce(json_agg(m order by m.created_at), '[]'::json)
      from (
        select id, sender_type, body, created_at,
               to_char(created_at at time zone
                 coalesce((select t.timezone from conversations c
                            join tenants t on t.id = c.tenant_id
                           where c.id = p_conversation_id), 'Asia/Kuala_Lumpur'),
                 'DD Mon HH24:MI') as at
        from messages
        where conversation_id = p_conversation_id
        order by created_at desc
        limit 200
      ) m
    )
  );
$$;
-- The previous version took the first 200 messages, so a long conversation
-- showed its beginning and never its end. It now takes the latest 200, still
-- drawn oldest first.

-- guarded_action as it stood after 0040, with owner_reply and hand_back added
-- to all three lists. Nothing else changed.
create or replace function guarded_action(p_slug text, p_role text, p_action text, p_payload json)
returns json language plpgsql security definer set search_path = public as $function$
declare v_need text; v_result json; v_table text; v_theirs boolean;
begin
  v_need := case p_action
    when 'price' then 'edit_prices' when 'save_item' then 'edit_prices'
    when 'remove_item' then 'edit_prices'
    when 'resolve_escalation' then 'handle_chats'
    when 'owner_reply' then 'handle_chats' when 'hand_back' then 'handle_chats'
    when 'booking_status' then 'manage_bookings'
    when 'save_post' then 'marketing' when 'set_post_status' then 'marketing'
    when 'set_automation' then 'marketing' when 'save_broadcast' then 'marketing'
    when 'invoice' then 'finance' when 'invoice_status' then 'finance'
    when 'add_staff' then 'manage_team' when 'set_staff' then 'manage_team'
    else 'settings' end;

  if not guard(p_role, v_need) then
    return json_build_object('ok',false,'reason','not_allowed',
                             'needs',v_need,'your_role',p_role);
  end if;

  -- These functions take an id and no business, so nothing further down
  -- would notice the row is somebody else's. A new action that passes only an
  -- id belongs in this list.
  v_table := case p_action
    when 'price'              then 'items'
    when 'resolve_escalation' then 'escalations'
    when 'booking_status'     then 'bookings'
    when 'invoice'            then 'bookings'
    when 'set_post_status'    then 'posts'
    when 'invoice_status'     then 'invoices'
    when 'set_staff'          then 'staff'
    when 'owner_reply'        then 'conversations'
    when 'hand_back'          then 'conversations' end;
  if v_table is not null then
    execute format('select exists (select 1 from %I x join tenants t on t.id = x.tenant_id
                                    where t.slug = $1 and x.id = $2)', v_table)
      into v_theirs using p_slug, (p_payload->>'id')::uuid;
    if not v_theirs then
      return json_build_object('ok', false, 'reason', 'not_found');
    end if;
  end if;

  v_result := case p_action
    when 'price' then update_item_price((p_payload->>'id')::uuid,(p_payload->>'price')::numeric)
    when 'save_item' then save_item(p_slug, p_role, p_payload)
    when 'remove_item' then remove_item(p_slug, p_role, (p_payload->>'id')::uuid)
    when 'resolve_escalation' then resolve_escalation((p_payload->>'id')::uuid)
    when 'owner_reply' then owner_reply(p_slug, p_role, p_payload)
    when 'hand_back' then hand_back(p_slug, p_role, p_payload)
    when 'booking_status' then set_booking_status((p_payload->>'id')::uuid, p_payload->>'status')
    when 'save_post' then save_post(p_slug, p_payload)
    when 'set_post_status' then set_post_status((p_payload->>'id')::uuid, p_payload->>'status')
    when 'set_automation' then set_automation(p_slug, p_role, p_payload)
    when 'save_broadcast' then save_broadcast(p_slug, p_role, p_payload)
    when 'invoice' then invoice_for_booking((p_payload->>'id')::uuid)
    when 'invoice_status' then set_invoice_status((p_payload->>'id')::uuid, p_payload->>'status', null)
    when 'add_staff' then add_staff(p_slug, p_payload)
    when 'set_staff' then set_staff((p_payload->>'id')::uuid,
                                    coalesce(p_payload->>'role',''), coalesce(p_payload->>'status',''))
    when 'add_agent' then add_agent(p_slug, p_payload)
    when 'branding' then update_branding(p_slug, p_role, p_payload)
    when 'hours' then update_hours(p_slug, p_role, (p_payload->>'hours')::jsonb)
    when 'save_knowledge' then save_knowledge(p_slug, p_role, p_payload)
    when 'remove_knowledge' then remove_knowledge(p_slug, p_role, (p_payload->>'id')::uuid)
    when 'save_document' then save_document(p_slug, p_role, p_payload)
    when 'remove_document' then remove_document(p_slug, p_role, (p_payload->>'id')::uuid)
    when 'claim_domain' then claim_domain(p_slug, p_role, p_payload->>'hostname')
    when 'remove_domain' then remove_domain(p_slug, p_role, (p_payload->>'id')::uuid)
    when 'save_resource' then save_resource(p_slug, p_role, p_payload)
    when 'remove_resource' then remove_resource(p_slug, p_role, (p_payload->>'id')::uuid)
    when 'save_credential' then save_credential(p_slug, p_role, p_payload)
    when 'remove_credential' then remove_credential(p_slug, p_role, p_payload->>'provider')
    else json_build_object('ok',false,'reason','unknown_action')
  end;

  perform audit(p_slug, coalesce(p_payload->>'actor', p_role), p_role, p_action,
                nullif(p_payload->>'id',''), (p_payload::jsonb - 'secret' - 'chunks'));

  return v_result;
end; $function$;

-- Server-side only. The routes call these with the service role; a browser
-- holding the anon key must not be able to read a customer's thread or post
-- into it by guessing a session id.
revoke all on function owner_reply(text, text, json) from public, anon, authenticated;
revoke all on function hand_back(text, text, json) from public, anon, authenticated;
revoke all on function inbox(text, int) from public, anon, authenticated;
revoke all on function staff_replies(text, text, timestamptz) from public, anon, authenticated;
grant execute on function owner_reply(text, text, json) to service_role;
grant execute on function hand_back(text, text, json) to service_role;
grant execute on function inbox(text, int) to service_role;
grant execute on function staff_replies(text, text, timestamptz) to service_role;

-- CHECK: a reply on the newest Damai conversation holds it, shows in the inbox
-- and in staff_replies, and hand_back releases it. Everything is undone.
do $$
declare v_conv uuid; v_session text; r json; n int;
begin
  select c.id, cu.external_id into v_conv, v_session
    from conversations c join tenants t on t.id = c.tenant_id
    join customers cu on cu.id = c.customer_id
   where t.slug = 'damai-clinic' order by c.created_at desc limit 1;
  if v_conv is null then return; end if;   -- a fresh database has no Damai yet

  r := guarded_action('damai-clinic', 'viewer', 'owner_reply', json_build_object('id', v_conv, 'body', 'x'));
  if (r->>'ok')::boolean then raise exception '0064: a viewer was allowed to reply'; end if;

  r := guarded_action('damai-clinic', 'staff', 'owner_reply',
                      json_build_object('id', v_conv, 'body', '0064 probe', 'actor', '0064'));
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0064: owner_reply failed: %', r; end if;

  if not (select human_until > now() from conversations where id = v_conv) then
    raise exception '0064: the reply did not hold the conversation';
  end if;
  r := staff_replies('damai-clinic', v_session, now() - interval '1 minute');
  if json_array_length(r->'messages') < 1 or not (r->>'held')::boolean then
    raise exception '0064: staff_replies did not return the reply: %', r;
  end if;
  r := inbox('damai-clinic', 5);
  if not exists (select 1 from json_array_elements(r->'conversations') x
                  where x->>'id' = v_conv::text and (x->>'held')::boolean and x->>'last_sender' = 'human') then
    raise exception '0064: inbox does not show the held conversation';
  end if;
  r := conversation_thread(v_conv);
  if not (r->>'held')::boolean or r->>'channel' is null then
    raise exception '0064: conversation_thread lacks the new fields: %', r;
  end if;

  r := guarded_action('damai-clinic', 'staff', 'hand_back', json_build_object('id', v_conv, 'actor', '0064'));
  if not coalesce((r->>'ok')::boolean, false)
     or (select human_until from conversations where id = v_conv) is not null then
    raise exception '0064: hand_back did not release the conversation: %', r;
  end if;

  r := guarded_action('salonska', 'owner', 'owner_reply', json_build_object('id', v_conv, 'body', 'x'));
  if r->>'reason' is distinct from 'not_found' then
    raise exception '0064: another business could reply into this conversation: %', r;
  end if;

  raise exception using errcode = 'P0064', message = 'probe done';
exception when sqlstate 'P0064' then null;
end $$;
