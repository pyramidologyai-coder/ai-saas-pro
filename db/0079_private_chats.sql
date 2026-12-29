-- 0079 — the dashboard's chats are the customers' chats.
--
-- dashboard_data lists conversations for the chats page and conversation_thread
-- opens one. Both now leave out conversations with an internal agent (HR,
-- payroll, finance, owner insights), as the inbox does since 0064. Those belong
-- to the person who had them, on the staff page or in the owner's own window,
-- and the chats page is open to everybody who works there.
--
-- dashboard_data is the live version, which shows the price a visit was booked
-- at; 0034 has the one before that. conversation_thread is 0064's. Safe to run twice.

create or replace function dashboard_data(p_slug text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant_id uuid; v_result json;
begin
  select id into v_tenant_id from tenants where slug = p_slug;
  if v_tenant_id is null then return json_build_object('ok',false,'reason','unknown_tenant'); end if;

  select json_build_object(
    'ok', true,
    'business', (select json_build_object('name',name,'slug',slug,'timezone',timezone,
        'wallet',wallet_balance_usd,'color',brand_color,
        'agent',(select persona_name from ai_employees
                  where tenant_id = v_tenant_id and status='active'
                  order by is_primary desc limit 1))
      from tenants where id = v_tenant_id),
    'stats', (select json_build_object(
        'conversations',(select count(*) from conversations where tenant_id = v_tenant_id),
        'messages',(select count(*) from messages where tenant_id = v_tenant_id),
        'bookings',(select count(*) from bookings where tenant_id = v_tenant_id
                     and status in ('pending','confirmed')),
        'open_escalations',(select count(*) from escalations where tenant_id = v_tenant_id
                             and status='open'),
        'total_cost',(select coalesce(sum(actual_execution_cost),0)
                        from ai_decision_log where tenant_id = v_tenant_id))),
    'conversations', (select coalesce(json_agg(c order by c.last_at desc),'[]'::json) from (
        select conv.id, coalesce(cust.name,'Visitor') as customer, conv.status,
               conv.message_count, conv.ai_cost_usd as cost,
               greatest(conv.created_at, coalesce((select max(created_at) from messages m
                 where m.conversation_id = conv.id), conv.created_at)) as last_at,
               (select body from messages m where m.conversation_id = conv.id
                 order by created_at desc limit 1) as last_message
        from conversations conv
        left join customers cust on cust.id = conv.customer_id
        left join ai_employees ag on ag.id = conv.ai_employee_id
        where conv.tenant_id = v_tenant_id
          and (ag.id is null or ag.audience = 'public')
        order by last_at desc limit 25) c),
    'bookings', (select coalesce(json_agg(b order by b.scheduled_at),'[]'::json) from (
        select bk.id, bk.status, bk.scheduled_at,
               to_char(bk.scheduled_at at time zone
                 coalesce((select timezone from tenants where id = v_tenant_id),
                          'Asia/Kuala_Lumpur'), 'Dy DD Mon, HH24:MI') as local_time,
               it.name as service, coalesce(bk.price_local, it.price_local) as price, coalesce(bk.currency_code, it.currency_code) as currency,
               coalesce(cu.name,'Visitor') as customer,
               coalesce(bk.contact_phone, cu.phone) as phone,
               bk.reason, bk.is_first_visit as first_visit
        from bookings bk
        left join items it on it.id = bk.item_id
        left join customers cu on cu.id = bk.customer_id
        where bk.tenant_id = v_tenant_id and bk.status in ('pending','confirmed')
        order by bk.scheduled_at limit 25) b),
    'escalations', (select coalesce(json_agg(e order by e.created_at desc),'[]'::json) from (
        select es.id, es.reason, es.trigger_source, es.status, es.created_at,
               coalesce(cu.name,'Visitor') as customer
        from escalations es
        left join conversations cv on cv.id = es.conversation_id
        left join customers cu on cu.id = cv.customer_id
        where es.tenant_id = v_tenant_id
        order by es.created_at desc limit 25) e),
    'items', (select coalesce(json_agg(i order by i.price nulls last),'[]'::json) from (
        select id, name, description, price_local as price, currency_code as currency,
               duration_minutes, is_bookable, is_active
        from items where tenant_id = v_tenant_id and is_active
        order by price_local nulls last) i)
  ) into v_result;

  return v_result;
end; $$;

create or replace function conversation_thread(p_conversation_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select case when exists (
    select 1 from conversations c join ai_employees a on a.id = c.ai_employee_id
     where c.id = p_conversation_id and a.audience <> 'public'
  ) then json_build_object('ok', false, 'reason', 'not_found')
  else json_build_object(
    'ok', true,
    'customer', (select coalesce(cu.name, 'Visitor')
                   from conversations cv
                   left join customers cu on cu.id = cv.customer_id
                  where cv.id = p_conversation_id),
    'status', (select status from conversations where id = p_conversation_id),
    'cost', (select ai_cost_usd from conversations where id = p_conversation_id),
    'channel', (select channel from conversations where id = p_conversation_id),
    'held', (select coalesce(human_until > now(), false) from conversations where id = p_conversation_id),
    'human_until', (select to_char(human_until at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'), 'HH24:MI')
                      from conversations c join tenants t on t.id = c.tenant_id
                     where c.id = p_conversation_id and c.human_until > now()),
    'agent', (select a.persona_name from conversations c join ai_employees a on a.id = c.ai_employee_id
               where c.id = p_conversation_id),
    'messages', (
      select coalesce(json_agg(m order by m.created_at), '[]'::json)
      from (
        select id, sender_type, body, created_at,
               to_char(created_at at time zone
                 coalesce((select t.timezone from conversations c
                            join tenants t on t.id = c.tenant_id
                           where c.id = p_conversation_id), 'Asia/Kuala_Lumpur'),
                 'DD Mon HH24:MI') as at
        from messages
        where conversation_id = p_conversation_id
        order by created_at desc
        limit 200
      ) m
    )
  ) end;
$$;

revoke all on function public.dashboard_data(text) from public, anon, authenticated;
revoke all on function public.conversation_thread(uuid) from public, anon, authenticated;
grant execute on function public.dashboard_data(text) to service_role;
grant execute on function public.conversation_thread(uuid) to service_role;
