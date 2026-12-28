-- 0066 — the project status page at /project, and who may open it.
--
-- The words on the page live here and not in the code. The repository can be
-- read by anyone, and the page names prices, costs and unfinished security
-- work. For the same reason this file creates the tables and seeds nothing.
--
-- Separate from `staff` on purpose. Staff belong to one business and their code
-- opens that business's dashboard. Somebody helping build Automology should be
-- able to read this page and reach no customer's data at all.
--
-- Safe to run twice.

create table if not exists public.project_sections (
  slug       text primary key,
  title      text not null,
  position   int  not null default 0,
  body       text not null default '',
  -- 'team' sections are left out of what a guest is sent, not hidden on screen.
  audience   text not null default 'everyone' check (audience in ('everyone', 'team')),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_people (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  level        text not null default 'guest' check (level in ('team', 'guest')),
  -- SHA-256 of an 80-bit random key. The key itself is shown once and not kept,
  -- so a copy of this table opens nothing.
  key_hash     text not null unique,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  removed_at   timestamptz
);

-- Row security with no policies: only the server, through the service role.
alter table public.project_sections enable row level security;
alter table public.project_people   enable row level security;
revoke all on public.project_sections from anon, authenticated;
revoke all on public.project_people   from anon, authenticated;
grant select, insert, update, delete on public.project_sections to service_role;
grant select, insert, update, delete on public.project_people   to service_role;
