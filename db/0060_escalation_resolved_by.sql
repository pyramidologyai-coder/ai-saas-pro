-- 0060 — the missing escalations.resolved_by column.
--
-- resolve_escalation() (0014) sets resolved_by, but no migration ever added the
-- column, so the function has failed with "column resolved_by of relation
-- escalations does not exist" on every call since it was written. It is what
-- the dashboard's "Mark handled" button in Chats calls, through guarded_action,
-- so no escalation could be closed. Found on 27 Dec 2026 while closing test
-- escalations from golden block F: not one row in the live table had ever been
-- resolved.
--
-- plpgsql checks column names when a statement first runs, not when the
-- function is created, which is why 0014 applied cleanly and verify_schema()
-- reports nothing: the function exists, it just cannot run. The same trap as a
-- function used before it is defined.
--
-- The column is added rather than the assignment removed: the function already
-- passes who resolved it ('owner' by default), and the chats page will want to
-- show it.

alter table public.escalations
  add column if not exists resolved_by text;

-- Prove the function now runs, inside this transaction, against a throwaway
-- escalation on the first conversation found. The raise at the end undoes the
-- probe's own row whatever happens; a failure here rolls the whole file back.
do $$
declare v_conv uuid; v_tenant uuid; v_id uuid; r json;
begin
  select id, tenant_id into v_conv, v_tenant from conversations limit 1;
  if v_conv is null then return; end if;

  begin
    insert into escalations (tenant_id, conversation_id, reason, trigger_source, status)
    values (v_tenant, v_conv, '0060 probe', 'migration', 'open')
    returning id into v_id;

    r := resolve_escalation(v_id, 'migration');
    if not coalesce((r->>'ok')::boolean, false) then
      raise exception '0060: resolve_escalation still fails: %', r;
    end if;
    if not exists (select 1 from escalations
                    where id = v_id and status = 'resolved' and resolved_by = 'migration') then
      raise exception '0060: resolve_escalation returned ok but did not resolve';
    end if;

    raise exception using errcode = 'P0042', message = 'undo probe';
  exception when sqlstate 'P0042' then
    null;  -- probe rolled back to the block's savepoint; nothing persists
  end;
end $$;

-- CHECK
--   select column_name from information_schema.columns
--    where table_name = 'escalations' and column_name = 'resolved_by';   -- 1 row
--   Then in the dashboard: Chats, an open escalation, "Mark handled".
