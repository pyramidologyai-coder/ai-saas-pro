-- 0078 — updates by email for the people who read the project page.
--
-- project_people.email
--     where to send that person the news. They write it on the page themselves,
--     or the owner writes it for them, and either can take it away.
-- project_people.mailed_at
--     when the news last went to them, so the owner can see who has had it.
-- project_messages.body
--     up to 6000 characters. The answers from the design page arrive as one
--     message, and a full set of notes is longer than a typed question.
--
-- Safe to run twice. Run it before deploying the code that uses it.

alter table public.project_people
  add column if not exists email text,
  add column if not exists mailed_at timestamptz;

alter table public.project_people drop constraint if exists project_people_email_check;
alter table public.project_people add constraint project_people_email_check
  check (char_length(email) <= 254 and email ~ '^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$');

alter table public.project_messages drop constraint if exists project_messages_body_check;
alter table public.project_messages add constraint project_messages_body_check
  check (char_length(body) between 1 and 6000);
