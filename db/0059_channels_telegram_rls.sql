-- 0059 — Telegram channel, and row level security on five exposed tables.
--
-- 1. Row level security was never enabled on channel_connections (0049),
--    leads (0056), leave_balances, leave_requests or payslips (0057). Without
--    it, anyone holding the public anon key — which ships in every page — can
--    read and write those tables directly through the REST API. For
--    channel_connections that means every business's WhatsApp and Telegram
--    send token; for payslips, every employee's pay.
--
--    Nothing in the app reads these tables with the anon key. The routes use
--    the service role, and the HR and lead functions are security definer, so
--    both bypass RLS. Enabling it with no policies is therefore deny-all for
--    the public roles and changes nothing for the app. Checked against the
--    live database on 27 Dec 2026: all five had rowsecurity = false and no
--    policies. Applied live on 27 Dec 2026; smoke_test() 9/9 afterwards.
--
-- 2. Telegram needs no new table. A connection is a channel_connections row
--    with provider 'telegram': external_id is the bot's numeric id (what an
--    inbound update is matched on), send_token is the bot token, phone_display
--    is the bot's @username. channel_target() already resolves any provider.
--    This only records the allowed providers so a typo cannot create a row
--    that no webhook will ever find.

alter table public.channel_connections enable row level security;
alter table public.leads               enable row level security;
alter table public.leave_balances      enable row level security;
alter table public.leave_requests      enable row level security;
alter table public.payslips            enable row level security;

-- Belt and braces: even with RLS on, revoke the table grants from the public
-- roles, so a policy added carelessly later cannot reopen them by itself.
revoke all on public.channel_connections from anon, authenticated;
revoke all on public.leads               from anon, authenticated;
revoke all on public.leave_balances      from anon, authenticated;
revoke all on public.leave_requests      from anon, authenticated;
revoke all on public.payslips            from anon, authenticated;

-- channel_target() is security definer and returns the send token, and it was
-- executable by anon: anyone with the public key could call it with a bot id
-- or phone_number_id and read that connection's token, RLS or not. Only the
-- webhooks call it, through the service role. Found while verifying this
-- migration on 27 Dec 2026, applied live the same day.
revoke execute on function public.channel_target(text, text) from public, anon, authenticated;
grant execute on function public.channel_target(text, text) to service_role;

alter table public.channel_connections
  drop constraint if exists channel_connections_provider_chk;
alter table public.channel_connections
  add constraint channel_connections_provider_chk
  check (provider in ('whatsapp', 'telegram'));

-- Check afterwards: all five should read true.
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public'
--    and tablename in ('channel_connections','leads','leave_balances','leave_requests','payslips');
