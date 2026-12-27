-- 0062 — open_times(): the diary's free start times, for the chat agent.
--
-- The agent never saw the diary. Asked "what do you have on Thursday?" it could
-- only guess, and when a booking failed the customer was told "That slot has
-- just been taken, sorry. Would another time work?" and left to guess again
-- (golden #14, 27 Dec 2026). The chat route now calls this twice:
--
--   * every message to a public agent: the next few open days, folded into
--     ranges and added to the system prompt, so the agent can offer real times;
--   * after create_booking refuses a time: the nearest free times after the one
--     asked for, which the server adds to its reply.
--
-- open_slots() (0030) already walks a day in 30-minute steps, but it is keyed
-- on a booking's manage token, for the reschedule page. This is the same walk,
-- keyed on the business, across several days.
--
-- What counts as free. With practitioners set up, free_resources() decides,
-- exactly as create_booking does. Without them (every business on 27 Dec 2026)
-- the only guard in create_booking is a unique index on the exact start time,
-- so 10:00 and 10:10 can both be booked although they overlap. This function
-- is stricter: a time is free only if the service would not overlap a pending
-- or confirmed booking. It should never offer a time that clashes, even where
-- create_booking would have accepted it.
--
-- A slot must also fit before closing (create_booking only checks the start)
-- and be at least 30 minutes away, so the agent does not offer a time that has
-- passed by the time the customer says yes.

create or replace function public.open_times(
  p_tenant_slug text,
  p_service     text default null,
  p_from        text default null,  -- local time, e.g. '2026-12-31T10:00'; default now
  p_days        int  default 3      -- how many open days to return, at most 7
)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c_step constant int := 30;
  c_lead constant interval := interval '30 minutes';
  v_tenant uuid; v_tz text; v_hours jsonb; v_has_res boolean;
  v_item_id uuid; v_item_name text; v_minutes int; v_from timestamp;
  v_date date; v_day jsonb; v_open int; v_close int;
  v_slot timestamp; v_at timestamptz; v_slots text[];
  v_days json[] := '{}'; v_found int := 0; v_looked int := 0;
begin
  select id, coalesce(timezone, 'Asia/Kuala_Lumpur'), opening_hours
    into v_tenant, v_tz, v_hours
  from tenants where slug = p_tenant_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  if v_hours is null then
    return json_build_object('ok', true, 'days', '[]'::json, 'no_hours', true);
  end if;

  -- Same matching as create_booking, so the duration is the one it will use.
  if nullif(trim(coalesce(p_service, '')), '') is not null then
    select id, name, duration_minutes into v_item_id, v_item_name, v_minutes
      from items
     where tenant_id = v_tenant and is_active and is_bookable
       and lower(name) = lower(trim(p_service)) limit 1;
    if v_item_id is null then
      select id, name, duration_minutes into v_item_id, v_item_name, v_minutes
        from items
       where tenant_id = v_tenant and is_active and is_bookable
         and lower(name) like '%' || lower(trim(p_service)) || '%' limit 1;
    end if;
  end if;
  v_minutes := coalesce(v_minutes, 30);

  v_from := (now() at time zone v_tz)::timestamp;
  if p_from is not null then
    begin
      v_from := greatest(v_from, p_from::timestamp);
    exception when others then
      null;  -- an unreadable time is treated as "from now"
    end;
  end if;

  select exists (select 1 from resources where tenant_id = v_tenant and is_active)
    into v_has_res;

  v_date := v_from::date;
  while v_found < greatest(1, least(coalesce(p_days, 3), 7)) and v_looked < 14 loop
    v_day := v_hours -> (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from v_date)::int + 1];

    if v_day is not null and v_day <> 'null'::jsonb then
      v_open  := split_part(v_day->>0, ':', 1)::int * 60 + split_part(v_day->>0, ':', 2)::int;
      v_close := split_part(v_day->>1, ':', 1)::int * 60 + split_part(v_day->>1, ':', 2)::int;
      v_slots := '{}';

      while v_open + v_minutes <= v_close loop
        v_slot := v_date + make_interval(mins => v_open);
        v_at := v_slot at time zone v_tz;

        if v_slot >= v_from and v_at > now() + c_lead then
          if (v_has_res
                and json_array_length(free_resources(v_tenant, v_at, v_item_id, v_minutes)) > 0)
             or (not v_has_res and not exists (
                   select 1 from bookings b
                    where b.tenant_id = v_tenant
                      and b.status in ('pending', 'confirmed')
                      and b.scheduled_at < v_at + make_interval(mins => v_minutes)
                      and v_at < b.scheduled_at + make_interval(mins => coalesce(b.duration_minutes, 30))))
          then
            v_slots := array_append(v_slots, to_char(v_slot, 'HH24:MI'));
          end if;
        end if;

        v_open := v_open + c_step;
      end loop;

      if coalesce(array_length(v_slots, 1), 0) > 0 then
        v_days := array_append(v_days, json_build_object(
          'date',  to_char(v_date, 'YYYY-MM-DD'),
          'label', to_char(v_date, 'Dy DD Mon'),
          'slots', to_json(v_slots)));
        v_found := v_found + 1;
      end if;
    end if;

    v_date := v_date + 1;
    v_looked := v_looked + 1;
  end loop;

  return json_build_object(
    'ok', true,
    'service', v_item_name,
    'minutes', v_minutes,
    'days', coalesce(array_to_json(v_days), '[]'::json));
