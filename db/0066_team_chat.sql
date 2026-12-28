-- 0066 — Team chat: the people of a business and its AI employees in one room.
--
-- Until now the only conversations were between a customer and an agent. An
-- owner could ask a staff-only agent something in the dashboard, but that chat
-- lived in the browser and nobody else saw it, and two people of the same
-- business had no way to write to each other at all.
--
-- One room per business, so there is no room table: tenant_id is the room.
-- These are not rows in messages, because messages needs a conversation and a
-- conversation needs a customer; a made-up customer would appear in the inbox,
-- in the counts, and in the owner's figures.
--
-- Who may read and write is decided in app/api/team-chat, which checks the
-- session on every request. Only the service role can reach this table.
--
-- Safe to run twice. Run it before deploying the code that uses it.

create table if not exists public.team_messages (
  -- Made by the sender's browser, so a retry after a dropped connection is the
  -- same row and not a second message.
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  author_kind     text not null check (author_kind in ('person', 'agent')),
  -- Which sign-in wrote it, as lib/auth.ts names them. Lets a person's own
  -- messages sit on their side of the screen. Never sent to the browser.
  author_key      text,
  ai_employee_id  uuid references public.ai_employees(id) on delete set null,
  -- Kept as written: the message should still say who sent it after that
  -- person has left or the agent has been renamed.
  author_name     text not null,
  body            text not null check (char_length(body) between 1 and 4000),
  created_at      timestamptz not null default clock_timestamp()
);

create index if not exists team_messages_room_idx
  on public.team_messages (tenant_id, created_at desc);

alter table public.team_messages enable row level security;
revoke all on public.team_messages from anon, authenticated;
grant select, insert, delete on public.team_messages to service_role;

-- What a reply in this room costs belongs in the owner's total, and these
-- replies have no customer conversation. The same statement is in 0065, for the
-- dashboard assistant; whichever file runs first, the other changes nothing.
alter table public.ai_decision_log
  alter column conversation_id drop not null;

-- CHECK
--   select relrowsecurity from pg_class where oid = 'public.team_messages'::regclass;  -- true
--   select has_table_privilege('anon', 'public.team_messages', 'select');              -- false
