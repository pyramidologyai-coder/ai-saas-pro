-- 0047 — A booking keeps the price it was made at; invoices are dated locally.
--
-- 1. THE PRICE. Bookings stored only item_id, and everything that showed or
--    charged a booking's price read items.price_local, the price as it is now.
--    So a price change rewrote every existing booking. Found in an end-to-end
--    test on 6 Dec 2026: a customer was quoted and booked at RM 80, the owner
--    then changed the price to RM 95, and the owner's diary, the customer's own
--    /b/ page and the invoice raised from the booking all said RM 95. The
--    customer agreed to 80; an invoice for 95 is a dispute at the front desk.
--
--    Now the booking carries price_local and currency_code, filled from the
--    item by a BEFORE INSERT trigger at the moment it is made. That way neither
--    create_booking overload needs touching, and any future insert path is
--    covered too. Existing bookings are backfilled from today's prices, which
--    is the best that can be known about them.
--
--    The readers of a BOOKING's price (not the price list, which must stay
--    live) now prefer the booked price and fall back to the item's. Six
--    functions, one line each. They are patched in place rather than
--    redefined in full here: each was last defined in a different file, and
--    copying eight long functions to change one line apiece is how a stray
--    difference gets in. Every substitution must match exactly the number of
--    times expected, or the whole migration stops, so a function that has
--    changed shape since cannot be patched blindly.
--
-- 2. THE DATE. invoices.issued_on defaulted to current_date, which is the UTC
--    date. Between midnight and 8am in Kuala Lumpur that is yesterday. The
--    default is replaced by a trigger that uses the business's own timezone.
--    (A NOT NULL column with no default is fine here: BEFORE triggers run
--    before the constraint is checked.)
--
-- Idempotent: re-running finds nothing left to substitute and skips.

alter table bookings
  add column if not exists price_local numeric(12,2),
  add column if not exists currency_code char(3);

create or replace function booking_price_snapshot() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.price_local is null and new.item_id is not null then
    select i.price_local, i.currency_code into new.price_local, new.currency_code
    from items i where i.id = new.item_id;
  end if;
  return new;
end $$;

drop trigger if exists booking_price_snapshot_trg on bookings;
create trigger booking_price_snapshot_trg
  before insert on bookings
  for each row execute function booking_price_snapshot();

update bookings b
   set price_local = i.price_local, currency_code = i.currency_code
  from items i
 where i.id = b.item_id and b.price_local is null and b.currency_code is null;

create or replace function invoice_issued_locally() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.issued_on is null then
    select (now() at time zone coalesce(t.timezone, 'Asia/Kuala_Lumpur'))::date
      into new.issued_on
      from tenants t where t.id = new.tenant_id;
    new.issued_on := coalesce(new.issued_on, (now() at time zone 'Asia/Kuala_Lumpur')::date);
  end if;
  return new;
end $$;

alter table invoices alter column issued_on drop default;
drop trigger if exists invoice_issued_locally_trg on invoices;
create trigger invoice_issued_locally_trg
  before insert on invoices
  for each row execute function invoice_issued_locally();

do $patch$
declare
  r record;
  v_def text;
  v_n int;
begin
  for r in
    select * from (values
      ('ask_business(text,text,integer)',
       'sum(i.price_local)',
       'sum(coalesce(b.price_local, i.price_local))', 2),
      ('today_briefing(text,integer)',
       'sum(i.price_local)',
       'sum(coalesce(b.price_local, i.price_local))', 1),
      ('booking_by_token(text)',
       'i.price_local as price, i.currency_code as currency',
       'coalesce(b.price_local, i.price_local) as price, coalesce(b.currency_code, i.currency_code) as currency', 1),
      ('dashboard_data(text)',
       'it.price_local as price, it.currency_code as currency',
       'coalesce(bk.price_local, it.price_local) as price, coalesce(bk.currency_code, it.currency_code) as currency', 1),
      ('invoice_for_booking(uuid)',
       'coalesce(i.price_local,0), coalesce(i.currency_code,''MYR'')',
       'coalesce(b.price_local, i.price_local, 0), coalesce(b.currency_code, i.currency_code, ''MYR'')', 1),
      ('portal_data(text)',
       '''price'', i.price_local, ''currency'', i.currency_code',
       '''price'', coalesce(b.price_local, i.price_local), ''currency'', coalesce(b.currency_code, i.currency_code)', 1),
      ('queue_booking_alert(uuid)',
       'i.price_local as price, i.currency_code as cur',
       'coalesce(b.price_local, i.price_local) as price, coalesce(b.currency_code, i.currency_code) as cur', 1)
    ) as t(sig, find, repl, expect)
  loop
    v_def := pg_get_functiondef(r.sig::regprocedure);
    -- Already patched on an earlier run: nothing to do.
    if position(r.repl in v_def) > 0 and position(r.find in replace(v_def, r.repl, '')) = 0 then
      continue;
    end if;
    v_n := (length(v_def) - length(replace(v_def, r.find, ''))) / length(r.find);
    if v_n <> r.expect then
      raise exception '0047: % has % occurrence(s) of "%", expected %. Not patched.',
        r.sig, v_n, r.find, r.expect;
    end if;
    execute replace(v_def, r.find, r.repl);
  end loop;
end
$patch$;
