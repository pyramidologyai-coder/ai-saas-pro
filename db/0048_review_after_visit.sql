-- 0048 — A review can only be left for a visit that has happened.
--
-- The review link is the booking's manage token, which the customer has from
-- the moment they book. leave_review accepted a score at any time, so a visit
-- could be rated before it happened, or after it was cancelled, and the page
-- answered "We're glad it went well". Found in an end-to-end test on
-- 6 Dec 2026: five stars accepted for an appointment the next day. A rating
-- anyone can leave in advance tells the business nothing.
--
-- review_by_token now answers not_yet (with the business's name and colour,
-- so the page can still be branded) or cancelled, and leave_review refuses
-- both. The check is here rather than in the page because the API can be
-- called without the page.
--
-- Patched in place with exact-match substitutions, as in 0047: each must match
-- once or the migration stops. Idempotent.

do $patch$
declare
  r record;
  v_def text;
  v_n int;
begin
  for r in
    select * from (values
      ('leave_review(text,integer,text)',
       'select b.id, b.tenant_id, b.customer_id, b.resource_id, b.conversation_id,',
       'select b.id, b.tenant_id, b.customer_id, b.resource_id, b.conversation_id, b.scheduled_at, b.status,'),
      ('leave_review(text,integer,text)',
       'if not found then return json_build_object(''ok'', false, ''reason'', ''not_found''); end if;',
       'if not found then return json_build_object(''ok'', false, ''reason'', ''not_found''); end if;
  -- Only a visit that happened can be rated (0048).
  if v.status = ''cancelled'' then return json_build_object(''ok'', false, ''reason'', ''cancelled''); end if;
  if v.scheduled_at > now() then return json_build_object(''ok'', false, ''reason'', ''not_yet''); end if;'),
      ('review_by_token(text)',
       'select b.id as booking_id, b.manage_token, b.scheduled_at,',
       'select b.id as booking_id, b.manage_token, b.scheduled_at, b.status,'),
      ('review_by_token(text)',
       'if not found then return json_build_object(''ok'', false, ''reason'', ''not_found''); end if;',
       'if not found then return json_build_object(''ok'', false, ''reason'', ''not_found''); end if;
  -- Only a visit that happened can be rated (0048). The business comes back
  -- too, so the page can say so in the business''s own colours.
  if v.status = ''cancelled'' or v.scheduled_at > now() then
    return json_build_object(''ok'', false,
      ''reason'', case when v.status = ''cancelled'' then ''cancelled'' else ''not_yet'' end,
      ''business'', json_build_object(''name'', v.business, ''color'', v.color, ''logo_url'', v.logo_url),
      ''when'', to_char(v.scheduled_at at time zone v.tz, ''DD Mon YYYY''));
  end if;')
    ) as t(sig, find, repl)
  loop
    -- Definitions read back from the catalogue carry \r on this project.
    v_def := replace(pg_get_functiondef(r.sig::regprocedure), E'\r', '');
    if position(r.repl in v_def) > 0 then
      continue;                                   -- already patched
    end if;
    v_n := (length(v_def) - length(replace(v_def, r.find, ''))) / length(r.find);
    if v_n <> 1 then
      raise exception '0048: % has % occurrence(s) of "%", expected 1. Not patched.',
        r.sig, v_n, r.find;
    end if;
    execute replace(v_def, r.find, r.repl);
  end loop;
end
$patch$;
