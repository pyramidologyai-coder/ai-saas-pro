import { GoogleGenerativeAI, type Content } from '@google/generative-ai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SECTOR_PACKS } from '@/lib/agent/sector-packs';
import { buildSystemPrompt, resolveSectorPack } from '@/lib/agent/prompt';
import { knowledgeQueries, renderKnowledge, selectKnowledge, KB_LIMITS, type KnowledgeEntry } from '@/lib/agent/knowledge';
import {
  buildEmergencyReply,
  detectEmergency,
  emergencyNumberFor,
  fallbackReply,
  parseModelReply,
  sanitizeHistory,
  validateBooking,
  LIMITS,
  type Intent,
} from '@/lib/agent/guardrails';
import { sanitizeInline, sanitizeText } from '@/lib/agent/text';

// Never use NEXT_PUBLIC_ for API keys: it ships them to the browser.
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey && process.env.NODE_ENV === 'production') {
  console.warn('CRITICAL WARNING: GEMINI_API_KEY is not set. AI Features will crash.');
}
const genAI = new GoogleGenerativeAI(apiKey || 'dummy_key_to_prevent_build_crash');

const MODEL_NAME = process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash';
const LLM_TIMEOUT_MS = 25_000;
const DEFAULT_TIMEZONE = 'Africa/Cairo';

export type Channel = 'whatsapp' | 'web';

export interface ValidatedBooking {
  customerName?: string;
  customerPhone?: string;
  serviceName?: string;
  providerName?: string;
  branchName?: string;
  bookingTime?: string;
  address?: string;
}

export interface AIResponse {
  intent: Intent;
  replyMessage: string;
  /** Only bookings that passed server-side validation. Safe to write. */
  bookings?: ValidatedBooking[];
  /** Reasons proposals were rejected (for logs; never shown to customers). */
  bookingRejections?: string[];
  /** True when the deterministic emergency guard answered (no LLM call). */
  emergency?: boolean;
  /** Sector pack used, for observability. */
  sector?: string;
}

const CURRENCY_BY_TZ: Record<string, string> = {
  'Africa/Cairo': 'ج.م', 'Asia/Riyadh': 'SAR', 'Asia/Dubai': 'AED', 'Asia/Kuwait': 'KWD',
  'Asia/Qatar': 'QAR', 'Asia/Bahrain': 'BHD', 'Asia/Muscat': 'OMR', 'Asia/Amman': 'JOD',
  'Asia/Kuala_Lumpur': 'RM', 'Europe/London': '£', 'Asia/Singapore': 'S$',
};

