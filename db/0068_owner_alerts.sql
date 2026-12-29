-- 0068 · Alerts to the owner's phone or computer when a customer is waiting.
--
-- Until now the only alert was an email when a customer asked for a person,
-- and every one of those has failed: email_log holds 24 escalation emails, all
-- refused because the sending domain is not verified. An owner learned that
-- someone was waiting only by opening the dashboard.
--
-- These alerts are Web Push: the browser's own notifications, sent through the
-- push service of whichever browser subscribed (Google's for Chrome, Apple's
-- for Safari). No account, no DNS, no new variable: the signing keys are
-- derived from the service role key (lib/push.ts). On Android and on a
-- computer any browser can subscribe; on an iPhone only once the dashboard has
-- been added to the Home Screen, which is Apple's rule.
--
-- push_subscriptions   one row per device that said yes. The login that
--                      turned it on is kept, and checked with session_role()
--                      every time an alert goes out, so someone removed from
--                      the team stops getting alerts without anyone having to
--                      remember their phone.
-- conversations.alerted_at
--                      when the last alert for a conversation went out. At
--                      most one every two minutes per conversation, so a
--                      customer sending five short messages is one buzz.
--
-- Only the service role can reach any of it; app/api/push checks the session.
-- Safe to run twice. Run it before deploying the code that uses it.

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  -- Which sign-in turned alerts on, as lib/auth.ts names them (t., s.<id>, u.<id>).
  login         text not null,
  -- The push service's address for this browser. Unique: a browser that signs
  -- in to another business moves its alerts there rather than getting both.
  endpoint      text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh        text not null check (char_length(p256dh) between 40 and 200),
  auth          text not null check (char_length(auth) between 10 and 100),
  -- "Chrome on Android" and the like, so the owner can tell their devices apart.
  device        text,
  created_at    timestamptz not null default now(),
  last_sent_at  timestamptz,
  failures      int not null default 0
);
create index if not exists push_subscriptions_tenant_idx on public.push_subscriptions (tenant_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

alter table public.conversations add column if not exists alerted_at timestamptz;

-- Saves this device for this login, if the login may handle chats. A viewer
-- cannot answer anyone, so an alert would only tell them about work they
-- cannot do.
create or replace function push_subscribe(p_slug text, p_login text, p_sub json, p_device text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_role text;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  v_role := session_role(p_slug, p_login);
  if v_role is null or not role_can(v_role, 'handle_chats') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  if coalesce(p_sub->>'endpoint', '') not like 'https://%'
     or nullif(p_sub->'keys'->>'p256dh', '') is null or nullif(p_sub->'keys'->>'auth', '') is null then
    return json_build_object('ok', false, 'reason', 'bad_subscription');
  end if;

  insert into push_subscriptions (tenant_id, login, endpoint, p256dh, auth, device)
  values (v_tenant, p_login, p_sub->>'endpoint', p_sub->'keys'->>'p256dh', p_sub->'keys'->>'auth',
          left(p_device, 80))
  on conflict (endpoint) do update
     set tenant_id = excluded.tenant_id, login = excluded.login,
         p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device,
         failures = 0;
  return json_build_object('ok', true,
    'devices', (select count(*) from push_subscriptions where tenant_id = v_tenant));
end $$;

create or replace function push_unsubscribe(p_slug text, p_endpoint text)
returns json language sql security definer set search_path = public as $$
  with gone as (
    delete from push_subscriptions ps using tenants t
     where t.id = ps.tenant_id and t.slug = p_slug and ps.endpoint = p_endpoint
    returning 1)
  select json_build_object('ok', true, 'removed', (select count(*) from gone));
$$;

-- Who to alert about one conversation, and whether to alert at all. Claims the
-- conversation's alert slot in the same statement that checks it, so two
-- messages arriving together cannot both win and buzz twice. p_conversation
-- null means a test alert from the dashboard: no throttle, and only p_login's
-- own devices.
create or replace function alert_targets(p_tenant uuid, p_conversation uuid, p_login text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_slug text;
begin
  select slug into v_slug from tenants where id = p_tenant;
  if v_slug is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;

  if p_conversation is not null then
    update conversations set alerted_at = now()
     where id = p_conversation and tenant_id = p_tenant
       and (alerted_at is null or alerted_at < now() - interval '2 minutes');
    if not found then return json_build_object('ok', true, 'slug', v_slug, 'targets', '[]'::json, 'throttled', true); end if;
  end if;

  return json_build_object('ok', true, 'slug', v_slug, 'throttled', false, 'targets', coalesce((
    select json_agg(json_build_object('endpoint', ps.endpoint, 'keys',
                    json_build_object('p256dh', ps.p256dh, 'auth', ps.auth)))
      from push_subscriptions ps
     where ps.tenant_id = p_tenant
       and (p_login is null or ps.login = p_login)
       and role_can(coalesce(session_role(v_slug, ps.login), 'none'), 'handle_chats')), '[]'::json));
end $$;

-- What the push service said. 404 and 410 mean the browser has unsubscribed or
-- the subscription expired: the row goes at once. Anything else counts as a
-- failure, and five in a row remove it, so a dead device does not cost a
-- request on every alert for ever.
create or replace function push_result(p_endpoint text, p_ok boolean, p_gone boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_gone then
    delete from push_subscriptions where endpoint = p_endpoint;
  elsif p_ok then
    update push_subscriptions set last_sent_at = now(), failures = 0 where endpoint = p_endpoint;
  else
    update push_subscriptions set failures = failures + 1 where endpoint = p_endpoint;
    delete from push_subscriptions where endpoint = p_endpoint and failures >= 5;
  end if;
end $$;

-- How many devices this login has on, and how many the business has, for the
-- switch on the dashboard.
create or replace function push_devices(p_slug text, p_login text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('ok', true,
    'mine', (select count(*) from push_subscriptions ps join tenants t on t.id = ps.tenant_id
              where t.slug = p_slug and ps.login = p_login),
    'business', (select count(*) from push_subscriptions ps join tenants t on t.id = ps.tenant_id
                  where t.slug = p_slug));
$$;

revoke all on function push_subscribe(text, text, json, text) from public, anon, authenticated;
revoke all on function push_unsubscribe(text, text) from public, anon, authenticated;
revoke all on function alert_targets(uuid, uuid, text) from public, anon, authenticated;
revoke all on function push_result(text, boolean, boolean) from public, anon, authenticated;
revoke all on function push_devices(text, text) from public, anon, authenticated;
grant execute on function push_subscribe(text, text, json, text) to service_role;
grant execute on function push_unsubscribe(text, text) to service_role;
grant execute on function alert_targets(uuid, uuid, text) to service_role;
grant execute on function push_result(text, boolean, boolean) to service_role;
grant execute on function push_devices(text, text) to service_role;

-- CHECK: an owner's device is saved and targeted, a viewer's is refused, the
-- second alert inside two minutes is throttled, a gone device is removed, and
-- another business's alerts never include it. Everything is undone.
do $$
declare v_tenant uuid; v_conv uuid; r json;
  v_sub json := json_build_object('endpoint', 'https://push.example/0068-probe',
                  'keys', json_build_object('p256dh', repeat('B', 87), 'auth', repeat('A', 22)));
begin
  select id into v_tenant from tenants where slug = 'damai-clinic';
  if v_tenant is null then return; end if;   -- a fresh database has no Damai yet
  select id into v_conv from conversations where tenant_id = v_tenant order by created_at desc limit 1;

  r := push_subscribe('damai-clinic', 't.probe', v_sub, '0068 probe');
  if not coalesce((r->>'ok')::boolean, false) then raise exception '0068: owner could not subscribe: %', r; end if;

  r := push_subscribe('damai-clinic', 's.00000000-0000-0000-0000-000000000000', v_sub, 'x');
  if r->>'reason' is distinct from 'not_allowed' then raise exception '0068: unknown login subscribed: %', r; end if;

  update conversations set alerted_at = null where id = v_conv;
  r := alert_targets(v_tenant, v_conv);
  if not exists (select 1 from json_array_elements(r->'targets') x where x->>'endpoint' = 'https://push.example/0068-probe') then
    raise exception '0068: the owner device was not targeted: %', r;
  end if;
  r := alert_targets(v_tenant, v_conv);
  if not (r->>'throttled')::boolean then raise exception '0068: a second alert was not throttled'; end if;

  r := alert_targets((select id from tenants where slug <> 'damai-clinic' limit 1), null);
  if exists (select 1 from json_array_elements(r->'targets') x where x->>'endpoint' = 'https://push.example/0068-probe') then
    raise exception '0068: another business would alert this device';
  end if;

  perform push_result('https://push.example/0068-probe', false, true);
  if exists (select 1 from push_subscriptions where endpoint = 'https://push.example/0068-probe') then
    raise exception '0068: a gone device was kept';
  end if;

  raise exception using errcode = 'P0068', message = 'probe done';
exception when sqlstate 'P0068' then null;
end $$;
