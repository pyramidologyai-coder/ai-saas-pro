-- 0045 — Recover a lost access code by email.
--
-- The access code is the whole credential: lose it and you are locked out of a
-- business you own. Google sign-in covers owners who used it, but a key-based
-- owner, and every staff member, has only the code. This is the recovery path.
--
-- keys_for_email gathers every code registered against an address, across all
-- the places a code can live — a business, a staff login, an organisation, an
-- agency, an agency staff login. The recovery route sends the result only to
-- the address that was looked up, which is by definition the address on file,
-- so a code is never delivered anywhere its owner did not already register it.
-- That property is what makes emailing the credential safe, so keep it: do not
-- let a caller pass a separate "send to" address.
--
-- Placeholder owner@<slug>.local addresses (set when a signup gave no email)
-- never equal a real typed address, so they drop out without a special case.

create or replace function public.keys_for_email(p_email text)
 returns table(kind text, name text, code text)
 language sql
 security definer
 set search_path to 'public'
as $function$
  select 'business'::text, t.name, t.access_code
    from tenants t
   where lower(t.email) = lower(p_email) and t.access_code is not null
  union all
  select 'staff', coalesce(nullif(trim(s.name), ''), 'Your staff login') || ' · ' || t.name, s.access_code
    from staff s join tenants t on t.id = s.tenant_id
   where lower(s.email) = lower(p_email) and s.access_code is not null
  union all
  select 'organisation', o.name, o.access_code
    from organisations o
   where lower(o.owner_email) = lower(p_email) and o.access_code is not null
  union all
  select 'agency', a.name, a.access_code
    from agencies a
   where (lower(a.contact_email) = lower(p_email) or lower(a.support_email) = lower(p_email))
     and a.access_code is not null
  union all
  select 'agency staff', coalesce(nullif(trim(ag.name), ''), 'Agency login') || ' · ' || a.name, ag.access_code
    from agency_staff ag join agencies a on a.id = ag.agency_id
   where lower(ag.email) = lower(p_email) and ag.access_code is not null
$function$;
