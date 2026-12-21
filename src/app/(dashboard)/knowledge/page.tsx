'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Edit2, Eye, EyeOff, Loader2, Plus, Search, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { getActiveTenant } from '@/lib/tenant';
import { getUserPermissions } from '@/lib/permissions';
import AccessDenied from '@/components/AccessDenied';
import { KB_LIMITS } from '@/lib/agent/knowledge';
import {
  createKnowledgeEntry,
  deleteKnowledgeEntry,
  listKnowledgeEntries,
  updateKnowledgeEntry,
  type KnowledgeRow,
} from './actions';

type Draft = { question: string; answer: string; tags: string; language: string; is_active: boolean };
const EMPTY_DRAFT: Draft = { question: '', answer: '', tags: '', language: '', is_active: true };

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--bg-color)',
  border: '1px solid var(--glass-border)',
  padding: '0.8rem',
  borderRadius: '10px',
  color: 'var(--text-main)',
  outline: 'none',
  fontFamily: 'inherit',
};

const SUGGESTIONS = [
  'هل يوجد موقف سيارات؟',
  'ما سياسة الإلغاء؟',
  'هل تقبلون التأمين / البطاقات؟',
  'كيف أصل إليكم؟',
  'ماذا أحضر معي في الزيارة الأولى؟',
];

