-- 0063 — the clinic agent passes on how to prepare when it books.
--
-- Golden #12, 27 Dec 2026: a full health screening was read back and nearly
-- booked without the 10-hour fast. The fast is in the service's description,
-- so the agent quoted it when asked the price (#4), but nothing in the clinic
-- template told it to repeat preparation at the read-back, which is the
-- moment it matters. A patient who arrives having eaten has a wasted trip and
-- a wasted slot.
--
-- The rule points at the description rather than naming fasting, so any
-- service whose description says how to prepare is covered, and it forbids
-- adding advice the description does not give: that would be a clinical
-- instruction the clinic never wrote.
--
-- The first wording said "say it in the read-back", and the agent took it as
-- "only in the read-back": asked the price of a full screening it stopped
-- mentioning the fast, 0 times in 6, having done so 2 times in 2 before (#4).
-- It now says to mention it whenever the service is discussed, and again at the
-- read-back. The first wording ran on the live database first, so the second
-- update below replaces it; on a fresh database only the first one applies.
--
-- Clinic only. Salon and fitness descriptions may carry the same kind of note
-- (a patch test, what to wear); add it there when a golden question needs it.

update sector_templates
   set prompt_template = replace(
     prompt_template,
     $old$READ IT BACK BEFORE YOU BOOK. Repeat all five in one sentence and wait for a
yes before you write the tag. This is the last moment a mistake is cheap.
$old$,
     $new$READ IT BACK BEFORE YOU BOOK. Repeat all five in one sentence and wait for a
yes before you write the tag. This is the last moment a mistake is cheap.

PREPARATION. If a service's description in the list above says how to
prepare (fasting, what to bring, arriving early), mention it whenever you quote
or discuss that service, and say it again in the read-back before they say yes.
Use the description's own words. Never add preparation the description does
not mention.
$new$)
 where sector_id = 'clinic'
   and position('PREPARATION.' in prompt_template) = 0;

update sector_templates
   set prompt_template = replace(
     prompt_template,
     $old$PREPARATION. If that service's description in the list above says how to
prepare (fasting, what to bring, arriving early), say it in the read-back, in
the description's own words, before they say yes. Never add preparation the
description does not mention.$old$,
     $new$PREPARATION. If a service's description in the list above says how to
prepare (fasting, what to bring, arriving early), mention it whenever you quote
or discuss that service, and say it again in the read-back before they say yes.
Use the description's own words. Never add preparation the description does
not mention.$new$)
 where sector_id = 'clinic'
   and position('say it in the read-back, in' in prompt_template) > 0;

do $$
begin
  if exists (select 1 from sector_templates
              where sector_id = 'clinic' and position('say it in the read-back, in' in prompt_template) > 0) then
    raise exception '0063: the first wording of the preparation rule is still there';
  end if;
  if not exists (select 1 from sector_templates
                  where sector_id = 'clinic' and position('PREPARATION.' in prompt_template) > 0) then
    raise exception '0063: the clinic template did not take the preparation rule; its read-back paragraph has changed';
  end if;
end $$;

do $$
declare a record;
begin
  for a in select id from ai_employees where status = 'active' and sector_id = 'clinic' loop
    perform reseed_agent_template(a.id);
  end loop;
end $$;

do $$
declare bad text;
begin
  select string_agg(t.slug || '/' || a.slug, ', ') into bad
    from ai_employees a join tenants t on t.id = a.tenant_id
   where a.status = 'active' and a.sector_id = 'clinic'
     and (a.compiled_prompt is null
          or position('{{' in a.compiled_prompt) > 0
          or position('PREPARATION.' in a.compiled_prompt) = 0);
  if bad is not null then raise exception '0063: clinic agents compiled badly: %', bad; end if;
end $$;

-- CHECK
--   select count(*) from ai_employees
--    where sector_id = 'clinic' and status = 'active'
--      and position('PREPARATION.' in compiled_prompt) > 0;   -- every clinic agent
--   Then golden #4 and #12: node scripts/golden.mjs --only 4,12
