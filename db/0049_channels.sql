-- 0049 — Channel connections, starting with WhatsApp.
--
-- Until now the only way in was the website chat, and the conversation channel
-- was hard-coded "webchat". A real business wants its customers reached where
-- they already are, and in KL that is WhatsApp. This is the mapping that lets
-- an inbound WhatsApp message find the right business and agent.
--
-- Meta's webhook tells us which number received the message by its
-- phone_number_id, not by the phone number itself, so that id is what we match
-- on (external_id). The send token is stored per connection because each
-- business authorises its own WhatsApp number; a single platform-wide token
-- would mean every reply came from one number.
--
-- No secret lives in the prompt or reaches the model — the token is used only
-- server-side, by the webhook, to send the reply back.

create table if not exists channel_connections (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references tenants(id) on delete cascade,
  provider    text not null default 'whatsapp',
  external_id text not null,          -- WhatsApp phone_number_id (how Meta tells us which number)
  phone_display text,                 -- the human-readable number, for the dashboard
  send_token  text,                   -- the WhatsApp Business access token used to send replies
  agent_slug  text,                   -- which agent answers; null means the primary public one
  status      text not null default 'active',
  created_at  timestamptz not null default now(),
  unique (provider, external_id)
);

-- Resolve an inbound message's provider + external id to the business it
-- belongs to and the agent that should answer. Security definer so the webhook
-- (which has no session) can read it; it returns only what the webhook needs,
-- never another tenant's data.
create or replace function public.channel_target(p_provider text, p_external_id text)
 returns json
 language sql
 security definer
 set search_path to 'public'
as $function$
  select json_build_object(
    'tenant_id', t.id,
    'slug', t.slug,
    'send_token', cc.send_token,
    'agent_slug', coalesce(
      cc.agent_slug,
      (select ae.slug from ai_employees ae
        where ae.tenant_id = t.id and ae.is_primary = true and ae.audience = 'public'
        limit 1)
    )
  )
  from channel_connections cc
  join tenants t on t.id = cc.tenant_id
  where cc.provider = p_provider and cc.external_id = p_external_id and cc.status = 'active'
  limit 1;
$function$;
