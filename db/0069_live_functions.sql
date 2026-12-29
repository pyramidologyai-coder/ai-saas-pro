-- 0069 — Nine functions that were changed on the live database and never saved here.
--
-- Found on 29 Dec 2026 by comparing every live function with the newest file that
-- creates it. A database rebuilt from this folder would have gone without the
-- first of these, or got an older version of the rest. Written out by Postgres
-- itself (pg_get_functiondef), so they read a little differently from the files
-- around them. Running this on the live database changes nothing.
--
--   in no file at all    chat_bookings, today_briefing, owner_action
--   newer than its file  cancel_in_chat, reschedule_in_chat (0056), portal_request
--                        (0035), set_staff (0018), set_automation (0021),
--                        is_domain_allowed (0005)
--
-- ON A NEW DATABASE, run this once after 0046 as well as in its turn. 0047 edits
-- today_briefing in place, and stops with an error if it is not there yet.

CREATE OR REPLACE FUNCTION public.chat_bookings(p_tenant uuid, p_conversation_id uuid)
 RETURNS TABLE(manage_token text, scheduled_at timestamp with time zone, label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select b.manage_token, b.scheduled_at,
         to_char(b.scheduled_at at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'),
                 'Dy DD Mon HH24:MI') || ' (' || coalesce(i.name, 'appointment') || ')'
  from conversations v
  join customers c on c.id = v.customer_id
  join tenants t on t.id = v.tenant_id
  join bookings b on b.tenant_id = v.tenant_id
  left join items i on i.id = b.item_id
  where v.id = p_conversation_id and v.tenant_id = p_tenant
    and b.status in ('pending', 'confirmed') and b.scheduled_at > now()
    and (b.conversation_id = v.id or b.customer_id = v.customer_id
         or (c.external_id like 'wa:%'
             and length(regexp_replace(c.external_id, '\D', '', 'g')) >= 9
             and right(regexp_replace(coalesce(b.contact_phone, ''), '\D', '', 'g'), 9)
               = right(regexp_replace(c.external_id, '\D', '', 'g'), 9)));
$function$;

CREATE OR REPLACE FUNCTION public.cancel_in_chat(p_tenant_slug text, p_conversation_id uuid, p_phone text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tenant uuid; v_n int; v_token text; v_list text;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'not_found'); end if;

  select count(*)::int, (array_agg(x.manage_token order by x.scheduled_at))[1],
         string_agg(x.label, '; ' order by x.scheduled_at)
    into v_n, v_token, v_list from chat_bookings(v_tenant, p_conversation_id) x;

  if v_n = 0 then return json_build_object('ok', false, 'reason', 'no_booking'); end if;
  if v_n > 1 then
    return json_build_object('ok', false, 'reason', 'multiple', 'options', v_list);
  end if;
  return cancel_by_token(v_token, p_reason);
end; $function$;

CREATE OR REPLACE FUNCTION public.reschedule_in_chat(p_tenant_slug text, p_conversation_id uuid, p_new_local text, p_phone text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tenant uuid; v_n int; v_token text; v_list text;
begin
  select id into v_tenant from tenants where slug = p_tenant_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'not_found'); end if;

  select count(*)::int, (array_agg(x.manage_token order by x.scheduled_at))[1],
         string_agg(x.label, '; ' order by x.scheduled_at)
    into v_n, v_token, v_list from chat_bookings(v_tenant, p_conversation_id) x;

  if v_n = 0 then return json_build_object('ok', false, 'reason', 'no_booking'); end if;
  if v_n > 1 then
    return json_build_object('ok', false, 'reason', 'multiple', 'options', v_list);
  end if;
  return reschedule_by_token(v_token, p_new_local);
end; $function$;

CREATE OR REPLACE FUNCTION public.today_briefing(p_slug text, p_days integer DEFAULT 1)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tenant uuid; v_tz text; v_from timestamptz; v_to timestamptz;
begin
  select id, coalesce(timezone, 'Asia/Kuala_Lumpur') into v_tenant, v_tz
  from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false); end if;

  -- "today" means the tenant's today, not the server's
  v_from := (date_trunc('day', now() at time zone v_tz)) at time zone v_tz;
  v_to   := v_from + make_interval(days => greatest(1, p_days));

  return json_build_object(
    'ok', true,
    'today', to_char(now() at time zone v_tz, 'Day DD Mon YYYY'),
    'now', to_char(now() at time zone v_tz, 'HH24:MI'),

    -- the numbered list. ref is what the agent may use; the id never leaves here.
    'bookings', (select coalesce(json_agg(json_build_object(
        'ref', x.ref,
        'time', to_char(x.scheduled_at at time zone v_tz, 'HH24:MI'),
        'date', to_char(x.scheduled_at at time zone v_tz, 'Dy DD Mon'),
        'customer', x.customer,
        'phone', x.phone,
        'service', x.service,
        'with', x.with_name,
        'status', x.status,
        'reason', x.reason,
        'first_visit', x.first_visit,
        'past', x.scheduled_at < now()) order by x.ref), '[]'::json)
      from (
        select row_number() over (order by b.scheduled_at) as ref,
               b.scheduled_at, b.status, b.reason, b.is_first_visit as first_visit,
               coalesce(c.name, 'Visitor') as customer,
               coalesce(b.contact_phone, c.phone) as phone,
               i.name as service, r.name as with_name
        from bookings b
        left join customers c on c.id = b.customer_id
        left join items i on i.id = b.item_id
        left join resources r on r.id = b.resource_id
        where b.tenant_id = v_tenant
          and b.status in ('pending','confirmed')
          and b.scheduled_at >= v_from and b.scheduled_at < v_to
      ) x),

    'counts', (select json_build_object(
        'today', count(*) filter (where scheduled_at >= v_from and scheduled_at < v_from + interval '1 day'),
        'unconfirmed', count(*) filter (where status = 'pending'
                                          and scheduled_at >= v_from),
        'remaining', count(*) filter (where scheduled_at > now()
                                        and scheduled_at < v_from + interval '1 day'),
        'value_today', coalesce(sum(coalesce(b.price_local, i.price_local)) filter (
          where b.scheduled_at >= v_from and b.scheduled_at < v_from + interval '1 day'), 0))
      from bookings b left join items i on i.id = b.item_id
      where b.tenant_id = v_tenant and b.status in ('pending','confirmed')),

    'needs_you', (select coalesce(json_agg(json_build_object(
        'customer', coalesce(c.name, 'Visitor'),
        'reason', replace(e.reason, '_', ' '),
        'when', to_char(e.created_at at time zone v_tz, 'DD Mon HH24:MI'))
        order by e.created_at), '[]'::json)
      from escalations e
      left join conversations cv on cv.id = e.conversation_id
      left join customers c on c.id = cv.customer_id
      where e.tenant_id = v_tenant and e.status = 'open' limit 10),

    'free_today', (select coalesce(json_agg(json_build_object(
        'name', r.name, 'booked', (select count(*) from bookings b
          where b.resource_id = r.id and b.status in ('pending','confirmed')
            and b.scheduled_at >= v_from and b.scheduled_at < v_from + interval '1 day'))
        ), '[]'::json)
      from resources r where r.tenant_id = v_tenant and r.is_active and r.kind = 'person'),

    'nearly_booked', near_misses(p_slug)
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.owner_action(p_slug text, p_role text, p_action text, p_ref integer, p_when text DEFAULT NULL::text, p_days integer DEFAULT 1)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tenant uuid; v_tz text; v_from timestamptz; v_to timestamptz;
  v_id uuid; v_name text; v_service text; v_at timestamptz; v_token text;
  v_need text;
begin
  v_need := case p_action
    when 'confirm' then 'manage_bookings'
    when 'cancel'  then 'manage_bookings'
    when 'move'    then 'manage_bookings'
    when 'no_show' then 'manage_bookings'
    when 'done'    then 'manage_bookings'
    when 'invoice' then 'finance'
    else 'view' end;

  if not guard(p_role, v_need) then
    return json_build_object('ok', false, 'reason', 'not_allowed',
      'say', 'Your role cannot do that. An owner or manager can.');
  end if;

  select id, coalesce(timezone, 'Asia/Kuala_Lumpur') into v_tenant, v_tz
  from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false); end if;

  v_from := (date_trunc('day', now() at time zone v_tz)) at time zone v_tz;
  v_to   := v_from + make_interval(days => greatest(1, p_days));

  -- same ordering as today_briefing, so ref 3 is the same row the owner saw
  select x.id, x.customer, x.service, x.scheduled_at, x.manage_token
    into v_id, v_name, v_service, v_at, v_token
  from (
    select b.id, b.scheduled_at, b.manage_token,
           row_number() over (order by b.scheduled_at) as ref,
           coalesce(c.name, 'Visitor') as customer, i.name as service
    from bookings b
    left join customers c on c.id = b.customer_id
    left join items i on i.id = b.item_id
    where b.tenant_id = v_tenant and b.status in ('pending','confirmed')
      and b.scheduled_at >= v_from and b.scheduled_at < v_to
  ) x where x.ref = p_ref;

  if v_id is null then
    return json_build_object('ok', false, 'reason', 'unknown_ref',
      'say', 'I could not find that one. Which number did you mean?');
  end if;

  if p_action = 'confirm' then
    perform set_booking_status(v_id, 'confirmed');
    return json_build_object('ok', true,
      'say', 'Confirmed ' || v_name || ', ' ||
             to_char(v_at at time zone v_tz, 'Dy HH24:MI') || '.');

  elsif p_action = 'cancel' then
    perform set_booking_status(v_id, 'cancelled');
    return json_build_object('ok', true,
      'say', 'Cancelled ' || v_name || '. The slot is free, and anyone on the '
             'waitlist has been told.');

  elsif p_action = 'no_show' then
    perform set_booking_status(v_id, 'no_show');
    return json_build_object('ok', true,
      'say', 'Marked ' || v_name || ' as a no-show.');

  elsif p_action = 'done' then
    perform set_booking_status(v_id, 'completed');
    return json_build_object('ok', true,
      'say', 'Marked ' || v_name || ' as seen.');

  elsif p_action = 'invoice' then
    perform invoice_for_booking(v_id);
    return json_build_object('ok', true,
      'say', 'Invoice raised for ' || v_name || '. It is in Finance.');

  elsif p_action = 'move' then
    if p_when is null then
      return json_build_object('ok', false, 'reason', 'no_time',
        'say', 'What time should I move it to?');
    end if;
    -- reuse the customer path, so the same hours and availability rules apply
    return (reschedule_by_token(v_token, p_when)::jsonb
           || jsonb_build_object('moved', v_name))::json;
  end if;

  return json_build_object('ok', false, 'reason', 'unknown_action');
