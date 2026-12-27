-- ─────────────────────────────────────────────────────────────────────────
-- 0061 · our own addresses may always carry a business's chat
--
-- is_domain_allowed() protects a tenant from someone else's website calling
-- its agent. It only knew localhost, *.vercel.app (trial tenants only) and the
-- tenant's listed domains. Two things followed from that:
--   · on automology.ai every tenant's own page would have answered
--     origin_not_allowed;
--   · a tenant that became 'active' by paying lost the chat on its page at
--     reportclinics.vercel.app.
-- Pages served from our own hosts are ours, so they are allowed for every
-- tenant whatever its status. Everything else is unchanged.
-- ─────────────────────────────────────────────────────────────────────────

create or replace function is_domain_allowed(p_slug text, p_origin text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant_id     uuid;
  v_tenant_status text;
  v_host          text;
begin
  select id, status into v_tenant_id, v_tenant_status
  from tenants where slug = p_slug;

  if v_tenant_id is null then
    return false;                         -- unknown tenant
  end if;

  -- No Origin at all (curl, server-to-server, your own tests).
  -- Allowed only for trial tenants.
  if p_origin is null or length(trim(p_origin)) = 0 then
    return v_tenant_status = 'trial';
  end if;

  -- normalise: https://WWW.Site.com:443/path  ->  site.com
  v_host := lower(p_origin);
  v_host := regexp_replace(v_host, '^https?://', '');
  v_host := split_part(v_host, '/', 1);
  v_host := split_part(v_host, ':', 1);
  v_host := regexp_replace(v_host, '^www\.', '');

  -- our own hosts
  if v_host = 'automology.ai'
     or v_host like '%.automology.ai'
     or v_host = 'reportclinics.vercel.app' then
    return true;
  end if;

  -- development hosts: trial tenants only
  if v_tenant_status = 'trial'
     and (v_host = 'localhost'
          or v_host like '%.vercel.app'
          or v_host = '127.0.0.1') then
    return true;
  end if;

  -- the actual whitelist check
  return exists (
    select 1 from tenant_domains d
    where d.tenant_id = v_tenant_id
      and d.status = 'active'
      and (d.domain = v_host                      -- exact match
           or v_host like '%.' || d.domain)       -- subdomain: booking.site.com
  );
end;
$$;

revoke execute on function is_domain_allowed(text, text) from public, anon, authenticated;
grant  execute on function is_domain_allowed(text, text) to service_role;