export default function KnowledgePage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [entries, setEntries] = useState<KnowledgeRow[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    const res = await listKnowledgeEntries(id);
    if (res.ok) {
      setEntries(res.data.entries);
      setCanWrite(res.data.canWrite);
      setError(null);
    } else {
      setError(res.error);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          window.location.href = '/auth';
          return;
        }
        const perms = await getUserPermissions(supabase, session.user);
        if (!perms || !perms.services) {
          setAuthorized(false);
          return;
        }
        setAuthorized(true);
        const tenant = await getActiveTenant(session.user);
        if (!tenant) return;
        setTenantId(tenant.id);
        await load(tenant.id);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(e =>
      e.question.toLowerCase().includes(q) ||
      e.answer.toLowerCase().includes(q) ||
      (e.tags || []).some(t => t.includes(q)));
  }, [entries, query]);

  const activeCount = entries.filter(e => e.is_active).length;
  const atLimit = entries.length >= KB_LIMITS.maxEntriesPerTenant;

  const startNew = (question = '') => {
    setDraft({ ...EMPTY_DRAFT, question });
    setEditingId('new');
    setError(null);
  };

  const startEdit = (e: KnowledgeRow) => {
    setDraft({
      question: e.question,
      answer: e.answer,
      tags: (e.tags || []).join(', '),
      language: e.language || '',
      is_active: e.is_active,
    });
    setEditingId(e.id);
    setError(null);
  };

  const toPayload = (d: Draft) => ({
    question: d.question,
    answer: d.answer,
    tags: d.tags.split(/[,،]/).map(t => t.trim()).filter(Boolean),
    language: d.language || null,
    is_active: d.is_active,
  });

  const save = async () => {
    if (!tenantId || !editingId) return;
    setSaving(true);
    setError(null);
    const res = editingId === 'new'
      ? await createKnowledgeEntry(tenantId, toPayload(draft))
      : await updateKnowledgeEntry(tenantId, editingId, toPayload(draft));
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    await load(tenantId);
  };

  const toggleActive = async (e: KnowledgeRow) => {
    if (!tenantId) return;
    const res = await updateKnowledgeEntry(tenantId, e.id, { ...e, is_active: !e.is_active });
    if (!res.ok) setError(res.error);
    else setEntries(prev => prev.map(x => (x.id === e.id ? res.data : x)));
  };

  const remove = async (e: KnowledgeRow) => {
    if (!tenantId || !confirm('حذف هذه المعلومة نهائياً؟')) return;
    const res = await deleteKnowledgeEntry(tenantId, e.id);
    if (!res.ok) setError(res.error);
    else setEntries(prev => prev.filter(x => x.id !== e.id));
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}>
        <Loader2 className="animate-spin" size={40} color="var(--accent-primary)" />
      </div>
    );
  }
  if (authorized === false) return <AccessDenied />;

  return (
    <div style={{ padding: '2rem', direction: 'rtl' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.5rem', display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <BookOpen size={28} color="var(--accent-primary)" /> قاعدة المعرفة
          </h1>
          <p style={{ color: 'var(--text-dim)', maxWidth: 640 }}>
            أسئلة وأجوبة عن نشاطك (المواقف، السياسات، طرق الدفع، التعليمات قبل الزيارة…). يستخدمها موظف الاستقبال الذكي للرد بدقة بدلاً من التخمين.
          </p>
        </div>
        {canWrite && (
          <button
            onClick={() => startNew()}
            disabled={atLimit}
            style={{ background: atLimit ? 'var(--glass-border)' : 'var(--accent-primary)', color: 'white', padding: '0.8rem 1.5rem', borderRadius: '12px', border: 'none', cursor: atLimit ? 'not-allowed' : 'pointer', display: 'flex', gap: '0.5rem', alignItems: 'center', fontWeight: 600 }}
          >
            <Plus size={20} /> إضافة سؤال وجواب
          </button>
        )}
      </div>

      {/* Activation gate (AGENT-001 spec: at least 5 Q&As) */}
      <div style={{
        display: 'flex', gap: '0.75rem', alignItems: 'center', padding: '1rem 1.25rem', borderRadius: '16px', marginBottom: '1.5rem',
        background: activeCount >= KB_LIMITS.activationMinimum ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
        border: `1px solid ${activeCount >= KB_LIMITS.activationMinimum ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'}`,
      }}>
        {activeCount >= KB_LIMITS.activationMinimum
          ? <CheckCircle2 size={22} color="#10b981" />
          : <AlertTriangle size={22} color="#f59e0b" />}
        <div style={{ flex: 1 }}>
          <strong>{activeCount} / {KB_LIMITS.activationMinimum}</strong>{' '}
          {activeCount >= KB_LIMITS.activationMinimum
            ? 'معلومات مفعّلة — موظف الاستقبال لديه ما يكفي للبدء.'
            : 'أضف 5 معلومات على الأقل حتى لا يضطر موظف الاستقبال للرد بـ "سأتحقق من الفريق" كثيراً.'}
        </div>
        <span style={{ color: 'var(--text-dim)', fontSize: '0.85rem' }}>
          {entries.length} / {KB_LIMITS.maxEntriesPerTenant}
        </span>
      </div>

      {error && (
        <div role="alert" style={{ background: 'rgba(255,75,75,0.08)', border: '1px solid rgba(255,75,75,0.3)', color: '#ff4b4b', padding: '0.8rem 1rem', borderRadius: '12px', marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {editingId && canWrite && (
        <div style={{ background: 'var(--card-bg)', padding: '1.5rem', borderRadius: '24px', border: '1px solid var(--accent-primary)', marginBottom: '1.5rem' }}>
          <h3 style={{ marginBottom: '1rem' }}>{editingId === 'new' ? 'معلومة جديدة' : 'تعديل المعلومة'}</h3>
          <div style={{ display: 'grid', gap: '0.9rem' }}>
            <label>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginBottom: 4 }}>
                السؤال كما يسأله العميل ({draft.question.length}/{KB_LIMITS.questionMax})
              </div>
              <input
                value={draft.question}
                maxLength={KB_LIMITS.questionMax}
                onChange={e => setDraft({ ...draft, question: e.target.value })}
                placeholder="مثال: هل يوجد موقف سيارات؟"
                style={inputStyle}
              />
            </label>
            <label>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginBottom: 4 }}>
                الجواب ({draft.answer.length}/{KB_LIMITS.answerMax})
              </div>
              <textarea
                value={draft.answer}
                maxLength={KB_LIMITS.answerMax}
                rows={4}
                onChange={e => setDraft({ ...draft, answer: e.target.value })}
                placeholder="مثال: نعم، يوجد موقف مجاني خلف المبنى."
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: '0.9rem', alignItems: 'end' }}>
              <label>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginBottom: 4 }}>كلمات مفتاحية (مفصولة بفواصل)</div>
                <input value={draft.tags} onChange={e => setDraft({ ...draft, tags: e.target.value })} placeholder="parking, موقف" style={inputStyle} />
              </label>
              <label>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginBottom: 4 }}>اللغة</div>
                <select value={draft.language} onChange={e => setDraft({ ...draft, language: e.target.value })} style={inputStyle}>
                  <option value="">أي لغة</option>
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                  <option value="ms">Bahasa Melayu</option>
                  <option value="fr">Français</option>
                </select>
              </label>
              <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', paddingBottom: '0.8rem', whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={draft.is_active} onChange={e => setDraft({ ...draft, is_active: e.target.checked })} />
                مفعّلة
              </label>
            </div>
          </div>
          <div style={{ marginTop: '1.25rem', display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={save}
              disabled={saving || draft.question.trim().length < KB_LIMITS.questionMin || !draft.answer.trim()}
              style={{ background: 'var(--accent-primary)', color: 'white', padding: '0.6rem 2rem', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 600, display: 'flex', gap: '0.4rem', alignItems: 'center' }}
            >
              {saving && <Loader2 size={16} className="animate-spin" />} حفظ
            </button>
            <button
              onClick={() => { setEditingId(null); setDraft(EMPTY_DRAFT); }}
              style={{ background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--glass-border)', padding: '0.6rem 2rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 600 }}
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {entries.length > 0 && (
        <div style={{ position: 'relative', marginBottom: '1.25rem', maxWidth: 420 }}>
          <Search size={18} style={{ position: 'absolute', right: 12, top: 12, color: 'var(--text-dim)' }} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="بحث في قاعدة المعرفة…" style={{ ...inputStyle, paddingRight: '2.4rem' }} />
        </div>
      )}

      {entries.length === 0 && !editingId && (
        <div style={{ background: 'var(--card-bg)', border: '1px dashed var(--glass-border)', borderRadius: '24px', padding: '2rem', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-dim)', marginBottom: '1rem' }}>لا توجد معلومات بعد. ابدأ بأكثر الأسئلة تكراراً:</p>
          {canWrite && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              {SUGGESTIONS.map(s => (
                <button key={s} onClick={() => startNew(s)} style={{ background: 'rgba(99,102,241,0.1)', color: 'var(--accent-primary)', border: '1px solid rgba(99,102,241,0.2)', padding: '0.5rem 1rem', borderRadius: '999px', cursor: 'pointer' }}>
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        {filtered.map(e => (
          <div key={e.id} style={{ background: 'var(--card-bg)', padding: '1.25rem 1.5rem', borderRadius: '20px', border: '1px solid var(--glass-border)', opacity: e.is_active ? 1 : 0.55 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ fontSize: '1.05rem', marginBottom: '0.4rem' }}>{e.question}</h4>
                <p style={{ color: 'var(--text-dim)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{e.answer}</p>
                {(e.tags?.length || e.language) ? (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                    {e.language && <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.6rem', borderRadius: 999, background: 'rgba(99,102,241,0.12)', color: 'var(--accent-primary)' }}>{e.language}</span>}
                    {(e.tags || []).map(t => (
                      <span key={t} style={{ fontSize: '0.75rem', padding: '0.15rem 0.6rem', borderRadius: 999, background: 'rgba(255,255,255,0.06)' }}>#{t}</span>
                    ))}
                  </div>
                ) : null}
              </div>
              {canWrite && (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                  <button title={e.is_active ? 'إيقاف' : 'تفعيل'} onClick={() => toggleActive(e)} style={{ background: 'transparent', border: 'none', color: 'var(--text-dim)', cursor: 'pointer' }}>
                    {e.is_active ? <Eye size={18} /> : <EyeOff size={18} />}
                  </button>
                  <button title="تعديل" onClick={() => startEdit(e)} style={{ background: 'transparent', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer' }}>
                    <Edit2 size={18} />
                  </button>
                  <button title="حذف" onClick={() => remove(e)} style={{ background: 'transparent', border: 'none', color: '#ff4b4b', cursor: 'pointer' }}>
                    <Trash2 size={18} />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
