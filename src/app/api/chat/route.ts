export const maxDuration = 60;
export const runtime = 'nodejs';

import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { processIncomingMessage } from '@/lib/ai-agent';
import { createBooking } from '@/lib/bookings';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import { BoundedRateLimiter } from '@/lib/rate-limiter';
import { fallbackReply, sanitizeHistory, LIMITS } from '@/lib/agent/guardrails';
import { sanitizeText } from '@/lib/agent/text';
import {
  getPublicChatSigningSecret,
  getTrustedPublicChatRequestHost,
  isLocalPublicChatHost,
  isValidPublicChatTenantId,
  normalizePublicChatHost,
  verifyPublicChatToken,
} from '@/lib/public-chat-token';

/**
 * Public web-chat endpoint (AI receptionist).
 *
 * Security checklist:
 *  - Input: body size cap, strict types, message/history length caps.
 *  - Tenant: tenantId is bound to a signed, host-bound, short-lived token
 *    (x-public-chat-token) and to the tenant's own domain.
 *  - Abuse: per-IP and per-tenant rate limits (bounded memory) + plan quota.
 *  - History: the response returns a server-signed sessionId. When the client
 *    sends it back, history is loaded server-side (scoped to tenant + session)
 *    and client-sent history is ignored, so earlier assistant turns cannot be
 *    forged. Unsigned or foreign session ids start a fresh session.
 *  - supabaseAdmin is used because anonymous visitors have no JWT; every query
 *    is filtered by the token-verified tenantId (BOLA boundary).
 */