function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "+03:00" style offset of `tz` at `date`. */
function utcOffset(date: Date, tz: string): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
    .formatToParts(date).find(p => p.type === 'timeZoneName')?.value || 'GMT';
  const m = part.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] || '00'}` : '+00:00';
}

/** Calendar context computed in the BUSINESS timezone (never the server's). */
function dateContext(now: Date, tz: string): string {
  const dayName = (d: Date) => new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: tz }).format(d);
  const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const days = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(now.getTime() + i * 86_400_000);
    return `${dayName(d)} ${ymd(d)}`;
  });
  return [
    'NOW (business local time — use only these dates)',
    `Today: ${days[0]}, ${time} (timezone ${tz}, UTC${utcOffset(now, tz)})`,
    `Next days: ${days.slice(1).join(', ')}`,
  ].join('\n');
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('llm_timeout')), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/**
 * AI receptionist (AGENT-001) for one inbound message.
 *
 * Security notes:
 * - `tenantId` must already be resolved server-side by the caller (signed
 *   public-chat token or verified Meta webhook). Every query below is scoped
 *   with .eq('tenant_id', tenantId) — the service-role client bypasses RLS, so
 *   these filters are the BOLA boundary.
 * - `history` is treated as untrusted and re-validated here.
 * - Model output is parsed defensively and every booking is validated against
 *   real tenant data before it is returned to the caller for writing.
 */
export const processIncomingMessage = async (
  message: string,
  tenantId: string,
  history: unknown[] = [],
  customerPhone?: string,
  db?: SupabaseClient,
  opts: { channel?: Channel } = {},
): Promise<AIResponse> => {
  const channel: Channel = opts.channel || (customerPhone ? 'whatsapp' : 'web');
  const cleanMessage = sanitizeText(message, LIMITS.messageMax);
  try {
    if (!db) throw new Error('Server-side Supabase client is required for AI message processing.');
    if (!cleanMessage) return { intent: 'chat', replyMessage: fallbackReply('error', message || '') };

    const { data: tenant } = await db
      .from('tenants')
      .select('id, name, type, timezone, working_hours, custom_prompt, main_location_url, google_review_link')
      .eq('id', tenantId)
      .single();
    if (!tenant) throw new Error('Tenant not found');

    const timezone = isValidTimezone(tenant.timezone) ? tenant.timezone : DEFAULT_TIMEZONE;
    const { sectorId, pack } = resolveSectorPack(SECTOR_PACKS, tenant.type);
    const emergencyNumber = emergencyNumberFor(timezone, pack.emergency.default_emergency_number);

    // ── 1. Deterministic emergency guard: current message only, before any LLM call.
    if (detectEmergency(cleanMessage, pack.emergency.keywords)) {
      console.warn(`[AGENT] emergency keyword matched (tenant ${tenantId}, sector ${sectorId})`);
      return {
        intent: 'handoff',
        emergency: true,
        sector: sectorId,
        replyMessage: buildEmergencyReply({ message: cleanMessage, response: pack.emergency.response, emergencyNumber }),
        bookings: [],
      };
    }

    // ── 2. Live tenant context, fetched in parallel, every query tenant-scoped and capped.
    const now = new Date();
    const horizon = new Date(now.getTime() + 14 * 86_400_000).toISOString();
    const [itemsRes, branchesRes, teamRes, busyRes, kbRes, ownRes] = await Promise.all([
      db.from('items').select('id, name, price').eq('tenant_id', tenantId).limit(80),
      db.from('branches').select('name, location, google_maps_url').eq('tenant_id', tenantId).limit(30),
      db.from('team_members').select('id, name, role_or_specialty, working_hours, provided_services').eq('tenant_id', tenantId).limit(40),
      db.from('bookings').select('booking_time').eq('tenant_id', tenantId)
        .gte('booking_time', now.toISOString()).lte('booking_time', horizon)
        .or('status.is.null,status.neq.cancelled').order('booking_time', { ascending: true }).limit(80),
      db.from('knowledge_base_entries').select('question, answer, tags, language, is_active')
        .eq('tenant_id', tenantId).eq('is_active', true).limit(KB_LIMITS.maxEntriesPerTenant),
      customerPhone
        ? db.from('bookings').select('customer_name, service_name, booking_time').eq('tenant_id', tenantId)
          .eq('customer_phone', customerPhone).gte('booking_time', now.toISOString())
          .order('booking_time', { ascending: true }).limit(5)
        : Promise.resolve({ data: null }),
    ]);
    if (kbRes.error) console.warn('[AGENT] knowledge base unavailable:', kbRes.error.code);

    const items = (itemsRes.data || []) as { id: string; name: string; price: number | null }[];
    const currency = CURRENCY_BY_TZ[timezone] || '';
    const fmtTime = (iso: string) => new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date(iso));

    const live: string[] = [];
    live.push([
      'LANGUAGE AND STYLE',
      '- Reply in the exact language the customer uses, in any language. Translate service names and times for them.',
      '- In Arabic, mirror the customer\'s dialect once it is clear (Egyptian, Saudi, Gulf, Levantine, Iraqi, Maghrebi…); until then use simple Modern Standard Arabic. Never mix dialects in one reply.',
      '- Do not open replies with greetings or pleasantries; answer directly. Exception: if the message is only a greeting, reply with one short greeting and ask how you can help.',
    ].join('\n'));
    live.push(dateContext(now, timezone));
    live.push(`OPENING HOURS\n${sanitizeInline(tenant.working_hours, 400) || 'Not provided. If asked, say you will check with the team. Do not guess.'}`);
    live.push(items.length
      ? 'SERVICES AND PRICES\n' + items.map(i => `- ${sanitizeInline(i.name, 120)}${i.price != null ? ` — ${i.price}${currency ? ' ' + currency : ''}` : ''}`).join('\n')
      : 'SERVICES AND PRICES\nNone listed. Do not quote prices or book; offer to pass the request to the team.');

    const team = (teamRes.data || []) as { name: string; role_or_specialty: string | null; working_hours: string | null; provided_services: string[] | null }[];
    if (team.length) {
      live.push('TEAM (offer only members who provide the chosen service; ask which one the customer prefers)\n' + team.map(m => {
        const services = (m.provided_services || []).map(id => items.find(i => i.id === id)?.name).filter(Boolean) as string[];
        return `- ${sanitizeInline(m.name, 80)} (${sanitizeInline(m.role_or_specialty, 80) || 'staff'}); hours: ${sanitizeInline(m.working_hours, 160) || 'not set'}; ${services.length ? 'services: ' + services.map(s => sanitizeInline(s, 80)).join(', ') : 'all services'}`;
      }).join('\n'));
    }
    const branches = (branchesRes.data || []) as { name: string; location: string | null; google_maps_url: string | null }[];
    if (branches.length) {
      live.push('BRANCHES' + (branches.length > 1 ? ' (ask which branch if the customer has not said)' : '') + '\n' +
        branches.map(b => `- ${sanitizeInline(b.name, 80)}${b.location ? ` — ${sanitizeInline(b.location, 160)}` : ''}${b.google_maps_url ? ` — map: ${sanitizeInline(b.google_maps_url, 300)}` : ''}`).join('\n'));
    }
    const links: string[] = [];
    if (tenant.main_location_url) links.push(`Main location map: ${sanitizeInline(tenant.main_location_url, 300)}`);
    if (tenant.google_review_link) links.push(`Review link (share only with happy customers after a completed visit): ${sanitizeInline(tenant.google_review_link, 300)}`);
    if (links.length) live.push('LINKS\n' + links.join('\n'));

    const busy = ((busyRes.data || []) as { booking_time: string }[]).map(b => fmtTime(b.booking_time));
    live.push(busy.length
      ? `TAKEN TIMES (next 14 days — never book these; offer the nearest free time instead)\n${busy.join(' | ')}`
      : 'TAKEN TIMES\nNo bookings in the next 14 days.');

    const own = ((ownRes.data || []) as { customer_name: string | null; service_name: string | null; booking_time: string }[]);
    if (channel === 'whatsapp') {
      live.push('THIS CUSTOMER\'S UPCOMING BOOKINGS (mention only if they ask about their bookings)\n' +
        (own.length ? own.map(b => `- ${sanitizeInline(b.service_name, 80) || 'booking'} on ${fmtTime(b.booking_time)}`).join('\n') : 'None.'));
    } else {
      live.push('WEB CHAT\nYou do not know who this customer is. Never discuss existing bookings here. Before confirming a booking, collect the customer\'s name and phone number (put the phone in "customerPhone").');
    }

    const cleanHistory = sanitizeHistory(history, { dropTrailing: cleanMessage });
    const kb = selectKnowledge((kbRes.data || []) as KnowledgeEntry[], knowledgeQueries(cleanMessage, cleanHistory));
    const kbBlock = renderKnowledge(kb);
    if (kbBlock) live.push(kbBlock);

    const systemInstruction = buildSystemPrompt({
      pack,
      identity: { business: sanitizeInline(tenant.name, 120) || 'the business', emergencyNumber },
      liveSections: live,
      customNotes: tenant.custom_prompt,
    });

    // ── 3. LLM call: system prompt as systemInstruction (not a fake user turn).
    const model = genAI.getGenerativeModel({
      model: MODEL_NAME,
      systemInstruction,
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3, maxOutputTokens: 800 },
    });

    const contents: Content[] = [];
    for (const h of cleanHistory) {
      const role = h.sender === 'incoming' ? 'user' : 'model';
      const last = contents[contents.length - 1];
      if (last && last.role === role) last.parts[0].text += '\n' + h.text;
      else contents.push({ role, parts: [{ text: h.text }] });
    }
    while (contents.length && contents[0].role !== 'user') contents.shift();
    // Gemini expects alternating turns: fold an unanswered customer turn into this one.
    let outgoingText = cleanMessage;
    if (contents.length && contents[contents.length - 1].role === 'user') {
      outgoingText = `${contents.pop()!.parts[0].text}\n${cleanMessage}`;
    }

    const send = () => withTimeout(model.startChat({ history: contents }).sendMessage(outgoingText), LLM_TIMEOUT_MS);
    let result;
    try {
      result = await send();
    } catch (e) {
      console.warn('[AGENT] LLM call failed, retrying once:', (e as Error).message);   // spec: retry_once_same_tier
      result = await send();
    }

    const parsed = parseModelReply(result.response.text());
    if (!parsed) {
      console.error('[AGENT] unparseable model output');
      return { intent: 'chat', replyMessage: fallbackReply('error', cleanMessage), sector: sectorId };
    }

    // ── 4. Validate proposed bookings against real data before anyone writes them.
    const bookings: ValidatedBooking[] = [];
    const bookingRejections: string[] = [];
    if ((parsed.intent === 'book' || parsed.intent === 'order') && parsed.bookings.length) {
      for (const proposal of parsed.bookings) {
        const candidate = parsed.intent === 'order' && !proposal.bookingTime
          ? { ...proposal, bookingTime: now.toISOString() }
          : proposal;
        const check = validateBooking(candidate, {
          items,
          now,
          maxAdvanceDays: pack.max_advance_days,
          requirePhone: channel === 'web',
          requireService: parsed.intent === 'book',
        });
        if (check.ok) {
          const v = check.value;
          bookings.push({
            customerName: v.customerName || undefined,
            customerPhone: v.customerPhone || undefined,
            serviceName: v.serviceName || undefined,
            providerName: v.providerName || undefined,
            branchName: v.branchName || undefined,
            bookingTime: v.bookingTime,
            address: v.address || undefined,
          });
        } else {
          bookingRejections.push(check.reason);
        }
      }
    }

    let replyMessage = parsed.reply;
    if (bookingRejections.length && bookings.length === 0) {
      // The model probably told the customer they are booked. They are not.
      console.warn(`[AGENT] booking proposal rejected (${bookingRejections.join(',')}) for tenant ${tenantId}`);
      replyMessage = fallbackReply('booking_failed', cleanMessage);
    }

    return { intent: parsed.intent, replyMessage, bookings, bookingRejections, sector: sectorId };
  } catch (error) {
    console.error('[AGENT] error:', (error as Error)?.message || error);
    return { intent: 'chat', replyMessage: fallbackReply('error', cleanMessage || message || '') };
  }
};
