-- 0072 — The platform mailbox: Automology's own email, sent through Gmail.
--
-- Until now every email went through Resend, from a domain whose records were
-- never created, so every send on record failed: 37 of 37 in email_log,
-- none sent, checked 29 Dec 2026. automology.ai already has Google Workspace
-- mail with SPF and DKIM in place, so sending as a real mailbox there through
-- the Gmail API lands in inboxes with no DNS work at all.
--
-- One row, because this is the platform's sender, not a tenant's. It holds the
-- Google OAuth client (entered on /master, since nobody can set variables in
-- Vercel today), the refresh token Google returns when the master connects the
-- mailbox, and the address that token sends as. The scope asked for is
-- gmail.send only: the token can send, but cannot read or delete mail.
--
-- Server-only, like channel_connections after 0059: RLS on with no policies,
-- and no grants to the public roles. Only the service role reads it.

create table if not exists public.platform_mail (
  id             boolean primary key default true check (id),  -- a single row
  client_id      text,
  client_secret  text,
  refresh_token  text,
  sender_email   text,
  sender_name    text not null default 'Automology',
  connected_at   timestamptz,
  updated_at     timestamptz not null default now()
);

alter table public.platform_mail enable row level security;
revoke all on public.platform_mail from anon, authenticated;
