-- 0074 — questions and feedback on the project page, and a guide per reader.
--
-- project_sections.audience 'guide'
--     a page written for one kind of reader, such as somebody new. It is sent
--     only to the people whose `guide` names it, and to the owner.
-- project_messages
--     what a reader asked, and the answer. A reader sees their own only.
-- project_devices
--     where the owner wants to be told. Apart from push_subscriptions (0068)
--     because that table belongs to a business and is checked against its
--     staff, and the owner of the platform is not staff anywhere.
--
-- Safe to run twice. Run it before deploying the code that uses it.

alter table public.project_sections drop constraint if exists project_sections_audience_check;
alter table public.project_sections add constraint project_sections_audience_check
  check (audience in ('everyone', 'team', 'guide'));

alter table public.project_people add column if not exists guide text
  references public.project_sections(slug) on update cascade on delete set null;

create table if not exists public.project_messages (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references public.project_people(id) on delete cascade,
  kind        text not null check (kind in ('question', 'feedback')),
  -- Which part of the page they were reading, if they started from one.
  section     text,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  answer      text check (char_length(answer) <= 4000),
  answered_at timestamptz,
  -- Dealt with, with or without an answer. Null means it still needs the owner.
  closed_at   timestamptz
);
create index if not exists project_messages_person_idx on public.project_messages (person_id, created_at desc);

create table if not exists public.project_devices (
  endpoint     text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh       text not null check (char_length(p256dh) between 40 and 200),
  auth         text not null check (char_length(auth) between 10 and 100),
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz
);

-- Row security with no policies: only the server, through the service role.
alter table public.project_messages enable row level security;
alter table public.project_devices  enable row level security;
revoke all on public.project_messages from anon, authenticated;
revoke all on public.project_devices  from anon, authenticated;
grant select, insert, update, delete on public.project_messages to service_role;
grant select, insert, update, delete on public.project_devices  to service_role;
