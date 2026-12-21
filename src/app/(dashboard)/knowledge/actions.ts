'use server';

/**
 * Knowledge base server actions.
 *
 * Security (CLAUDE.md checklist):
 *  1. Input: every payload is validated by validateKnowledgeInput (types,
 *     lengths, tag count) and re-checked by DB constraints.
 *  2. BOLA: tenantId comes from the client (owners can switch tenants), so it
 *     is verified against the authenticated user on every call, and every
 *     query is additionally filtered by tenant_id.
 *  3. Rate limiting per user (writes stricter than reads).
 *  4. Least privilege: uses the user's cookie-bound, RLS-enforced client.
 *     supabaseAdmin is NOT used anywhere in this file.
 *  Errors are returned, not thrown, so nothing internal leaks to the browser.
 */

import { createClient } from '@/utils/supabase/server';
import { AgencyRateLimiter } from '@/lib/rate-limiter';
import { KB_LIMITS, validateKnowledgeInput, type KnowledgeInput } from '@/lib/agent/knowledge';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STAFF_ROLES = new Set(['admin', 'staff', 'doctor', 'manager', 'secretary']);
const ENTRY_COLUMNS = 'id, question, answer, tags, language, is_active, updated_at';

export type KnowledgeRow = {
  id: string;
  question: string;
  answer: string;
  tags: string[];
  language: string | null;
  is_active: boolean;
  updated_at: string;
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

type Scope = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  canWrite: boolean;
};

function truthy(v: unknown) {
  return v === true || (typeof v === 'string' && ['true', 't', '1', 'yes'].includes(v.toLowerCase()));
}

async function authorize(tenantId: unknown, needWrite: boolean): Promise<Result<Scope>> {
  if (typeof tenantId !== 'string' || !UUID_RE.test(tenantId)) {
    return { ok: false, error: 'Invalid workspace.' };
  }

  const supabase = await createClient();
  // getUser() validates the JWT with Supabase Auth (getSession() would trust the cookie).
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { ok: false, error: 'Please sign in again.' };

  const limitOk = AgencyRateLimiter.check(`kb:${needWrite ? 'w' : 'r'}:${user.id}`, needWrite ? 30 : 120, 60_000);
  if (!limitOk) return { ok: false, error: 'Too many requests. Please wait a minute.' };

  let canRead = false;
  let canWrite = false;

  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, user_id, agency_id')
    .eq('id', tenantId)
    .maybeSingle();

  if (tenant?.user_id === user.id) {
    canRead = canWrite = true;
  } else if (tenant?.agency_id) {
    const { data: agency } = await supabase
      .from('agencies')
      .select('user_id')
      .eq('id', tenant.agency_id)
      .maybeSingle();
    if (agency?.user_id === user.id) canRead = canWrite = true;
  }

  if (!canWrite) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, permissions, tenant_id')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.tenant_id === tenantId && STAFF_ROLES.has(profile.role)) {
      canRead = true;
      const perms = (profile.permissions || {}) as Record<string, unknown>;
      canWrite = profile.role === 'admin' || truthy(perms.services);
    }
  }

  if (!canWrite) {
    const { data: isMaster } = await supabase.rpc('is_master_admin');
    if (isMaster === true) canRead = canWrite = true;
  }

  if (!canRead || (needWrite && !canWrite)) {
    console.warn(`[BOLA BLOCKED] user ${user.id} -> knowledge base of tenant ${tenantId} (write=${needWrite})`);
    return { ok: false, error: 'You do not have access to this knowledge base.' };
  }
  return { ok: true, data: { supabase, userId: user.id, canWrite } };
}

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (error?.code === '54000') return `Limit reached: at most ${KB_LIMITS.maxEntriesPerTenant} entries.`;
  if (error?.code === '23514' || error?.code === '22001') return 'Entry fails validation (too long or invalid).';
  return fallback;
}

export async function listKnowledgeEntries(
  tenantId: string,
): Promise<Result<{ entries: KnowledgeRow[]; canWrite: boolean }>> {
  const auth = await authorize(tenantId, false);
  if (!auth.ok) return auth;
  const { supabase, canWrite } = auth.data;

  const { data, error } = await supabase
    .from('knowledge_base_entries')
    .select(ENTRY_COLUMNS)
    .eq('tenant_id', tenantId)
    .order('updated_at', { ascending: false })
    .limit(KB_LIMITS.maxEntriesPerTenant);

  if (error) {
    console.error('[KB] list failed', error.code);
    return { ok: false, error: 'Could not load the knowledge base.' };
  }
  return { ok: true, data: { entries: (data || []) as KnowledgeRow[], canWrite } };
}

export async function createKnowledgeEntry(tenantId: string, input: unknown): Promise<Result<KnowledgeRow>> {
  const auth = await authorize(tenantId, true);
  if (!auth.ok) return auth;
  const parsed = validateKnowledgeInput(input);
  if (!parsed.ok) return parsed;

  const { data, error } = await auth.data.supabase
    .from('knowledge_base_entries')
    .insert({ ...parsed.value, tenant_id: tenantId })
    .select(ENTRY_COLUMNS)
    .single();

  if (error || !data) return { ok: false, error: dbError(error, 'Could not save the entry.') };
  return { ok: true, data: data as KnowledgeRow };
}

export async function updateKnowledgeEntry(
  tenantId: string,
  entryId: string,
  input: unknown,
): Promise<Result<KnowledgeRow>> {
  if (typeof entryId !== 'string' || !UUID_RE.test(entryId)) return { ok: false, error: 'Invalid entry.' };
  const auth = await authorize(tenantId, true);
  if (!auth.ok) return auth;
  const parsed = validateKnowledgeInput(input);
  if (!parsed.ok) return parsed;

  // Mass-assignment guard: only these columns are ever written.
  const patch: KnowledgeInput = parsed.value;
  const { data, error } = await auth.data.supabase
    .from('knowledge_base_entries')
    .update(patch)
    .eq('id', entryId)
    .eq('tenant_id', tenantId)        // an id from another tenant matches nothing
    .select(ENTRY_COLUMNS)
    .maybeSingle();

  if (error) return { ok: false, error: dbError(error, 'Could not update the entry.') };
  if (!data) return { ok: false, error: 'Entry not found.' };
  return { ok: true, data: data as KnowledgeRow };
}

export async function deleteKnowledgeEntry(tenantId: string, entryId: string): Promise<Result<{ id: string }>> {
  if (typeof entryId !== 'string' || !UUID_RE.test(entryId)) return { ok: false, error: 'Invalid entry.' };
  const auth = await authorize(tenantId, true);
  if (!auth.ok) return auth;

  const { data, error } = await auth.data.supabase
    .from('knowledge_base_entries')
    .delete()
    .eq('id', entryId)
    .eq('tenant_id', tenantId)
    .select('id')
    .maybeSingle();

  if (error) return { ok: false, error: 'Could not delete the entry.' };
  if (!data) return { ok: false, error: 'Entry not found.' };
  return { ok: true, data: { id: data.id } };
}
