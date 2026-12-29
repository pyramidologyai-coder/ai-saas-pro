-- ============================================================================
-- 0068_outreach.sql — messages the business sends without being asked.
-- Run AFTER 0067. Safe to re-run.
--
-- By 27 Dec 2026 the outbox had never sent a single message. The worker was not
-- being called (see CRON.md for why, and for how to start it). Reading the queue
-- before switching it on turned up faults that calling it would have exposed:
--
--   1. win_back could be switched on, and nothing ever queued it.
--   2. There was no morning briefing.
--   3. Switching a rule on wrote to every past no-show and every past visit.
--   4. Rows queued months ago would all have gone out on the first run.
--   5. A reminder was queued up to a week ahead and never looked at again, so a
--      cancelled booking was still reminded, and a moved one was reminded at the
--      old time and could never get a second reminder.
--   6. claim_outbox returned everything claimed in the last minute, including
--      another worker's rows, so two overlapping runs both sent them.
--   7. "Once per booking per rule" ignored who the message was for. With an
--      owner and a manager, only one of them heard about a booking.
--   8. A broadcast stayed on 'sending' for ever and no counter ever moved.
--   9. Marketing had no way to say stop.
--  10. The reminder said "tomorrow" whatever the timing was set to, and did not
--      say what for or when.
--
-- THE IDEA THAT FIXES MOST OF IT: a rule's message is queued when it is due, not
-- days ahead, and is checked against the booking and the customer again at the
-- moment it is claimed. Each one carries a dedupe_key naming the occasion it is
-- for, and one occasion gets one row, ever.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · Columns, constraint, indexes
-- ─────────────────────────────────────────────────────────────────────────────
alter table outbox
  add column if not exists dedupe_key text;

alter table customers
  add column if not exists unsubscribe_token text;

create unique index if not exists customers_unsubscribe_token_idx
  on customers(unsubscribe_token) where unsubscribe_token is not null;

alter table automations drop constraint if exists automation_kind_chk;
alter table automations add constraint automation_kind_chk check (kind in
  ('booking_reminder','no_show_followup','win_back','review_request','birthday',
   'broadcast','daily_briefing'));

-- Rows queued by the old function get the key the new one would have given them,
-- so neither rule can write to the same customer twice about the same visit.
update outbox
   set dedupe_key = source || ':' || booking_id
 where dedupe_key is null and booking_id is not null
   and source in ('no_show_followup', 'review_request');

create unique index if not exists outbox_dedupe_idx
  on outbox(dedupe_key) where dedupe_key is not null;

create index if not exists outbox_source_idx on outbox(source);

-- email_opted_out asks this once per message.
create index if not exists customers_opted_out_idx
  on customers(tenant_id, lower(trim(email))) where opted_out;

-- One alert per booking per rule PER PERSON. The name is kept on purpose: 0022
-- creates this index only if it is missing, so re-running 0022 cannot bring the
-- old definition back. This also fixes cancel_alert and reschedule_alert (0030),
-- which lost their second recipient the same way.
do $$
begin
  if not exists (select 1 from pg_indexes
                  where schemaname = 'public' and indexname = 'outbox_once_idx'
                    and indexdef like '%to_address%') then
    drop index if exists outbox_once_idx;
    create unique index outbox_once_idx
      on outbox(booking_id, source, lower(to_address))
      where booking_id is not null and dedupe_key is null;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · Small rules, each in one place
-- ─────────────────────────────────────────────────────────────────────────────

-- A rule's timing, never more than a year. Without a ceiling one business typing
-- a silly number took the date off the end of the calendar, and the error threw
-- away everybody else's reminders with it. bigint because abs() of the smallest
-- int is itself out of range.
create or replace function rule_hours(p_hours int, p_default int)
returns int language sql immutable set search_path = public as $$
  select least(abs(coalesce(p_hours, p_default)::bigint), 8760)::int;
$$;

-- Who to write to about a booking: the address given for it. One browser can
-- book for a mother and then a son, and customers.email is only the last one
-- typed, so her reminder went to him. The name has no copy of its own, so when
-- the addresses differ the greeting goes without one.
create or replace function booked_by(p_booking_email text, p_email text, p_name text)
returns table (email text, name text) language sql immutable set search_path = public as $$
  select coalesce(nullif(trim(p_booking_email), ''), trim(p_email)),
         case when nullif(trim(p_booking_email), '') is null
                or lower(trim(p_booking_email)) = lower(trim(p_email))
              then nullif(trim(p_name), '') end;
$$;

-- The appointment time is part of the key, so moving a booking makes the old
-- reminder wrong and leaves room for a new one.
create or replace function reminder_key(p_booking_id uuid, p_at timestamptz)
returns text language sql stable set search_path = public as $$
  select 'booking_reminder:' || p_booking_id || ':' || extract(epoch from p_at)::bigint;
