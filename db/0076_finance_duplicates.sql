-- 0076 · Finance: the same claim or expense twice is one, not two.
--
-- Found on the preview on 29 Dec 2026. A member of staff asked to claim 85 for
-- a Grab ride; the agent filed it, then on her next message ("yes please, it
-- was travel") filed it again. Two identical claims, one email each, and the
-- second would have been paid with the first.
--
-- The model repeating a tag is not something a prompt can rule out, so the
-- database decides: the same amount, category and day from the same person
-- (or, for an expense, the same business) within ten minutes is the one
-- already filed. It returns that row marked duplicate, and the route says it
-- was already sent. A second real claim for the same sum on the same day is
-- still possible ten minutes later, or with a different category.

create or replace function finance_record_expense(p_slug text, p_payload json, p_actor text)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_amount numeric; v_date date; v_row expenses;
begin
  select id into v_tenant from tenants where slug = p_slug;
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'unknown_tenant'); end if;
  begin v_amount := round((p_payload->>'amount')::numeric, 2);
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;
  v_date := finance_date(v_tenant, p_payload->>'date');
  if v_date is null then return json_build_object('ok', false, 'reason', 'bad_date'); end if;

  select * into v_row from expenses
   where tenant_id = v_tenant and kind = 'expense' and amount = v_amount and spent_on = v_date
     and category = finance_category(p_payload->>'category') and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if v_row.id is not null then
    return json_build_object('ok', true, 'duplicate', true, 'amount', v_row.amount, 'category', v_row.category,
      'supplier', v_row.supplier, 'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
  end if;

  insert into expenses (tenant_id, kind, spent_on, category, supplier, amount, note, status, created_by)
  values (v_tenant, 'expense', v_date, finance_category(p_payload->>'category'),
          nullif(left(trim(coalesce(p_payload->>'supplier', '')), 80), ''), v_amount,
          nullif(left(trim(coalesce(p_payload->>'note', '')), 200), ''), 'recorded', left(p_actor, 80))
  returning * into v_row;
  return json_build_object('ok', true, 'amount', v_row.amount, 'category', v_row.category,
    'supplier', v_row.supplier, 'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
end $$;

create or replace function file_claim(p_staff_id uuid, p_payload json)
returns json language plpgsql security definer set search_path = public as $$
declare v_tenant uuid; v_name text; v_amount numeric; v_date date; v_row expenses;
begin
  select tenant_id, name into v_tenant, v_name from staff where id = p_staff_id and status = 'active';
  if v_tenant is null then return json_build_object('ok', false, 'reason', 'no_staff'); end if;
  begin v_amount := round((p_payload->>'amount')::numeric, 2);
  exception when others then v_amount := null; end;
  if v_amount is null or v_amount <= 0 or v_amount > 1000000 then
    return json_build_object('ok', false, 'reason', 'bad_amount');
  end if;
  v_date := finance_date(v_tenant, p_payload->>'date');
  if v_date is null then return json_build_object('ok', false, 'reason', 'bad_date'); end if;

  select * into v_row from expenses
   where staff_id = p_staff_id and kind = 'claim' and amount = v_amount and spent_on = v_date
     and category = finance_category(p_payload->>'category') and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if v_row.id is not null then
    return json_build_object('ok', true, 'duplicate', true, 'amount', v_row.amount, 'category', v_row.category,
      'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
  end if;

  insert into expenses (tenant_id, staff_id, kind, spent_on, category, amount, note, status, created_by)
  values (v_tenant, p_staff_id, 'claim', v_date, finance_category(p_payload->>'category'), v_amount,
          nullif(left(trim(coalesce(p_payload->>'note', '')), 200), ''), 'pending', 's.' || p_staff_id)
  returning * into v_row;

  insert into outbox (tenant_id, booking_id, source, to_address, subject, body, send_after)
  select v_tenant, null, 'expense_claim', e,
    'Expense claim: ' || v_name,
    v_name || ' has claimed MYR ' || to_char(v_row.amount, 'FM999G999G990D00') || ' for ' || v_row.category ||
    ', spent ' || to_char(v_row.spent_on, 'DD Mon YYYY') || '.' ||
    coalesce(E'\nNote: ' || v_row.note, '') || E'\n' ||
    'Ask your finance assistant to approve or decline it.',
    now()
  from (
    select s.email as e from staff s
     where s.tenant_id = v_tenant and s.role in ('owner', 'manager')
       and s.status = 'active' and s.email is not null
    union
    select t.email from tenants t
     where t.id = v_tenant and t.email is not null and t.email not like '%.local'
  ) x where e is not null
  on conflict do nothing;

  return json_build_object('ok', true, 'amount', v_row.amount, 'category', v_row.category,
    'date', to_char(v_row.spent_on, 'DD Mon YYYY'));
end $$;

-- CHECK: a repeated claim and a repeated expense each leave one row. Undone.
do $$
declare r json; v_farah uuid; n int;
begin
  select s.id into v_farah from staff s join tenants t on t.id = s.tenant_id where t.slug = 'damai-clinic' and s.name = 'Farah';
  if v_farah is null then return; end if;
  perform file_claim(v_farah, json_build_object('amount', 12.30, 'category', 'meals'));
  r := file_claim(v_farah, json_build_object('amount', '12.30', 'category', 'Meals'));
  if not coalesce((r->>'duplicate')::boolean, false) then raise exception '0076: repeat claim filed: %', r; end if;
  perform finance_record_expense('damai-clinic', json_build_object('amount', 99, 'category', 'rent'), '0076');
  r := finance_record_expense('damai-clinic', json_build_object('amount', 99, 'category', 'rent'), '0076');
  if not coalesce((r->>'duplicate')::boolean, false) then raise exception '0076: repeat expense recorded: %', r; end if;
  select count(*) into n from expenses e join tenants t on t.id = e.tenant_id
   where t.slug = 'damai-clinic' and ((e.amount = 12.30 and e.category = 'meals') or (e.amount = 99 and e.category = 'rent'))
     and e.created_at > now() - interval '1 minute';
  if n <> 2 then raise exception '0076: % rows, expected 2', n; end if;
  raise exception using errcode = 'P0076', message = 'probe done';
exception when sqlstate 'P0076' then null;
end $$;