const MAX_BODY_BYTES = 32 * 1024;
const SESSION_RE = /^([A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/;
// Dev-only fallback so local chat works without PUBLIC_CHAT_TOKEN_SECRET.
const DEV_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const BLOCKED_TENANT_IDS = new Set(['13814bff-a653-439a-8891-2c5a81124eb8']);

const ipLimiter = new BoundedRateLimiter(15, 60_000);        // 15 msgs/min per IP
const tenantLimiter = new BoundedRateLimiter(240, 60_000);   // 240 msgs/min per tenant (cost ceiling)

/**
 * Web-chat sessions are server-issued and HMAC-signed with the tenant id, so a
 * client can neither pick a guessable id nor replay one against another tenant.
 */
function sessionSecret(): string | null {
  return getPublicChatSigningSecret() || (process.env.NODE_ENV !== 'production' ? DEV_SESSION_SECRET : null);
}

function signSession(tenantId: string, nonce: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`web-session:${tenantId}:${nonce}`).digest('base64url');
}

function issueSession(tenantId: string, secret: string) {
  const nonce = crypto.randomBytes(18).toString('base64url');
  return { nonce, token: `${nonce}.${signSession(tenantId, nonce, secret)}` };
}

function verifySession(raw: unknown, tenantId: string, secret: string) {
  if (typeof raw !== 'string') return null;
  const m = SESSION_RE.exec(raw);
  if (!m) return null;
  const expected = Buffer.from(signSession(tenantId, m[1], secret));
  const given = Buffer.from(m[2]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return { nonce: m[1], token: raw };
}

function clientIp(req: Request): string {
  // First hop of x-forwarded-for is the client on Vercel; fall back to x-real-ip.
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return (xff || req.headers.get('x-real-ip') || 'unknown').slice(0, 64);
}

export async function POST(req: Request) {
  let message = '';
  try {
    // 1. Rate limit before doing any work (Denial-of-Wallet protection).
    if (!ipLimiter.check(clientIp(req))) {
      return NextResponse.json({ replyMessage: 'عذراً، لقد تجاوزت الحد المسموح من الرسائل في الدقيقة. يرجى الانتظار قليلاً.' }, { status: 429 });
    }

    // 2. Parse and validate the body.
    const declared = Number(req.headers.get('content-length') || 0);
    if (declared > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large' }, { status: 413 });

    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      body = parsed;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const tenantId = body.tenantId;
    if (typeof tenantId !== 'string' || !isValidPublicChatTenantId(tenantId) || BLOCKED_TENANT_IDS.has(tenantId)) {
      return NextResponse.json({ error: 'Valid Tenant ID is required' }, { status: 400 });
    }
    if (typeof body.message !== 'string' || !body.message.trim()) {
      return NextResponse.json({ error: 'Invalid message' }, { status: 400 });
    }
    message = sanitizeText(body.message, LIMITS.messageMax);
    if (!message) return NextResponse.json({ error: 'Invalid message' }, { status: 400 });

    // 3. Verify the signed public-chat token and host binding.
    const requestHost = getTrustedPublicChatRequestHost(req.headers);
    const localDevBypass = process.env.NODE_ENV !== 'production' && isLocalPublicChatHost(requestHost);

    if (!localDevBypass) {
      if (!requestHost) {
        return NextResponse.json({ error: 'Forbidden: Untrusted request host.' }, { status: 403 });
      }
      const token = req.headers.get('x-public-chat-token');
      const verification = verifyPublicChatToken({ token, tenantId, host: requestHost });
      if (!verification.ok) {
        const status = verification.reason === 'missing_secret' ? 503 : token ? 403 : 401;
        return NextResponse.json({ error: 'Forbidden: Invalid public chat token.' }, { status });
      }
    }

    const secret = sessionSecret();
    if (!secret) return NextResponse.json({ error: 'Chat sessions are not configured.' }, { status: 503 });
    const resumed = verifySession(body.sessionId, tenantId, secret);
    const session = resumed || issueSession(tenantId, secret);
    const sessionId = session.token;
    const sessionKey = `web:${session.nonce}`;

    if (!tenantLimiter.check(tenantId)) {
      return NextResponse.json({ replyMessage: fallbackReply('handoff', message) }, { status: 429 });
    }

    const supabaseAdmin = getSupabaseAdminClient();

    // 4. Tenant status, domain binding and quota.
    const { data: tenant } = await supabaseAdmin
      .from('tenants')
      .select('id, status, subscription_tier, custom_domain')
      .eq('id', tenantId)
      .single();

    if (!tenant) return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });
    if (tenant.status === 'suspended') {
      return NextResponse.json({ replyMessage: 'عذراً يا فندم، يتم الآن الصيانة الدورية للنظام. برجاء التواصل معنا هاتفياً أو ترك رسالتك.' }, { status: 403 });
    }

    const browserSourceHost = normalizePublicChatHost(req.headers.get('origin') || req.headers.get('referer'));
    const tenantDomain = normalizePublicChatHost(tenant.custom_domain);
    const appHost = normalizePublicChatHost(process.env.NEXT_PUBLIC_APP_URL);
    const hostMatchesTenantDomain = Boolean(tenantDomain && requestHost === tenantDomain);
    const hostMatchesAppHost = Boolean(appHost && requestHost === appHost);

    if (!localDevBypass && !hostMatchesTenantDomain && !hostMatchesAppHost) {
      return NextResponse.json({ error: 'Forbidden: Invalid tenant domain.' }, { status: 403 });
    }
    if (!localDevBypass && browserSourceHost && browserSourceHost !== requestHost) {
      return NextResponse.json({ error: 'Forbidden: Invalid tenant origin.' }, { status: 403 });
    }

    const { count: aiMessageCount } = await supabaseAdmin
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('sender', 'outgoing');

    const tier = tenant.subscription_tier || 'trial';
    const limit = tier === 'pro' ? 5000 : tier === 'basic' ? 1000 : 100;
    if ((aiMessageCount || 0) >= limit) {
      return NextResponse.json({ replyMessage: 'عذراً يا فندم، يتم الآن تحويل محادثتك لموظف الاستقبال (بسبب ضغط الرسائل). برجاء ترك استفسارك وسنقوم بالرد عليك في أقرب وقت ممكن.', sessionId }, { status: 403 });
    }

    // 5. History: server-side for known sessions; sanitised client history otherwise.
    let history;
    if (resumed) {
      const { data: rows } = await supabaseAdmin
        .from('messages')
        .select('sender, text')
        .eq('tenant_id', tenantId)
        .eq('session_id', sessionKey)
        .order('created_at', { ascending: false })
        .limit(LIMITS.historyMaxItems);
      history = sanitizeHistory((rows || []).reverse());
    } else {
      history = sanitizeHistory(body.history);
    }

    await supabaseAdmin.from('messages').insert({ tenant_id: tenantId, session_id: sessionKey, sender: 'incoming', text: message });

    // 6. AI response.
    const response = await processIncomingMessage(message, tenantId, history, undefined, supabaseAdmin, { channel: 'web' });
    let replyMessage = response.replyMessage;

    // 7. Record validated bookings. If nothing could be saved, never let the
    //    customer believe they are booked.
    if (!response.emergency && (response.intent === 'book' || response.intent === 'order') && response.bookings?.length) {
      const b = response.bookings[0];
      const saved = b.bookingTime && b.customerPhone
        ? await createBooking({
            tenant_id: tenantId,
            customer_name: b.customerName || 'عميل (ويب شات)',
            customer_phone: b.customerPhone,
            booking_time: b.bookingTime,
            service_name: b.serviceName || 'استشارة',
            provider_name: b.providerName,
            source: 'web',
          }, supabaseAdmin)
        : null;
      if (!saved) replyMessage = fallbackReply('booking_failed', message);
    }

    await supabaseAdmin.from('messages').insert({ tenant_id: tenantId, session_id: sessionKey, sender: 'outgoing', text: replyMessage });
    const usage = await supabaseAdmin.rpc('increment_message_usage', { p_tenant_id: tenantId });
    if (usage.error) console.warn('[CHAT] usage counter failed:', usage.error.code);

    return NextResponse.json({ replyMessage, sessionId });
  } catch (error) {
    console.error('[CHAT ERROR]:', (error as Error)?.message || error);
    return NextResponse.json({ replyMessage: fallbackReply('error', message) }, { status: 500 });
  }
}
