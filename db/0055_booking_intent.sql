-- 0055 — agents recognise a booking request even when it is not phrased the
-- way the template expects.
--
-- Reported live: a customer said "book a meeting" to the clinic receptionist
-- and got "yes, how can I help you?" instead of the booking flow. The templates
-- describe HOW to take a booking but never tell the agent which everyday words
-- mean "I want to book" — so an off-template phrasing slipped past.
--
-- This prepends a short "RECOGNISING A BOOKING REQUEST" clause to the booking
-- section of each customer-facing sector. Append-only and guarded on its own
-- marker, so re-running it is a no-op. The clinic medical-safety blocks are not
-- touched — the clause is inserted only at the booking anchor.

-- clinic, salon, fitness, general — all anchor on "TAKING A BOOKING".
update sector_templates
set prompt_template = replace(
  prompt_template,
  'TAKING A BOOKING',
  $ins$RECOGNISING A BOOKING REQUEST
People ask to book in many ways — "book a meeting", "make an appointment", "get
a slot", "a session", "come in", "see someone", "reserve a time". Treat any of
these as a request to book. When someone asks to book but it is not yet clear
what for, do not reply with a bare "how can I help?" — answer in one line, e.g.
"Of course — did you mean an appointment? What would you like to come in for?",
and then collect the details below.

TAKING A BOOKING$ins$)
where sector_id in ('clinic','salon','fitness','general')
  and position('RECOGNISING A BOOKING REQUEST' in prompt_template) = 0;

-- restaurant anchors on "TAKING A RESERVATION" with reservation wording.
update sector_templates
set prompt_template = replace(
  prompt_template,
  'TAKING A RESERVATION',
  $ins$RECOGNISING A RESERVATION REQUEST
People ask in many ways — "book a table", "a reservation", "a spot for dinner",
"somewhere for four". Treat any of these as a reservation request. If the
details are unclear, ask for the party size and the time rather than replying
with a bare "how can I help?".

TAKING A RESERVATION$ins$)
where sector_id = 'restaurant'
  and position('RECOGNISING A RESERVATION REQUEST' in prompt_template) = 0;

-- Re-seed and recompile existing customer-facing agents so the clause reaches
-- their compiled prompts.
do $$
declare a record;
begin
  for a in
    select id from ai_employees
    where status = 'active'
      and sector_id in ('clinic','salon','restaurant','fitness','general')
  loop
    perform reseed_agent_template(a.id);
  end loop;
end $$;
