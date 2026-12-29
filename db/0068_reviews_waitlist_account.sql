-- ============================================================================
-- 0068_reviews_waitlist_account.sql — reviews, the waiting list, /my/<slug>.
-- Independent of 0068_outreach.sql: either can run first. Safe to re-run.
--
-- None of these paths had ever been used by a customer when this was written
-- (no reviews, no waiting list, no sign-in codes). Running them for the first
-- time, in a transaction that was rolled back, showed:
--
--   1. A score of 3 or less failed to save when the booking did not come from a
--      chat: escalations need a conversation and there was none.
--   2. Sending the same poor review twice alerted the owner twice.
--   3. A missed appointment could be rated.
--   4. Joining the waiting list without naming a service picked one at random,
--      joining twice meant two offers, and with only a phone number the customer
--      was accepted and could never be told.
--   5. A freed slot was offered to the person who had just given it up, to
--      people who had since booked, and even when the time had already passed.
--   6. Once offered one slot, a customer was never offered another.
--   7. The customer account showed one browser's bookings. A new phone makes a
--      new customer row (0001), so the same person saw only some of them.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · Reviews
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function review_by_token(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  select b.id as booking_id, b.scheduled_at, b.status,
         t.name as business, coalesce(t.brand_color,'#1D6A8C') as color, t.logo_url,
         coalesce(t.timezone,'Asia/Kuala_Lumpur') as tz,
         i.name as service, r.name as with_name, c.name as customer,
         (select score from reviews rv where rv.booking_id = b.id) as existing
    into v
  from bookings b
  join tenants t on t.id = b.tenant_id
  left join items i on i.id = b.item_id
  left join resources r on r.id = b.resource_id
  left join customers c on c.id = b.customer_id
  where b.manage_token = lower(trim(coalesce(p_token, '')));

  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  -- Only a visit that happened can be rated (0048). The business comes back
  -- too, so the page can say so in the business's own colours.
  if v.status in ('cancelled', 'no_show') or v.scheduled_at > now() then
    return json_build_object('ok', false,
      'reason', case when v.status in ('cancelled', 'no_show') then v.status else 'not_yet' end,
      'business', json_build_object('name', v.business, 'color', v.color, 'logo_url', v.logo_url),
      'when', to_char(v.scheduled_at at time zone v.tz, 'DD Mon YYYY'));
  end if;

  return json_build_object('ok', true,
    'already', v.existing,
    'business', json_build_object('name', v.business, 'color', v.color,
                                  'logo_url', v.logo_url),
    'visit', json_build_object(
      'service', v.service, 'with', v.with_name, 'customer', v.customer,
      'when', to_char(v.scheduled_at at time zone v.tz, 'DD Mon YYYY')));
end; $$;

create or replace function leave_review(p_token text, p_score int, p_comment text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v record; v_id uuid; v_before int; v_said text;
begin
  if p_score is null or p_score < 1 or p_score > 5 then
    return json_build_object('ok', false, 'reason', 'bad_score');
  end if;
  v_said := left(nullif(trim(coalesce(p_comment, '')), ''), 2000);

  -- Locked, so two taps at once cannot both think they are the first.
  select b.id, b.tenant_id, b.customer_id, b.resource_id, b.conversation_id, b.scheduled_at, b.status,
         i.name as service, coalesce(c.name,'A customer') as customer
    into v
  from bookings b
  left join items i on i.id = b.item_id
  left join customers c on c.id = b.customer_id
  where b.manage_token = lower(trim(coalesce(p_token, '')))
  for update of b;

  if not found then return json_build_object('ok', false, 'reason', 'not_found'); end if;
  -- Only a visit that happened can be rated (0048).
  if v.status in ('cancelled', 'no_show') then
    return json_build_object('ok', false, 'reason', v.status);
  end if;
  if v.scheduled_at > now() then return json_build_object('ok', false, 'reason', 'not_yet'); end if;

  select score into v_before from reviews where booking_id = v.id;

  insert into reviews (tenant_id, booking_id, customer_id, resource_id, score, comment)
  values (v.tenant_id, v.id, v.customer_id, v.resource_id, p_score, v_said)
  on conflict (booking_id) do update
    set score = excluded.score, comment = coalesce(excluded.comment, reviews.comment),
        created_at = now()
  returning id into v_id;

  -- An unhappy customer is a thing to fix, not a number to file. Anything at
  -- 3 or below goes straight to a human, once: the same news again is noise.
  if p_score <= 3 and coalesce(v_before, 5) > 3 then
    -- a booking typed in by the staff has no conversation to escalate
    if v.conversation_id is not null then
      insert into escalations (tenant_id, conversation_id, reason, trigger_source, status)
      values (v.tenant_id, v.conversation_id, 'poor_review_' || p_score, 'review', 'open');
    end if;

    insert into outbox (tenant_id, source, to_address, subject, body, send_after)
    select v.tenant_id, 'review_alert_' || v_id, e,
      'A ' || p_score || '-star review needs you',
      v.customer || ' rated their ' || coalesce(v.service, 'visit') ||
        ' ' || p_score || ' out of 5.' || E'\n\n' ||
      coalesce('They said: ' || v_said, 'They left no comment.') || E'\n\n' ||
      'Worth a call today.',
      now()
    from (
      select lower(trim(s.email)) as e from staff s
       where s.tenant_id = v.tenant_id and s.role in ('owner','manager')
         and s.status = 'active' and s.email like '%_@_%'
      union
      select lower(trim(t.email)) from tenants t
       where t.id = v.tenant_id and t.email like '%_@_%' and t.email not like '%.local'
    ) x;
  end if;

  return json_build_object('ok', true, 'score', p_score, 'follow_up', p_score <= 3);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · The waiting list
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function join_waitlist(p_slug text, p_conversation_id uuid, p_service text,
                                         p_from text default null, p_note text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tenant uuid; v_tz text; v_customer uuid; v_email text; v_item uuid; v_name text;
  v_service text; v_from timestamptz; v_id uuid;
begin
  select id, coalesce(timezone,'Asia/Kuala_Lumpur') into v_tenant, v_tz
  from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  select c.id, nullif(lower(trim(c.email)), '') into v_customer, v_email
  from conversations v join customers c on c.id = v.customer_id
  where v.id = p_conversation_id and v.tenant_id = v_tenant;
  if v_customer is null then return json_build_object('ok',false,'reason','unknown_conversation'); end if;

  -- Offers go out by email. Accepting somebody who can never be told is a
  -- promise the business did not know it had broken.
  if v_email is null or v_email not like '%_@_%' then
    return json_build_object('ok', false, 'reason', 'no_email');
  end if;

  v_service := nullif(lower(trim(coalesce(p_service, ''))), '');
  if v_service is not null then
    select id, name into v_item, v_name from items
     where tenant_id = v_tenant and is_active
       and position(v_service in lower(name)) > 0
     order by lower(name) = v_service desc, length(name) limit 1;
    if v_item is null then return json_build_object('ok', false, 'reason', 'unknown_service'); end if;
  end if;

  begin v_from := nullif(trim(p_from), '')::timestamp at time zone v_tz;
  exception when others then v_from := null; end;   -- unreadable means any day

  -- One place each. Asking again changes what they asked for, and keeps their turn.
  select w.id into v_id
  from waitlist w join customers c on c.id = w.customer_id
  where w.tenant_id = v_tenant and w.status in ('waiting', 'offered')
    and w.item_id is not distinct from v_item and lower(trim(c.email)) = v_email
  order by w.created_at limit 1;

  if v_id is not null then
    update waitlist set wanted_from = v_from, status = 'waiting', contact = v_email,
           note = coalesce(nullif(trim(coalesce(p_note, '')), ''), note)
     where id = v_id;
    return json_build_object('ok', true, 'already', true, 'service', v_name);
  end if;

  insert into waitlist (tenant_id, customer_id, item_id, wanted_from, note, contact)
  values (v_tenant, v_customer, v_item, v_from, nullif(trim(coalesce(p_note, '')), ''), v_email);
  return json_build_object('ok', true, 'already', false, 'service', v_name);
end; $$;

create or replace function offer_freed_slot(p_booking_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v record; w record; v_n int := 0;
begin
  select b.tenant_id, b.customer_id, b.item_id, b.scheduled_at, t.name as business, t.phone,
         coalesce(t.timezone,'Asia/Kuala_Lumpur') as tz, i.name as service,
         lower(trim(coalesce(nullif(trim(b.contact_email), ''), c.email))) as given_up_by
    into v
  from bookings b join tenants t on t.id = b.tenant_id
  left join items i on i.id = b.item_id
  left join customers c on c.id = b.customer_id
  where b.id = p_booking_id;

  if not found then return json_build_object('ok', false); end if;
  -- nobody can take a time that has gone, or is about to
  if v.scheduled_at < now() + interval '2 hours' then
    return json_build_object('ok', true, 'offered_to', 0, 'reason', 'too_late');
  end if;

  for w in
    select x.* from (
      select distinct on (lower(trim(c.email)))
             wl.id, wl.customer_id, wl.created_at, lower(trim(c.email)) as email, c.name
      from waitlist wl join customers c on c.id = wl.customer_id
      where wl.tenant_id = v.tenant_id
        -- An offer is not a booking. After a day, somebody who missed out is
        -- back in line, in their old place.
        and (wl.status = 'waiting'
             or (wl.status = 'offered' and wl.notified_at < now() - interval '1 day'))
        and (wl.item_id is null or wl.item_id = v.item_id)
        and (wl.wanted_from is null
             or v.scheduled_at between wl.wanted_from - interval '3 days'
                                   and coalesce(wl.wanted_to, wl.wanted_from + interval '7 days'))
        and c.email like '%_@_%'
        and wl.customer_id <> v.customer_id
        and lower(trim(c.email)) is distinct from v.given_up_by
        -- by address, because a new phone makes a new customer row
        and not exists (select 1 from customers o
                         where o.tenant_id = v.tenant_id and o.opted_out
                           and lower(trim(o.email)) = lower(trim(c.email)))
        -- they have booked since, so they are not waiting any more
        and not exists (select 1 from bookings n join customers nc on nc.id = n.customer_id
                         where n.tenant_id = v.tenant_id and n.created_at > wl.created_at
                           and n.status in ('pending','confirmed','completed')
                           and (wl.item_id is null or n.item_id = wl.item_id)
                           and lower(trim(coalesce(nullif(trim(n.contact_email), ''), nc.email)))
                               = lower(trim(c.email)))
      order by lower(trim(c.email)), wl.created_at
    ) x
    order by x.created_at
    limit 3        -- offer to a few, not to everyone: the slot is one slot
  loop
    insert into outbox (tenant_id, customer_id, source, to_address, subject, body, send_after)
    values (v.tenant_id, w.customer_id, 'waitlist_' || p_booking_id || '_' || w.id,
            w.email,
            'A time has opened at ' || v.business,
            'Hello' || coalesce(' ' || nullif(trim(w.name), ''), '') || ',' || E'\n\n' ||
            'You asked us to tell you when a time came free. This one just has:' || E'\n\n' ||
            coalesce(v.service, 'Appointment') || E'\n' ||
            to_char(v.scheduled_at at time zone v.tz, 'FMDay FMDD Mon YYYY, HH24:MI') || E'\n\n' ||
            'It goes to whoever books it first.' ||
            coalesce(' You can also call us on ' || nullif(trim(v.phone), '') || '.', ''),
            now());

    update waitlist set status = 'offered', notified_at = now() where id = w.id;
    v_n := v_n + 1;
  end loop;

  return json_build_object('ok', true, 'offered_to', v_n);
end; $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · The customer account
--
-- The code proves that this person reads that mailbox, so the account is
-- everything booked with that address, whichever phone it was booked from.
-- ─────────────────────────────────────────────────────────────────────────────
alter table portal_sessions add column if not exists contact text;

create or replace function portal_verify(p_slug text, p_contact text, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_row record; v_token text;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'bad_code'); end if;

  select * into v_row from portal_codes
   where tenant_id = v_tenant
     and contact = lower(trim(coalesce(p_contact, '')))
     and used_at is null
   order by created_at desc limit 1
   for update;

  if not found then return json_build_object('ok', false, 'reason', 'bad_code'); end if;

  if v_row.expires_at < now() then
    return json_build_object('ok', false, 'reason', 'expired',
      'hint', 'That code has expired. Ask for a new one.');
  end if;

  if v_row.attempts >= 3 then
    return json_build_object('ok', false, 'reason', 'too_many_attempts',
      'hint', 'Too many tries. Ask for a new code.');
  end if;

  if v_row.code <> trim(coalesce(p_code, '')) then
    update portal_codes set attempts = attempts + 1 where id = v_row.id;
    return json_build_object('ok', false, 'reason', 'bad_code');
  end if;

  update portal_codes set used_at = now() where id = v_row.id;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into portal_sessions (token, tenant_id, customer_id, contact, expires_at)
  values (v_token, v_tenant, v_row.customer_id, v_row.contact, now() + interval '30 days');

  return json_build_object('ok', true, 'token', v_token);
end; $$;

create or replace function portal_data(p_token text)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_tenant uuid; v_customer uuid; v_email text; v_tz text; v_result json;
begin
  select s.tenant_id, s.customer_id, lower(trim(coalesce(s.contact, c.email))),
         coalesce(t.timezone, 'Asia/Kuala_Lumpur')
    into v_tenant, v_customer, v_email, v_tz
  from portal_sessions s
  join tenants t on t.id = s.tenant_id
  join customers c on c.id = s.customer_id
  where s.token = lower(trim(coalesce(p_token, ''))) and s.expires_at > now();

  if v_tenant is null then
    return json_build_object('ok', false, 'reason', 'signed_out');
  end if;

  with mine as (
    select b.*, i.name as service, i.price_local as list_price, i.currency_code as list_currency,
           r.name as with_name
    from bookings b
    join customers c on c.id = b.customer_id
    left join items i on i.id = b.item_id
    left join resources r on r.id = b.resource_id
    where b.tenant_id = v_tenant
      and lower(trim(coalesce(nullif(trim(b.contact_email), ''), c.email))) = v_email
  )
  select json_build_object(
    'ok', true,
    'business', (select json_build_object(
        'name', t.name, 'slug', t.slug, 'color', coalesce(t.brand_color, '#1D6A8C'),
        'phone', t.phone, 'address', t.address, 'logo_url', t.logo_url,
        'hours', t.opening_hours)
      from tenants t where t.id = v_tenant),
    'you', (select json_build_object(
        'name', c.name, 'phone', c.phone, 'email', v_email,
        'visits', (select count(*) from mine m where m.status = 'completed'),
        'since', c.first_seen_at)
      from customers c where c.id = v_customer),
    'upcoming', (select coalesce(json_agg(json_build_object(
        'id', m.id, 'manage_token', m.manage_token, 'status', m.status,
        'when', to_char(m.scheduled_at at time zone v_tz, 'FMDay DD Mon YYYY, HH24:MI'),
        'when_iso', m.scheduled_at, 'service', m.service,
        'price', coalesce(m.price_local, m.list_price),
        'currency', coalesce(m.currency_code, m.list_currency),
        'with', m.with_name) order by m.scheduled_at), '[]'::json)
      from mine m where m.status in ('pending','confirmed') and m.scheduled_at > now()),
    'past', (select coalesce(json_agg(json_build_object(
        'when', to_char(m.scheduled_at at time zone v_tz, 'DD Mon YYYY'),
        'service', m.service, 'status', m.status,
        'reviewed', exists (select 1 from reviews rv where rv.booking_id = m.id))
        order by m.scheduled_at desc), '[]'::json)
      from (select * from mine
             where scheduled_at <= now() or status in ('completed','cancelled','no_show')
             order by scheduled_at desc limit 20) m),
    'invoices', (select coalesce(json_agg(json_build_object(
        'number', q.number, 'amount', q.amount, 'currency', q.currency,
        'status', q.status, 'issued_on', q.issued_on) order by q.issued_on desc), '[]'::json)
      from (select inv.* from invoices inv
              left join customers ic on ic.id = inv.customer_id
             where inv.tenant_id = v_tenant
               and (inv.booking_id in (select id from mine)
                    or (inv.booking_id is null and lower(trim(ic.email)) = v_email))
             order by inv.issued_on desc limit 20) q)
  ) into v_result;

  return v_result;
end; $$;

revoke execute on function
  review_by_token(text), leave_review(text, int, text),
  join_waitlist(text, uuid, text, text, text), offer_freed_slot(uuid),
  portal_verify(text, text, text), portal_data(text)
  from public, anon, authenticated;
grant execute on function
  review_by_token(text), leave_review(text, int, text),
  join_waitlist(text, uuid, text, text, text), offer_freed_slot(uuid),
  portal_verify(text, text, text), portal_data(text)
  to service_role;

-- CHECK (run after): select smoke_test();
