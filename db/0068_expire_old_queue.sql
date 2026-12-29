-- ============================================================================
-- 0068_expire_old_queue.sql — clear the messages that waited while the worker
-- was off. CHANGES EXISTING ROWS. Run by hand, once, just before switching the
-- worker on. Not part of the numbered set: nothing else depends on it.
--
-- On 29 Dec 2026 the queue held 20 rows, all pending, all for damai-clinic, all
-- written on 27 Dec by test bookings that have since been cancelled: 10 "new
-- booking" alerts and 10 "cancelled" alerts to the owner. None is to a customer.
-- Sent now they would be 20 emails about appointments that do not exist.
--
-- 'cancelled' rather than deleted, so there is still a record of what was not
-- sent and why.
-- ============================================================================

-- 1 · Look first. This changes nothing.
select t.slug, o.source, o.status, count(*), min(o.send_after), max(o.send_after)
  from outbox o join tenants t on t.id = o.tenant_id
 where o.status in ('pending', 'claimed')
 group by 1, 2, 3 order by 1, 2;

-- 2 · Then this. Anything queued in the last hour is left alone.
update outbox
   set status = 'cancelled',
       error = 'expired: waited while the worker was off'
 where status = 'pending'
   and send_after < now() - interval '1 hour';
