/**
 * Deterministic guardrails for the AI receptionist. Pure functions only.
 *
 * Everything here runs in code, not in the prompt, because a prompt rule is a
 * request and code is a guarantee:
 *   - emergency detection (before the LLM is called; current message only),
 *   - validation of untrusted chat history,
 *   - parsing + validation of the model's JSON output,
 *   - validation of booking proposals before anything is written.
 */
import { isMostlyArabic, normalizeForMatch, sanitizeInline, sanitizeText } from './text';

export const LIMITS = {
  messageMax: 1000,
  historyMaxItems: 12,
  historyItemMax: 1000,
  historyTotalMax: 8000,
  replyMax: 1500,
  customerNameMax: 80,
  serviceNameMax: 120,
  addressMax: 300,
  maxBookingsPerReply: 3,
  defaultMaxAdvanceDays: 180,
} as const;

// ─── Emergency ──────────────────────────────────────────────────────────────

/**
 * Returns the matched keyword, or null. Latin keywords match on word
 * boundaries ("stroke" would not match "brushstroke"); Arabic keywords match as
 * substrings of the normalised text because prefixes attach to words.
 */
export function detectEmergency(message: string, keywords: string[]): string | null {
  const text = ` ${normalizeForMatch(message)} `;
  if (text.trim().length === 0) return null;
  for (const raw of keywords) {
    const kw = normalizeForMatch(raw);
    if (!kw) continue;
    if (/[\u0600-\u06FF]/.test(kw)) {
      if (text.includes(kw)) return raw;
    } else if (text.includes(` ${kw} `) || text.includes(` ${kw}'`) || text.includes(` ${kw}s `)) {
      return raw;
    }
  }
  return null;
}

/** Emergency numbers for the markets we serve; keyed by IANA timezone. */
const EMERGENCY_NUMBERS: Record<string, string> = {
  'Asia/Kuala_Lumpur': '999', 'Asia/Kuching': '999',
  'Africa/Cairo': '123',
  'Asia/Riyadh': '997', 'Asia/Dubai': '998', 'Asia/Muscat': '9999',
  'Asia/Qatar': '999', 'Asia/Bahrain': '999', 'Asia/Kuwait': '112',
  'Asia/Amman': '911', 'Asia/Baghdad': '122', 'Asia/Beirut': '140',
  'Africa/Casablanca': '150', 'Africa/Tunis': '190', 'Africa/Algiers': '14',
  'Europe/London': '999', 'Asia/Singapore': '995',
};

export function emergencyNumberFor(timezone: string | null | undefined, fallback?: string | null): string | null {
  if (timezone && EMERGENCY_NUMBERS[timezone]) return EMERGENCY_NUMBERS[timezone];
  if (timezone && /^America\//.test(timezone)) return '911';
  if (timezone && /^Europe\//.test(timezone)) return '112';
  return fallback || null;
}

const AR_EMERGENCY = 'يبدو أن هذه حالة طارئة. من فضلك اتصل فوراً بالرقم {emergency_number} أو توجّه إلى أقرب قسم طوارئ الآن.';

export function buildEmergencyReply(opts: {
  message: string;
  response: string;
  emergencyNumber: string | null;
  phone?: string | null;
}): string {
  const arabic = isMostlyArabic(opts.message);
  const number = opts.emergencyNumber || (arabic ? 'رقم الطوارئ المحلي' : 'your local emergency number');
  const template = arabic ? AR_EMERGENCY : opts.response;
  return template
    .replace(/\{emergency_number\}/g, number)
    .replace(/\{phone\}/g, opts.phone || (arabic ? 'العيادة' : 'us'));
}

// ─── History ────────────────────────────────────────────────────────────────

export type ChatTurn = { sender: 'incoming' | 'outgoing'; text: string };

/**
 * Validate history from an untrusted source. Drops malformed items, enforces
 * per-item and total size caps, keeps the most recent turns.
 */
export function sanitizeHistory(raw: unknown, opts: { dropTrailing?: string } = {}): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: ChatTurn[] = [];
  for (const item of raw.slice(-LIMITS.historyMaxItems * 3)) {
    if (!item || typeof item !== 'object') continue;
    const sender = (item as { sender?: unknown }).sender;
    if (sender !== 'incoming' && sender !== 'outgoing') continue;
    const text = sanitizeText((item as { text?: unknown }).text, LIMITS.historyItemMax);
    if (!text) continue;
    turns.push({ sender, text });
  }
  // The current message is often already persisted as the last turn.
  if (opts.dropTrailing && turns.length && turns[turns.length - 1].sender === 'incoming'
      && turns[turns.length - 1].text === sanitizeText(opts.dropTrailing, LIMITS.historyItemMax)) {
    turns.pop();
  }
  const recent = turns.slice(-LIMITS.historyMaxItems);
  let total = 0;
  const kept: ChatTurn[] = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    total += recent[i].text.length;
    if (total > LIMITS.historyTotalMax) break;
    kept.unshift(recent[i]);
  }
  return kept;
}

// ─── Model output ───────────────────────────────────────────────────────────

export const INTENTS = ['book', 'inquire', 'chat', 'cancel', 'order', 'handoff'] as const;
export type Intent = (typeof INTENTS)[number];

export type BookingProposal = {
  customerName?: string;
  customerPhone?: string;
  serviceName?: string;
  providerName?: string;
  branchName?: string;
  bookingTime?: string;
  address?: string;
};