$$;

-- Signup gives a business with no email an address ending in .local.
create or replace function usable_email(p_email text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(trim(p_email) like '%_@_%' and lower(trim(p_email)) not like '%.local', false);
$$;

-- Messages that must carry an unsubscribe link. The missed-appointment message
-- is included because it asks for new business.
create or replace function outbox_is_marketing(p_source text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_source in ('win_back', 'review_request', 'no_show_followup')
                  or p_source like 'broadcast:%', false);
$$;

-- How late a message can be and still be worth sending. A code is dead after
-- fifteen minutes. News of a booking gets a day and a half, so that a worker
-- running only once a day still delivers it.
create or replace function outbox_max_age(p_source text)
returns interval language sql immutable set search_path = public as $$
  select case
    when p_source like 'portal_code%'      then interval '15 minutes'
    when p_source like 'waitlist%'         then interval '6 hours'
    when p_source = 'daily_briefing'       then interval '6 hours'
    when p_source in ('booking_alert', 'cancel_alert')
      or p_source like 'reschedule_alert%' then interval '36 hours'
    when p_source like 'broadcast:%'       then interval '2 days'
    else interval '3 days' end;
$$;

-- By address, not by customer row. A new browser session makes a new customer
-- row (0001), so someone who unsubscribed would otherwise be written to again
-- the next time they chatted from another phone.
create or replace function email_opted_out(p_tenant uuid, p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from customers c
                  where c.tenant_id = p_tenant and c.opted_out
                    and lower(trim(c.email)) = lower(trim(p_email)));
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · Default rules and their wording
-- ─────────────────────────────────────────────────────────────────────────────

-- For daily_briefing, offset_hours is the local hour it is sent (8 = 08:00) and
-- body is its opening line.
create or replace function ensure_automations(p_tenant uuid)
returns void language sql security definer set search_path = public as $$
  insert into automations (tenant_id, kind, offset_hours, body) values
    (p_tenant, 'booking_reminder', -24,
     'This is a reminder of your appointment. We look forward to seeing you.'),
    (p_tenant, 'no_show_followup', 2,
     'Sorry we missed you. Would you like to find another time?'),
    (p_tenant, 'win_back', 1440,
     'It has been a while — we would love to see you again.'),
    (p_tenant, 'review_request', 24,
     'Thanks for coming in. If you have a moment, we would love to know '
     'how it went — it takes about ten seconds.'),
    (p_tenant, 'daily_briefing', 8, 'Good morning.')
  on conflict (tenant_id, kind) do nothing;
$$;

-- Only the untouched defaults. Wording an owner wrote stays theirs.
update automations
   set body = 'This is a reminder of your appointment. We look forward to seeing you.'
 where kind = 'booking_reminder'
   and body = 'Reminder: your appointment is tomorrow. Reply here if you need to change it.';

update automations
   set body = 'Sorry we missed you. Would you like to find another time?'
 where kind = 'no_show_followup'
   and body = 'We missed you today. Would you like to rebook?';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · The morning briefing
--
-- Written in SQL rather than by the model: every line is a row that exists, and
-- it costs nothing. Escalations are counted, not described, because the reason
-- can be medical and this is an email.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function daily_briefing_text(p_tenant uuid, p_opening text default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_name text; v_tz text; v_day date; v_from timestamptz; v_to timestamptz;
  v_today int; v_n int; v_older int; v_lines text; v_since text; v_body text;
begin
  select name, coalesce(timezone, 'Asia/Kuala_Lumpur') into v_name, v_tz
  from tenants where id = p_tenant;
  if not found then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;

  v_day  := (now() at time zone v_tz)::date;
  v_from := v_day::timestamp at time zone v_tz;
  v_to   := (v_day + 1)::timestamp at time zone v_tz;

  v_body := coalesce(nullif(trim(p_opening), ''), 'Good morning.') || E'\n'
         || v_name || ', ' || to_char(v_day, 'FMDay FMDD Mon YYYY') || '.' || E'\n\n';

  -- today's diary
  select count(*)::int,
         string_agg(x.line, E'\n' order by x.rn) filter (where x.rn <= 25)
    into v_today, v_lines
  from (
    select row_number() over (order by b.scheduled_at, b.id) as rn,
           to_char(b.scheduled_at at time zone v_tz, 'HH24:MI') || ' '
             || coalesce(i.name, 'Appointment') || ', '
             || coalesce(nullif(trim(c.name), ''), 'a customer')
             || coalesce(', with ' || r.name, '')
             || case when b.status = 'pending' then ' (not confirmed)' else '' end as line
    from bookings b
    left join items i on i.id = b.item_id
    left join customers c on c.id = b.customer_id
    left join resources r on r.id = b.resource_id
    where b.tenant_id = p_tenant
      and b.status in ('pending', 'confirmed', 'completed')
      and b.scheduled_at >= v_from and b.scheduled_at < v_to
  ) x;

  if v_today = 0 then
    v_body := v_body || 'TODAY' || E'\n' || 'Nothing in the diary.' || E'\n\n';
  else
    v_body := v_body || 'TODAY (' || v_today || ')' || E'\n' || v_lines || E'\n'
           || case when v_today > 25 then 'and ' || (v_today - 25) || ' more' || E'\n' else '' end
           || E'\n';
  end if;

  -- bookings nobody has confirmed, today's included
  select count(*)::int,
         string_agg(x.line, E'\n' order by x.rn) filter (where x.rn <= 5)
    into v_n, v_lines
  from (
    select row_number() over (order by b.scheduled_at, b.id) as rn,
           to_char(b.scheduled_at at time zone v_tz, 'Dy DD Mon HH24:MI') || ' '
             || coalesce(i.name, 'Appointment') || ', '
             || coalesce(nullif(trim(c.name), ''), 'a customer') as line
    from bookings b
    left join items i on i.id = b.item_id
    left join customers c on c.id = b.customer_id
    where b.tenant_id = p_tenant and b.status = 'pending' and b.scheduled_at > now()
  ) x;

  if v_n > 0 then
    v_body := v_body || 'WAITING FOR YOU TO CONFIRM (' || v_n || ')' || E'\n' || v_lines || E'\n'
           || case when v_n > 5 then 'and ' || (v_n - 5) || ' more' || E'\n' else '' end
           || E'\n';
  end if;

  -- callbacks asked for since yesterday's briefing, and any still waiting
  select count(*) filter (where x.is_new)::int,
         count(*) filter (where not x.is_new)::int,
         string_agg(x.line, E'\n' order by x.rn) filter (where x.is_new and x.rn <= 5)
    into v_n, v_older, v_lines
  from (
    select row_number() over (order by l.created_at desc, l.id) as rn,
           l.created_at > now() - interval '24 hours' as is_new,
           coalesce(nullif(trim(l.name), ''), 'A customer')
             || coalesce(', ' || nullif(trim(l.phone), ''), '')
             || coalesce(', about ' || nullif(trim(l.topic), ''), '') as line
    from leads l
    where l.tenant_id = p_tenant and l.status = 'new'
  ) x;

  if v_n > 0 then
    v_body := v_body || 'NEW CALLBACK REQUESTS (' || v_n || ')' || E'\n' || v_lines || E'\n'
           || case when v_n > 5 then 'and ' || (v_n - 5) || ' more' || E'\n' else '' end
           || E'\n';
  end if;
  if v_older > 0 then
    v_body := v_body || 'OLDER CALLBACK REQUESTS' || E'\n' || v_older || ' still open.' || E'\n\n';
  end if;

  -- conversations waiting for a person
  select count(*)::int, to_char(min(created_at) at time zone v_tz, 'FMDD Mon')
    into v_n, v_since
  from escalations where tenant_id = p_tenant and status = 'open';

  if v_n > 0 then
    v_body := v_body || 'CONVERSATIONS WAITING FOR A PERSON' || E'\n'
           || v_n || ' open, the oldest since ' || v_since || '.' || E'\n\n';
  end if;

  -- leave requests waiting for a decision
  select count(*)::int,
         string_agg(x.line, E'\n' order by x.rn) filter (where x.rn <= 5)
    into v_n, v_lines
  from (
    select row_number() over (order by q.start_date, q.id) as rn,
           s.name || ', ' || q.leave_type || ' leave, ' || to_char(q.start_date, 'FMDD Mon')
             || case when q.end_date <> q.start_date
                     then ' to ' || to_char(q.end_date, 'FMDD Mon') else '' end as line
    from leave_requests q join staff s on s.id = q.staff_id
    where q.tenant_id = p_tenant and q.status = 'pending'
  ) x;

  if v_n > 0 then
    v_body := v_body || 'LEAVE REQUESTS TO DECIDE (' || v_n || ')' || E'\n' || v_lines || E'\n'
           || case when v_n > 5 then 'and ' || (v_n - 5) || ' more' || E'\n' else '' end
           || E'\n';
  end if;

  return json_build_object('ok', true, 'day', v_day,
    'subject', 'Today at ' || v_name || ': '
      || case v_today when 0 then 'nothing booked' when 1 then '1 appointment'
                      else v_today || ' appointments' end,
    'body', rtrim(v_body, E'\n'));
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · Broadcasts that finish
-- ─────────────────────────────────────────────────────────────────────────────

-- 'sent' once nothing is left to send. If every row expired or failed, nobody
-- got it, and 'cancelled' is the honest word.
create or replace function settle_broadcasts()
returns void language sql security definer set search_path = public as $$
  update broadcasts br
     set status = case
           when exists (select 1 from outbox o
                         where o.source = 'broadcast:' || br.id and o.status = 'sent')
             or not exists (select 1 from outbox o where o.source = 'broadcast:' || br.id)
           then 'sent' else 'cancelled' end
   where br.status = 'sending'
     and not exists (select 1 from outbox o
                      where o.source = 'broadcast:' || br.id
                        and o.status in ('pending', 'claimed'));
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6 · Turn rules into messages. Idempotent, safe to run every few minutes.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function queue_automations()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_queued int := 0; v_n int; v_br record; v_t record; v_local timestamp; v_brief json;
  v_problems text[] := '{}';
  -- A clinic switching win_back on may have hundreds of lapsed customers. A few
  -- a day is a trickle of phone calls; all at once is a spam complaint.
  c_win_back_per_day constant int := 20;
begin
  -- Reminders. Late is better than never, so one the worker missed still goes
  -- out before the appointment. A booking made inside the reminder window gets
  -- none, since its confirmation has only just gone. A moved one does: nothing
  -- else tells the customer the new time in writing.
  insert into outbox (tenant_id, customer_id, booking_id, source, to_address, subject,
                      body, send_after, dedupe_key)
  select b.tenant_id, b.customer_id, b.id, 'booking_reminder', who.email,
         'Reminder: your appointment at ' || t.name,
         'Hello' || coalesce(' ' || who.name, '') || ',' || E'\n\n' ||
         coalesce(nullif(trim(a.body), ''), 'This is a reminder of your appointment.') || E'\n\n' ||
         'Service: ' || coalesce(i.name, 'Appointment') || E'\n' ||
         'When: ' || to_char(b.scheduled_at at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'),
                             'FMDay FMDD Mon YYYY, HH24:MI') ||
         coalesce(E'\n' || 'With: ' || r.name, '') || E'\n' ||
         'Where: ' || t.name || coalesce(', ' || nullif(trim(t.address), ''), ''),
         now(), reminder_key(b.id, b.scheduled_at)
  from bookings b
  join automations a on a.tenant_id = b.tenant_id and a.kind = 'booking_reminder' and a.is_on
  join tenants t on t.id = b.tenant_id
  join customers c on c.id = b.customer_id
  cross join lateral booked_by(b.contact_email, c.email, c.name) who
  left join items i on i.id = b.item_id
  left join resources r on r.id = b.resource_id
  where b.status in ('pending', 'confirmed')
    and b.scheduled_at > now()
    and b.scheduled_at - make_interval(hours => rule_hours(a.offset_hours, 24)) <= now()
    and (b.rescheduled_from is not null
         or b.created_at <= b.scheduled_at - make_interval(hours => rule_hours(a.offset_hours, 24)))
    and usable_email(who.email) and not email_opted_out(b.tenant_id, who.email)
  on conflict do nothing;
  get diagnostics v_n = row_count; v_queued := v_queued + v_n;

  -- Missed appointments from the last week, unless they have already rebooked.
  insert into outbox (tenant_id, customer_id, booking_id, source, to_address, subject,
                      body, send_after, dedupe_key)
  select b.tenant_id, b.customer_id, b.id, 'no_show_followup', who.email,
         'We missed you at ' || t.name,
         'Hello' || coalesce(' ' || who.name, '') || ',' || E'\n\n' ||
         coalesce(nullif(trim(a.body), ''), 'Sorry we missed you.') || E'\n\n' ||
         'Your appointment was: ' || coalesce(i.name, 'Appointment') || ', ' ||
         to_char(b.scheduled_at at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'),
                 'FMDay FMDD Mon, HH24:MI'),
         now(), 'no_show_followup:' || b.id
  from bookings b
  join automations a on a.tenant_id = b.tenant_id and a.kind = 'no_show_followup' and a.is_on
  join tenants t on t.id = b.tenant_id
  join customers c on c.id = b.customer_id
  cross join lateral booked_by(b.contact_email, c.email, c.name) who
  left join items i on i.id = b.item_id
  where b.status = 'no_show'
    and b.scheduled_at + make_interval(hours => rule_hours(a.offset_hours, 2))
        between now() - interval '7 days' and now()
    and not exists (select 1 from bookings n
                     where n.customer_id = b.customer_id
                       and n.status in ('pending', 'confirmed') and n.scheduled_at > now())
    and usable_email(who.email) and not email_opted_out(b.tenant_id, who.email)
  on conflict do nothing;
  get diagnostics v_n = row_count; v_queued := v_queued + v_n;

  -- Reviews, for visits in the last week that have not been rated.
  insert into outbox (tenant_id, customer_id, booking_id, source, to_address, subject,
                      body, send_after, dedupe_key)
  select b.tenant_id, b.customer_id, b.id, 'review_request', who.email,
         'Thanks for visiting ' || t.name,
         'Hello' || coalesce(' ' || who.name, '') || ',' || E'\n\n' ||
         coalesce(nullif(trim(a.body), ''), 'Thanks for coming in.'),
         now(), 'review_request:' || b.id
  from bookings b
  join automations a on a.tenant_id = b.tenant_id and a.kind = 'review_request' and a.is_on
  join tenants t on t.id = b.tenant_id
  join customers c on c.id = b.customer_id
  cross join lateral booked_by(b.contact_email, c.email, c.name) who
  where b.status = 'completed'
    and b.scheduled_at + make_interval(hours => rule_hours(a.offset_hours, 24))
        between now() - interval '7 days' and now()
    and not exists (select 1 from reviews rv where rv.booking_id = b.id)
    and usable_email(who.email) and not email_opted_out(b.tenant_id, who.email)
  on conflict do nothing;
  get diagnostics v_n = row_count; v_queued := v_queued + v_n;

  -- Win back. One person is one email address, however many sessions they have
  -- had. The last visit is in the key, so a lapse is written about once and the
  -- next lapse, after another visit, can be too. Never sooner than a week,
  -- because a small number typed in the box would otherwise reach everyone.
  with people as (
    select c.tenant_id, lower(trim(c.email)) as email,
           greatest(rule_hours(a.offset_hours, 1440), 168) as lapse_hours,
           coalesce(nullif(trim(a.body), ''), 'It has been a while.') as message,
           max(b.scheduled_at) filter (where b.scheduled_at <= now()
             and b.status in ('pending', 'confirmed', 'completed')) as last_visit,
           coalesce(bool_or(b.scheduled_at > now()
             and b.status in ('pending', 'confirmed')), false) as has_next,
           (array_agg(c.id order by b.scheduled_at desc))[1] as customer_id,
           (array_agg(trim(c.name) order by b.scheduled_at desc)
             filter (where nullif(trim(c.name), '') is not null))[1] as name,
           (array_agg(right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 8) order by b.scheduled_at desc)
             filter (where length(regexp_replace(c.phone, '[^0-9]', '', 'g')) >= 7))[1] as phone8
    from customers c
    join bookings b on b.customer_id = c.id
    join automations a on a.tenant_id = c.tenant_id and a.kind = 'win_back' and a.is_on
    where usable_email(c.email)
    group by c.tenant_id, lower(trim(c.email)), a.offset_hours, a.body
  ), due as (
    select p.*, 'win_back:' || p.tenant_id || ':' || p.email || ':'
                  || extract(epoch from p.last_visit)::bigint as occasion
    from people p
    where p.last_visit < now() - make_interval(hours => p.lapse_hours)
      and not p.has_next
      and not email_opted_out(p.tenant_id, p.email)
      -- Email is optional when booking and a phone is not, so a regular's newer
      -- visits may sit on a row that has only their number.
      and not exists (select 1 from customers c2 join bookings b2 on b2.customer_id = c2.id
                       where c2.tenant_id = p.tenant_id
                         and right(regexp_replace(c2.phone, '[^0-9]', '', 'g'), 8) = p.phone8
                         and b2.status in ('pending', 'confirmed', 'completed')
                         and b2.scheduled_at > now() - make_interval(hours => p.lapse_hours))
  ), ranked as (
    select d.*, row_number() over (partition by d.tenant_id order by d.last_visit desc) as rn
    from due d
    where not exists (select 1 from outbox o where o.dedupe_key = d.occasion)
  )
  insert into outbox (tenant_id, customer_id, source, to_address, subject,
                      body, send_after, dedupe_key)
  select r.tenant_id, r.customer_id, 'win_back', r.email,
         'It has been a while: ' || t.name,
         'Hello' || coalesce(' ' || r.name, '') || ',' || E'\n\n' || r.message,
         now(), r.occasion
  from ranked r join tenants t on t.id = r.tenant_id
  where r.rn <= c_win_back_per_day
        - (select count(*) from outbox o
            where o.tenant_id = r.tenant_id and o.source = 'win_back'
              and o.created_at > now() - interval '24 hours')
  on conflict do nothing;
  get diagnostics v_n = row_count; v_queued := v_queued + v_n;

  -- An announcement that missed its moment by two days is not sent late.
  update broadcasts set status = 'cancelled'
   where status = 'queued' and scheduled_at < now() - outbox_max_age('broadcast:');

  -- Marked and read in one statement, so one scheduled between two statements
  -- cannot be marked as sending without its rows.
  for v_br in
    update broadcasts set status = 'sending'
     where status = 'queued' and scheduled_at <= now()
    returning id, tenant_id, body, audience
  loop
    insert into outbox (tenant_id, customer_id, source, to_address, subject,
                        body, send_after, dedupe_key)
    select distinct on (lower(trim(c.email)))
           v_br.tenant_id, c.id, 'broadcast:' || v_br.id, trim(c.email),
           'A message from ' || t.name, v_br.body, now(),
           'broadcast:' || v_br.id || ':' || lower(trim(c.email))
    from customers c join tenants t on t.id = c.tenant_id
    where c.tenant_id = v_br.tenant_id
      and usable_email(c.email) and not email_opted_out(v_br.tenant_id, c.email)
      and case v_br.audience
        when 'recent' then exists (select 1 from bookings b where b.customer_id = c.id
                                     and b.scheduled_at > now() - interval '90 days')
        when 'lapsed' then not exists (select 1 from bookings b where b.customer_id = c.id
                                         and b.scheduled_at > now() - interval '180 days')
        when 'no_show' then exists (select 1 from bookings b where b.customer_id = c.id
                                      and b.status = 'no_show')
        else true end
    order by lower(trim(c.email)), c.last_seen_at desc
    on conflict do nothing;
    get diagnostics v_n = row_count; v_queued := v_queued + v_n;

    -- the estimate counted people with no email; this is who it really goes to
    update broadcasts set recipients = v_n where id = v_br.id;
  end loop;

  perform settle_broadcasts();

  -- The morning briefing. Four hours to catch up if the worker was down; after
  -- that the morning is over.
  for v_t in
    select a.tenant_id, a.body, coalesce(t.timezone, 'Asia/Kuala_Lumpur') as tz,
           least(rule_hours(a.offset_hours, 8), 23) as at_hour
    from automations a join tenants t on t.id = a.tenant_id
    where a.kind = 'daily_briefing' and a.is_on
  loop
    -- one business's bad row must not cost every other business its messages
    begin
      v_local := now() at time zone v_t.tz;
      if v_local >= date_trunc('day', v_local) + make_interval(hours => v_t.at_hour)
         and v_local < date_trunc('day', v_local)
                       + make_interval(hours => least(v_t.at_hour + 4, 24)) then
        v_brief := daily_briefing_text(v_t.tenant_id, v_t.body);

        insert into outbox (tenant_id, source, to_address, subject, body, send_after, dedupe_key)
        select v_t.tenant_id, 'daily_briefing', x.email, v_brief->>'subject', v_brief->>'body',
               now(), 'daily_briefing:' || v_t.tenant_id || ':' || (v_brief->>'day') || ':' || x.email
        from (
          select lower(trim(s.email)) as email from staff s
           where s.tenant_id = v_t.tenant_id and s.role in ('owner', 'manager')
             and s.status = 'active' and usable_email(s.email)
          union
          select lower(trim(t.email)) from tenants t
           where t.id = v_t.tenant_id and usable_email(t.email)
        ) x
        on conflict do nothing;
        get diagnostics v_n = row_count; v_queued := v_queued + v_n;
      end if;
    exception when others then
      v_problems := array_append(v_problems, 'daily_briefing ' || v_t.tenant_id || ': ' || sqlerrm);
    end;
  end loop;

  -- when each rule was last looked at, which is how you tell the worker is alive
  update automations set last_run_at = now() where is_on;

  return json_build_object('ok', cardinality(v_problems) = 0, 'queued', v_queued,
                           'problems', to_json(v_problems));
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7 · Drop what should no longer be sent
--
-- A row that was never sent because the facts changed has its key voided, so the
-- occasion can come round again: a booking moved to Friday and back to Thursday
-- still gets its Thursday reminder. A row that simply went stale keeps its key,
-- or it would be queued again a minute later.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function expire_outbox()
returns int language plpgsql security definer set search_path = public as $$
declare v_n int; v_total int := 0;
begin
  -- the rule was switched off after this was queued
  update outbox o
     set status = 'cancelled', error = 'rule switched off', dedupe_key = 'void:' || o.id
   where o.status = 'pending'
     and o.source in ('booking_reminder', 'no_show_followup', 'review_request',
                      'win_back', 'daily_briefing')
     and not exists (select 1 from automations a
                      where a.tenant_id = o.tenant_id and a.kind = o.source and a.is_on);
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- the booking changed
  update outbox o
     set status = 'cancelled', error = x.why, dedupe_key = 'void:' || o.id
    from (
      select q.id, case
          when b.id is null then 'booking no longer exists'
          when q.source = 'booking_reminder' and b.status not in ('pending', 'confirmed')
            then 'booking is ' || b.status
          when q.source = 'booking_reminder' and b.scheduled_at <= now()
            then 'appointment has passed'
          when q.source = 'booking_reminder'
               and q.dedupe_key is distinct from reminder_key(b.id, b.scheduled_at)
            then 'booking was moved'
          when q.source = 'no_show_followup' and b.status <> 'no_show'
            then 'booking is ' || b.status
          when q.source = 'review_request' and b.status <> 'completed'
            then 'booking is ' || b.status
          end as why
      from outbox q left join bookings b on b.id = q.booking_id
      where q.status = 'pending'
        and q.source in ('booking_reminder', 'no_show_followup', 'review_request')
    ) x
   where o.id = x.id and o.status = 'pending' and x.why is not null;
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- the customer said stop, or their record is gone
  update outbox o
     set status = 'cancelled',
         error = case when o.customer_id is null then 'customer no longer exists'
                      else 'customer opted out' end
   where o.status = 'pending'
     and (outbox_is_marketing(o.source) or o.source = 'booking_reminder'
          or o.source like 'waitlist%')
     and (o.customer_id is null
          or email_opted_out(o.tenant_id, o.to_address)
          or exists (select 1 from customers c where c.id = o.customer_id and c.opted_out));
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- too old to be worth sending
  update outbox o
     set status = 'cancelled',
         error = 'expired: waiting since ' || to_char(o.send_after, 'YYYY-MM-DD HH24:MI') || ' UTC'
   where o.status = 'pending' and o.send_after < now() - outbox_max_age(o.source);
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  return v_total;
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8 · Claim and finish
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function claim_outbox(p_limit int default 25)
returns json language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_expired int;
begin
  -- Claimed but not finished within ten minutes means the worker died. On the
  -- third attempt give up; it used to go back to pending with no attempts left,
  -- where nothing would ever pick it up or report it.
  update outbox
     set status = case when attempts >= 3 then 'failed' else 'pending' end,
         error = case when attempts >= 3 then 'worker stopped before finishing' else error end,
         claimed_at = null
   where status = 'claimed' and claimed_at < now() - interval '10 minutes';

  v_expired := expire_outbox();

  -- Marketing waits behind everything else, so a broadcast to five hundred
  -- people cannot hold up someone's reminder.
  with picked as (
    select id from outbox
     where status = 'pending' and send_after <= now() and attempts < 3
     order by outbox_is_marketing(source), send_after
     limit p_limit
     for update skip locked
  ), claimed as (
    update outbox o set status = 'claimed', claimed_at = now(), attempts = o.attempts + 1
      from picked p where o.id = p.id
    returning o.id
  )
  select coalesce(array_agg(claimed.id), '{}') into v_ids from claimed;

  -- gen_random_uuid is core Postgres, not pgcrypto, so 0024 still holds.
  update customers c
     set unsubscribe_token = replace(gen_random_uuid()::text, '-', '')
   where c.unsubscribe_token is null
     and c.id in (select o.customer_id from outbox o
                   where o.id = any(v_ids) and outbox_is_marketing(o.source));

  -- only the rows this call claimed, never another worker's
  return json_build_object('ok', true, 'expired', v_expired, 'items', coalesce(
    (select json_agg(json_build_object(
              'id', o.id, 'to', o.to_address, 'subject', o.subject, 'body', o.body,
              'source', o.source, 'tenant_id', o.tenant_id, 'booking_id', o.booking_id,
              'slug', t.slug, 'manage_token', b.manage_token,
              'marketing', outbox_is_marketing(o.source),
              'unsubscribe_token', case when outbox_is_marketing(o.source)
                                        then c.unsubscribe_token end)
              order by outbox_is_marketing(o.source), o.send_after)
       from outbox o
       join tenants t on t.id = o.tenant_id
       left join bookings b on b.id = o.booking_id
       left join customers c on c.id = o.customer_id
      where o.id = any(v_ids)),
    '[]'::json));
end; $$;

create or replace function finish_outbox(p_id uuid, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v record;
begin
  -- Only a claimed row can be finished, so finishing twice counts once.
  update outbox set
    status = case when p_ok then 'sent'
                  when attempts >= 3 then 'failed' else 'pending' end,
    sent_at = case when p_ok then now() else null end,
    claimed_at = null,
    -- Three tries a quarter of an hour apart are gone before a short outage or a
    -- used-up daily allowance is over, and the message with them. So wait an
    -- hour, then eight. Not for anything that would be stale by then.
    send_after = case when not p_ok and attempts < 3
                       and outbox_max_age(source) >= interval '1 day'
                      then now() + case when attempts <= 1 then interval '1 hour'
                                        else interval '8 hours' end
                      else send_after end,
    error = p_error
  where id = p_id and status = 'claimed'
  returning tenant_id, source, status into v;
  if not found then return; end if;

  if v.source like 'broadcast:%' then
    if v.status = 'sent' then
      update broadcasts br set sent_count = br.sent_count + 1
       where 'broadcast:' || br.id = v.source;
    end if;
    perform settle_broadcasts();
  elsif v.status = 'sent' then
    update automations a set sent_count = a.sent_count + 1
     where a.tenant_id = v.tenant_id and a.kind = v.source;
  end if;
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9 · Unsubscribe
--
-- Reading and acting are separate functions because mail scanners open every
-- link in a message. Opening the page changes nothing; pressing the button does.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function unsubscribe_info(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  if length(trim(coalesce(p_token, ''))) < 20 then
    return json_build_object('ok', false, 'reason', 'bad_link');
  end if;

  select t.name, coalesce(t.brand_color, '#1D6A8C') as color, t.logo_url,
         (c.opted_out or email_opted_out(c.tenant_id, c.email)) as already
    into v
  from customers c join tenants t on t.id = c.tenant_id
  where c.unsubscribe_token = lower(trim(p_token));
  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;

  -- the link may have been forwarded, so nothing about the customer comes back
  return json_build_object('ok', true, 'already', v.already,
    'business', json_build_object('name', v.name, 'color', v.color, 'logo_url', v.logo_url));
end; $$;

create or replace function unsubscribe_by_token(p_token text)
returns json language plpgsql security definer set search_path = public as $$
declare v record;
begin
  if length(trim(coalesce(p_token, ''))) < 20 then
    return json_build_object('ok', false, 'reason', 'bad_link');
  end if;

  select c.id, c.tenant_id, lower(trim(c.email)) as email into v
  from customers c where c.unsubscribe_token = lower(trim(p_token));
  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;

  -- every row this business holds for the same address, not only this session's
  update customers c set opted_out = true
   where c.tenant_id = v.tenant_id and not c.opted_out
     and (c.id = v.id or lower(trim(c.email)) = v.email);

  return json_build_object('ok', true);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10 · Locked down like every other action function
-- ─────────────────────────────────────────────────────────────────────────────
revoke execute on function
  rule_hours(int, int), booked_by(text, text, text),
  reminder_key(uuid, timestamptz), usable_email(text), outbox_is_marketing(text),
  outbox_max_age(text), email_opted_out(uuid, text), ensure_automations(uuid),
  daily_briefing_text(uuid, text), settle_broadcasts(), queue_automations(),
  expire_outbox(), claim_outbox(int), finish_outbox(uuid, boolean, text),
  unsubscribe_info(text), unsubscribe_by_token(text)
  from public, anon, authenticated;

grant execute on function
  rule_hours(int, int), booked_by(text, text, text),
  reminder_key(uuid, timestamptz), usable_email(text), outbox_is_marketing(text),
  outbox_max_age(text), email_opted_out(uuid, text), ensure_automations(uuid),
  daily_briefing_text(uuid, text), settle_broadcasts(), queue_automations(),
  expire_outbox(), claim_outbox(int), finish_outbox(uuid, boolean, text),
  unsubscribe_info(text), unsubscribe_by_token(text)
  to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 11 · A tenth check for smoke_test
--
-- It runs the real queue and claim, then raises on purpose so the block rolls
-- back and nothing is left queued or claimed. Patched in place, as in 0048. If
-- the live definition is not the expected one this warns and moves on: the rest
-- of the file is worth having without it.
-- ─────────────────────────────────────────────────────────────────────────────
do $patch$
declare
  v_def text; v_n int;
  v_find text := E'  return json_build_object(\n    ''ok'', v_fail = 0,';
  v_new text := $new$  -- 0068: undone on purpose, so the check never queues or claims anything
  begin
    perform queue_automations();
    perform claim_outbox(1);
    perform daily_briefing_text((select id from tenants where slug = v_slug), null);
    raise exception 'smoke_outreach_undo';
  exception when others then
    if sqlerrm = 'smoke_outreach_undo' then
      v_results := array_append(v_results, json_build_object('check','outreach','ok',true));
      v_pass := v_pass + 1;
    else
      v_results := array_append(v_results, json_build_object('check','outreach','ok',false,'error',sqlerrm));
      v_fail := v_fail + 1;
    end if;
  end;

$new$;
begin
  -- both sides lose any \r: the catalogue carries them on this project, and so
  -- does this file if it was pasted from Windows
  v_def  := replace(pg_get_functiondef('smoke_test()'::regprocedure), E'\r', '');
  v_new  := replace(v_new, E'\r', '');
  if position('smoke_outreach_undo' in v_def) > 0 then return; end if;

  v_n := (length(v_def) - length(replace(v_def, v_find, ''))) / length(v_find);
  if v_n <> 1 then
    raise warning '0068: smoke_test not patched, its ending was found % times, expected 1', v_n;
    return;
  end if;
  execute replace(v_def, v_find, v_new || v_find);
end
$patch$;

-- ============================================================================
-- CHECK (run after)
--   select smoke_test();                          -> 10/10, one more than before
--   select daily_briefing_text(id, null)->>'body' from tenants where slug = 'damai-clinic';
--   select source, status, count(*), min(send_after) from outbox group by 1, 2;
--
-- Do not run queue_automations() or claim_outbox() by hand on the live database
-- outside a transaction you roll back: a claimed row waits ten minutes for a
-- worker that is not there. Starting the worker is in CRON.md.
-- ============================================================================
