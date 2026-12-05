-- 0050 — The public page names the business's main public agent, never an
-- internal one.
--
-- get_widget_config joined ai_employees on tenant and status alone and took
-- the first row back. With one agent that was always right, so nobody saw it.
-- With several, the row was whichever Postgres happened to return. Found on
-- 6 Dec 2026: Damai's public page said "Chat with Hana", and Hana is Damai's
-- internal HR agent, added the day before. Customers were shown the name of a
-- staff-only agent, while the greeting and the chat itself still came from
-- Nadia, the real receptionist. "A public agent may never hand over to an
-- internal one" is enforced in the database; this was the same boundary
-- leaking through the page instead.
--
-- The agent is now picked the way the chat route picks it: public only, the
-- primary first, then the oldest, so the name on the page is the agent the
-- customer actually talks to.
--
-- Patched in place with an exact-match substitution, as in 0047 and 0048: it
-- must match once or the migration stops. Idempotent.

do $patch$
declare
  v_def text;
  v_find text := '  left join ai_employees e
    on e.tenant_id = t.id and e.status = ''active''
';
  v_repl text := '  -- Public only, primary first (0050). A plain join took any active agent,
  -- which put an internal agent''s name on the customer''s page.
  left join lateral (
    select * from ai_employees x
    where x.tenant_id = t.id and x.status = ''active'' and x.audience = ''public''
    order by x.is_primary desc, x.created_at
    limit 1
  ) e on true
';
  v_n int;
begin
  -- Definitions read back from the catalogue carry \r on this project.
  v_def := replace(pg_get_functiondef('get_widget_config(text)'::regprocedure), E'\r', '');
  if position(v_repl in v_def) > 0 then
    return;                                       -- already patched
  end if;
  v_n := (length(v_def) - length(replace(v_def, v_find, ''))) / length(v_find);
  if v_n <> 1 then
    raise exception '0050: get_widget_config has % occurrence(s) of the agent join, expected 1. Not patched.', v_n;
  end if;
  execute replace(v_def, v_find, v_repl);
end
$patch$;