end;
$$;

revoke execute on function open_times(text, text, text, int) from public, anon, authenticated;
grant  execute on function open_times(text, text, text, int) to service_role;

-- Prove it runs and agrees with the diary, inside this transaction: a booking
-- at the first time it offers must make that time disappear from the next
-- answer. The probe row is undone whatever happens; a failure rolls the whole
-- file back.
do $$
declare v_slug text; v_first json; v_day text; v_time text; v_after json; v_conv uuid; v_cust uuid; v_tenant uuid;
begin
  select t.slug, t.id into v_slug, v_tenant
    from tenants t
   where t.opening_hours is not null
     and exists (select 1 from items i where i.tenant_id = t.id and i.is_active and i.is_bookable)
     and exists (select 1 from conversations c where c.tenant_id = t.id)
   limit 1;
  if v_slug is null then return; end if;

  v_first := open_times(v_slug, null, null, 3);
  if not coalesce((v_first->>'ok')::boolean, false) then
    raise exception '0062: open_times failed: %', v_first;
  end if;
  if json_array_length(v_first->'days') = 0 then
    raise exception '0062: open_times found no free time in 14 days for %', v_slug;
  end if;

  v_day  := v_first->'days'->0->>'date';
  v_time := v_first->'days'->0->'slots'->>0;

  begin
    select id, customer_id into v_conv, v_cust from conversations where tenant_id = v_tenant limit 1;
    insert into bookings (tenant_id, customer_id, conversation_id, status, scheduled_at, duration_minutes, notes)
    values (v_tenant, v_cust, v_conv, 'pending',
            ((v_day || ' ' || v_time)::timestamp at time zone
              (select coalesce(timezone, 'Asia/Kuala_Lumpur') from tenants where id = v_tenant)),
            30, '0062 probe');

    v_after := open_times(v_slug, null, v_day || 'T00:00', 1);
    if exists (select 1 from json_array_elements_text(v_after->'days'->0->'slots') s where s = v_time)
       and v_after->'days'->0->>'date' = v_day then
      raise exception '0062: % % still offered after it was booked', v_day, v_time;
    end if;

    raise exception using errcode = 'P0062', message = 'undo probe';
  exception when sqlstate 'P0062' then
    null;
  end;
end $$;

-- CHECK
--   select open_times('damai-clinic');
--   select open_times('damai-clinic', 'General consultation', '2026-12-31T10:00', 1);