end; $function$;

CREATE OR REPLACE FUNCTION public.portal_request(p_slug text, p_contact text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tenant uuid; v_customer uuid; v_code text; v_contact text;
  v_recent int; v_digits text; v_business text;
begin
  select id, name into v_tenant, v_business from tenants where slug = p_slug;
  if v_tenant is null then
    return json_build_object('ok', true, 'sent', true);   -- reveal nothing
  end if;

  v_contact := lower(trim(coalesce(p_contact, '')));
  if length(v_contact) < 5 then
    return json_build_object('ok', false, 'reason', 'bad_contact');
  end if;

  -- Don't let this be used as a doorbell. The answer is the usual one: codes
  -- are only recorded for real customers, so saying "too many" told a stranger
  -- that the person they were asking about is a patient here.
  select count(*) into v_recent from portal_codes
   where tenant_id = v_tenant and contact = v_contact
     and created_at > now() - interval '15 minutes';
  if v_recent >= 3 then
    return json_build_object('ok', true, 'sent', true);
  end if;

  -- An address is matched as an address and a number as a number. The code goes
  -- to whatever was typed, so an address must be one we already hold.
  if v_contact not like '%@%' then
    v_digits := nullif(regexp_replace(v_contact, '[^0-9]', '', 'g'), '');
  end if;

  select c.id into v_customer
  from customers c
  where c.tenant_id = v_tenant
    and (lower(trim(coalesce(c.email, ''))) = v_contact
      or (v_digits is not null and length(v_digits) >= 7
          and right(regexp_replace(coalesce(c.phone,''), '[^0-9]', '', 'g'), 8)
              = right(v_digits, 8)))
  order by c.last_seen_at desc limit 1;

  if v_customer is null then
    return json_build_object('ok', true, 'sent', true);   -- same answer either way
  end if;

  v_code := lpad(floor(random() * 1000000)::text, 6, '0');

  insert into portal_codes (tenant_id, customer_id, contact, code, expires_at)
  values (v_tenant, v_customer, v_contact, v_code, now() + interval '15 minutes');

  -- send it, if we have somewhere to send it
  if v_contact like '%@%' then
    insert into outbox (tenant_id, customer_id, source, to_address, subject, body, send_after)
    values (v_tenant, v_customer, 'portal_code_' || v_code, v_contact,
            'Your code for ' || v_business,
            'Your code is ' || v_code || E'\n\n' ||
            'It works for the next 15 minutes. If you did not ask for it, ignore this.',
            now());
  end if;

  return json_build_object('ok', true, 'sent', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.set_staff(p_id uuid, p_role text, p_status text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v record;
begin
  update staff set
    role   = coalesce(nullif(p_role,''), role),
    status = coalesce(nullif(p_status,''), status)
  where id = p_id
  returning tenant_id, lower(trim(email)) as email, role, status into v;
  if not found then return json_build_object('ok',false,'reason','unknown_staff'); end if;

  if v.email is not null and v.tenant_id is not null
     and not exists (select 1 from tenants t
                      where t.id = v.tenant_id and lower(trim(t.email)) = v.email) then
    if v.status = 'active' then
      update memberships m set role = v.role from auth.users u
       where u.id = m.user_id and m.tenant_id = v.tenant_id and lower(trim(u.email)) = v.email;
    else
      delete from memberships m using auth.users u
       where u.id = m.user_id and m.tenant_id = v.tenant_id and lower(trim(u.email)) = v.email;
    end if;
  end if;
  return json_build_object('ok',true);
end; $function$;

CREATE OR REPLACE FUNCTION public.set_automation(p_slug text, p_role text, p_payload json)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tenant uuid;
begin
  if not guard(p_role, 'marketing') then
    return json_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  perform ensure_automations(v_tenant);

  update automations set
    is_on        = coalesce((p_payload->>'is_on')::boolean, is_on),
    -- a year either way
    offset_hours = coalesce(least(greatest(nullif(p_payload->>'offset_hours','')::numeric,
                                           -8760), 8760)::int, offset_hours),
    body         = coalesce(nullif(trim(p_payload->>'body'),''), body),
    channel      = coalesce(nullif(p_payload->>'channel',''), channel)
  where tenant_id = v_tenant and kind = p_payload->>'kind';

  if not found then return json_build_object('ok',false,'reason','unknown_automation'); end if;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.is_domain_allowed(p_slug text, p_origin text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tenant_id     uuid;
  v_tenant_status text;
  v_host          text;
begin
  select id, status into v_tenant_id, v_tenant_status
  from tenants where slug = p_slug;

  if v_tenant_id is null then
    return false;                         -- unknown tenant
  end if;

  -- No Origin at all (curl, server-to-server, your own tests).
  -- Allowed only for trial tenants.
  if p_origin is null or length(trim(p_origin)) = 0 then
    return v_tenant_status = 'trial';
  end if;

  -- normalise: https://WWW.Site.com:443/path  ->  site.com
  v_host := lower(p_origin);
  v_host := regexp_replace(v_host, '^https?://', '');
  v_host := split_part(v_host, '/', 1);
  v_host := split_part(v_host, ':', 1);
  v_host := regexp_replace(v_host, '^www\.', '');

  -- our own hosts
  if v_host = 'automology.ai'
     or v_host like '%.automology.ai'
     or v_host = 'reportclinics.vercel.app' then
    return true;
  end if;

  -- development hosts: trial tenants only
  if v_tenant_status = 'trial'
     and (v_host = 'localhost'
          or v_host like '%.vercel.app'
          or v_host = '127.0.0.1') then
    return true;
  end if;

  -- the actual whitelist check
  return exists (
    select 1 from tenant_domains d
    where d.tenant_id = v_tenant_id
      and d.status = 'active'
      and (d.domain = v_host                      -- exact match
           or v_host like '%.' || d.domain)       -- subdomain: booking.site.com
  );
end;
$function$;

-- The server's key only. Nothing in the browser calls any of these.
revoke execute on function
  public.chat_bookings(uuid, uuid),
  public.cancel_in_chat(text, uuid, text, text),
  public.reschedule_in_chat(text, uuid, text, text),
  public.today_briefing(text, integer),
  public.owner_action(text, text, text, integer, text, integer),
  public.portal_request(text, text),
  public.set_staff(uuid, text, text),
  public.set_automation(text, text, json),
  public.is_domain_allowed(text, text)
  from public, anon, authenticated;
grant execute on function
  public.chat_bookings(uuid, uuid),
  public.cancel_in_chat(text, uuid, text, text),
  public.reschedule_in_chat(text, uuid, text, text),
  public.today_briefing(text, integer),
  public.owner_action(text, text, text, integer, text, integer),
  public.portal_request(text, text),
  public.set_staff(uuid, text, text),
  public.set_automation(text, text, json),
  public.is_domain_allowed(text, text)
  to service_role;

-- CHECK
--   select smoke_test();                            -- 9 of 9
--   select today_briefing('damai-clinic') ->> 'ok'; -- true