export type ModelReply = { reply: string; intent: Intent; bookings: BookingProposal[] };

function str(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = sanitizeInline(v, max);
  return s || undefined;
}

/** Parse the model's JSON defensively. Returns null when unusable. */
export function parseModelReply(text: string): ModelReply | null {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let data: unknown;
  try {
    data = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const reply = sanitizeText(d.reply ?? d.replyMessage ?? d.text, LIMITS.replyMax);
  if (!reply) return null;
  const intent = (INTENTS as readonly string[]).includes(d.intent as string) ? (d.intent as Intent) : 'chat';
  const rawBookings = Array.isArray(d.bookings) ? d.bookings
    : d.bookingDetails && typeof d.bookingDetails === 'object' ? [d.bookingDetails] : [];
  const bookings: BookingProposal[] = rawBookings.slice(0, LIMITS.maxBookingsPerReply)
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
    .map(b => ({
      customerName: str(b.customerName, LIMITS.customerNameMax),
      customerPhone: str(b.customerPhone, 32),
      serviceName: str(b.serviceName, LIMITS.serviceNameMax),
      providerName: str(b.providerName, LIMITS.customerNameMax),
      branchName: str(b.branchName, LIMITS.customerNameMax),
      bookingTime: str(b.bookingTime, 40),
      address: str(b.address, LIMITS.addressMax),
    }));
  return { reply, intent, bookings };
}

// ─── Booking validation ─────────────────────────────────────────────────────

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function normalizePhone(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.replace(/[\s()\-.]/g, '');
  if (!/^\+?\d{7,15}$/.test(trimmed)) return null;
  return trimmed;
}

/** Match a model-proposed service name to a real tenant item (never invent one). */
export function matchService(name: string | undefined, items: { name: string }[]): string | null {
  if (!name) return null;
  const n = normalizeForMatch(name);
  if (!n) return null;
  const exact = items.find(i => normalizeForMatch(i.name) === n);
  if (exact) return exact.name;
  const partial = items.filter(i => {
    const m = normalizeForMatch(i.name);
    return m.length >= 3 && (m.includes(n) || n.includes(m));
  });
  return partial.length === 1 ? partial[0].name : null;
}

export type BookingCheck =
  | { ok: true; value: { customerName: string | null; customerPhone: string | null; serviceName: string | null; bookingTime: string; providerName: string | null; branchName: string | null; address: string | null } }
  | { ok: false; reason: 'missing_time' | 'bad_time' | 'past' | 'too_far' | 'unknown_service' | 'missing_phone' };

/**
 * Validate a booking the model proposed before writing it. The model's word is
 * never enough: time must be a real future instant with an explicit offset,
 * within the sector's advance window, for a service the tenant actually sells.
 */
export function validateBooking(
  b: BookingProposal,
  ctx: { items: { name: string }[]; now?: Date; maxAdvanceDays?: number | null; requirePhone?: boolean; requireService?: boolean },
): BookingCheck {
  const now = ctx.now ?? new Date();
  if (!b.bookingTime) return { ok: false, reason: 'missing_time' };
  if (!ISO_WITH_OFFSET.test(b.bookingTime)) return { ok: false, reason: 'bad_time' };
  const when = new Date(b.bookingTime);
  if (Number.isNaN(when.getTime())) return { ok: false, reason: 'bad_time' };
  if (when.getTime() < now.getTime() - 5 * 60_000) return { ok: false, reason: 'past' };
  const maxDays = ctx.maxAdvanceDays || LIMITS.defaultMaxAdvanceDays;
  if (when.getTime() > now.getTime() + maxDays * 86_400_000) return { ok: false, reason: 'too_far' };

  let serviceName: string | null = null;
  if (ctx.items.length > 0) {
    serviceName = matchService(b.serviceName, ctx.items);
    if (!serviceName && (ctx.requireService ?? true)) return { ok: false, reason: 'unknown_service' };
  } else {
    serviceName = b.serviceName || null;
  }

  const customerPhone = normalizePhone(b.customerPhone);
  if (ctx.requirePhone && !customerPhone) return { ok: false, reason: 'missing_phone' };

  return {
    ok: true,
    value: {
      customerName: b.customerName || null,
      customerPhone,
      serviceName,
      bookingTime: when.toISOString(),
      providerName: b.providerName || null,
      branchName: b.branchName || null,
      address: b.address || null,
    },
  };
}

// ─── Localised fallbacks ────────────────────────────────────────────────────

export function fallbackReply(kind: 'error' | 'booking_failed' | 'handoff', sample: string): string {
  const ar = isMostlyArabic(sample);
  switch (kind) {
    case 'booking_failed':
      return ar
        ? 'عذراً، لم أتمكن من تأكيد هذا الموعد. هل تود اختيار وقت آخر؟ ويمكن لفريقنا أيضاً التواصل معك.'
        : "Sorry, I couldn't confirm that time. Would you like to pick another slot? Our team can also contact you.";
    case 'handoff':
      return ar
        ? 'تم تحويل محادثتك لفريقنا وسيتواصلون معك في أقرب وقت.'
        : 'I have passed your conversation to our team and they will get back to you shortly.';
    default:
      return ar
        ? 'عذراً، حدث خلل بسيط. ممكن تعيد إرسال رسالتك؟'
        : 'Sorry, something went wrong on my side. Could you send that again?';
  }
}
