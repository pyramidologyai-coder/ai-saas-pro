-- 0061 — WhatsApp: each business connects its own Meta app.
--
-- 0049 assumed one platform Meta app, with its secret in WHATSAPP_APP_SECRET.
-- That needs Meta's Tech Provider review before any outside business can be
-- onboarded through it, and nobody here can set the variable in Vercel today.
-- A business can instead create its own Meta app in minutes and authorise its
-- own number; this stores that app's secret on the connection.
--
-- The secret is what verifies Meta's X-Hub-Signature-256, so the webhook must
-- know which connection a post is for before it reads the body. Each number
-- therefore gets its own callback URL (?n=<phone_number_id>), and
-- channel_target() returns the secret alongside the send token. The webhook
-- then ignores any message in the payload for a different number, so one
-- business's app cannot speak for another's.
--
-- Like send_token, app_secret is server-only: the table has RLS on with no
-- policies and no grants to anon or authenticated (0059), and channel_target()
-- is executable by the service role only.
--
-- Applied live on 27 Dec 2026. Checked in a rolled-back transaction: a test
-- connection's app_secret comes back from channel_target(), anon still cannot
-- execute it, smoke_test() 9/9.

alter table public.channel_connections add column if not exists app_secret text;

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
    'app_secret', cc.app_secret,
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

-- create or replace keeps existing grants, but say it again: this returns
-- secrets, and 0059 found it open to anon once already.
revoke execute on function public.channel_target(text, text) from public, anon, authenticated;
grant execute on function public.channel_target(text, text) to service_role;
