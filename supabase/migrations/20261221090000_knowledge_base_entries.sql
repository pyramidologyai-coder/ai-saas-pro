-- ============================================================================
-- Tenant knowledge base for the AI receptionist (AGENT-001 v2.2.0, Capability #2)
-- ============================================================================
-- Reviewed local migration artifact. Apply to staging first; do not apply to
-- production without owner approval.
--
-- Security model (designed before the feature):
--   * Every row belongs to exactly one tenant; tenant_id is immutable.
--   * RLS: tenant owner, agency owner, tenant admin, staff with the `services`
--     permission and master admin may write. Any staff member of the tenant may
--     read. anon has no access at all.
--   * The public chatbot reads entries only through the service-role client,
--     after it has verified the signed public-chat token / Meta signature and
--     resolved the tenant server-side. It never accepts entry ids from clients.
--   * Hard limits at the DB layer (not just the UI): question <= 300 chars,
--     answer <= 2000 chars, <= 10 tags of <= 40 chars, <= 300 entries/tenant.
--     These bound prompt size (token drain) and storage abuse.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.knowledge_base_entries (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  tags        TEXT[] NOT NULL DEFAULT '{}',
  language    VARCHAR(10),
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT kb_question_length CHECK (char_length(btrim(question)) BETWEEN 3 AND 300),
  CONSTRAINT kb_answer_length   CHECK (char_length(btrim(answer)) BETWEEN 1 AND 2000),
  CONSTRAINT kb_tags_count      CHECK (coalesce(array_length(tags, 1), 0) <= 10),
  CONSTRAINT kb_language_format CHECK (language IS NULL OR language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);

CREATE INDEX IF NOT EXISTS idx_kb_entries_tenant_active
  ON public.knowledge_base_entries (tenant_id, is_active);

-- ---------------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.kb_entries_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_tag   TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'knowledge_base_entries.tenant_id is immutable' USING ERRCODE = '42501';
    END IF;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Serialise inserts per tenant so concurrent requests cannot exceed the quota.
    PERFORM pg_advisory_xact_lock(hashtext('kb_entries:' || NEW.tenant_id::text));
    SELECT count(*) INTO v_count
      FROM public.knowledge_base_entries
     WHERE tenant_id = NEW.tenant_id;
    IF v_count >= 300 THEN
      RAISE EXCEPTION 'Knowledge base limit reached (300 entries per tenant)' USING ERRCODE = '54000';
    END IF;
    NEW.created_by := auth.uid();
  END IF;

  FOREACH v_tag IN ARRAY coalesce(NEW.tags, '{}') LOOP
    IF char_length(v_tag) NOT BETWEEN 1 AND 40 THEN
      RAISE EXCEPTION 'Each tag must be 1-40 characters' USING ERRCODE = '22001';
    END IF;
  END LOOP;

  NEW.question   := btrim(NEW.question);
  NEW.answer     := btrim(NEW.answer);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kb_entries_guard ON public.knowledge_base_entries;
CREATE TRIGGER trg_kb_entries_guard
  BEFORE INSERT OR UPDATE ON public.knowledge_base_entries
  FOR EACH ROW EXECUTE FUNCTION public.kb_entries_guard();

REVOKE ALL ON FUNCTION public.kb_entries_guard() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE public.knowledge_base_entries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.knowledge_base_entries FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.knowledge_base_entries TO authenticated;
GRANT ALL ON public.knowledge_base_entries TO service_role;

DROP POLICY IF EXISTS kb_select_members ON public.knowledge_base_entries;
DROP POLICY IF EXISTS kb_write_managers ON public.knowledge_base_entries;

-- Read: anyone who works for the tenant.
CREATE POLICY kb_select_members
  ON public.knowledge_base_entries
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.tenants t
             WHERE t.id = knowledge_base_entries.tenant_id AND t.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.tenants t JOIN public.agencies a ON a.id = t.agency_id
                WHERE t.id = knowledge_base_entries.tenant_id AND a.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = knowledge_base_entries.tenant_id
                  AND p.role IN ('admin', 'staff', 'doctor', 'manager', 'secretary'))
    OR public.is_master_admin()
  );

-- Write: owners, agency owners, tenant admins, staff with the `services` permission.
CREATE POLICY kb_write_managers
  ON public.knowledge_base_entries
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.tenants t
             WHERE t.id = knowledge_base_entries.tenant_id AND t.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.tenants t JOIN public.agencies a ON a.id = t.agency_id
                WHERE t.id = knowledge_base_entries.tenant_id AND a.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = knowledge_base_entries.tenant_id
                  AND (p.role = 'admin'
                       OR (p.role IN ('staff', 'doctor', 'manager', 'secretary')
                           AND lower(coalesce(p.permissions->>'services', 'false')) IN ('true', 't', '1', 'yes'))))
    OR public.is_master_admin()
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.tenants t
             WHERE t.id = knowledge_base_entries.tenant_id AND t.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.tenants t JOIN public.agencies a ON a.id = t.agency_id
                WHERE t.id = knowledge_base_entries.tenant_id AND a.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = knowledge_base_entries.tenant_id
                  AND (p.role = 'admin'
                       OR (p.role IN ('staff', 'doctor', 'manager', 'secretary')
                           AND lower(coalesce(p.permissions->>'services', 'false')) IN ('true', 't', '1', 'yes'))))
    OR public.is_master_admin()
  );

COMMENT ON TABLE public.knowledge_base_entries IS
  'Tenant-authored Q&A facts injected (budgeted, as data) into the AI receptionist prompt. See agents/AGENT-001-receptionist.md v2.2.0.';

-- Verification (run as tenant A, targeting tenant B — must return 0):
--   select count(*) from public.knowledge_base_entries where tenant_id = '<tenant-B-id>';
