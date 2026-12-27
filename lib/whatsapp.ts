/**
 * Sending a WhatsApp message through the WhatsApp Cloud API.
 *
 * The reply is sent from the business's own number (its phone_number_id) with
 * the token that business authorised, so each tenant's messages come from their
 * own WhatsApp line. The token is passed in by the caller — it is read from the
 * channel_connections row, never from the model and never logged.
 *
 * A send failure is returned, not thrown: an inbound webhook must still answer
 * Meta with 200, or Meta retries and the customer is answered twice.
 */

import crypto from "node:crypto";

// v21.0 is retired by Meta on 21 Jan 2027 (per the deprecation trackers; check
// developers.facebook.com/docs/graph-api/changelog/versions). v23.0 runs to
// Oct 2027. GRAPH_API_VERSION overrides it without a code change.
const GRAPH_VERSION = process.env.GRAPH_API_VERSION ?? "v23.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

// What we accept from an owner before it goes anywhere near a URL or header.
export const PHONE_ID_RE = /^\d{5,32}$/;
export const WABA_ID_RE = /^\d{5,32}$/;
export const ACCESS_TOKEN_RE = /^[A-Za-z0-9_\-.|]{20,1024}$/;
export const APP_SECRET_RE = /^[a-f0-9]{32}$/i;

/**
 * The verify token Meta must echo when the callback URL is saved. One per
 * number, derived from the service role key so nothing extra is stored and no
 * variable needs setting. It only proves the URL is ours at setup time; every
 * real message is checked against the app secret instead.
 */
export function verifyTokenFor(phoneNumberId: string): string | null {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) return null;
  const k = crypto.createHmac("sha256", base).update("automology-whatsapp-verify-v1").digest();
  return crypto.createHmac("sha256", k).update(`wa:${phoneNumberId}`).digest("base64url").slice(0, 32);
}

/**
 * Proves the token can act for this number before it is stored, and returns
 * the number as WhatsApp displays it. Errors carry Meta's message, never the
 * token.
 */
export async function lookupPhoneNumber(phoneNumberId: string, token: string):
  Promise<{ ok: true; display: string | null; name: string | null } | { ok: false; error: string }> {
  try {
    const res = await fetch(
      `${GRAPH}/${phoneNumberId}?fields=display_phone_number,verified_name`,
      { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) },
    );
    const d: any = await res.json().catch(() => null);
    if (!res.ok) {
      const why = String(d?.error?.message ?? res.statusText).slice(0, 200);
      console.error(`whatsapp lookup ${res.status}: ${why}`);
      return { ok: false, error: why };
    }
    return { ok: true, display: d?.display_phone_number ?? null, name: d?.verified_name ?? null };
  } catch (e: any) {
    return { ok: false, error: String(e?.name === "TimeoutError" ? "timeout" : e?.message ?? e).slice(0, 200) };
  }
}

/**
 * Subscribes the business's app to its WhatsApp Business Account. Without it
 * Meta accepts the callback URL but delivers nothing, which looks exactly like
 * a broken webhook.
 */
export async function subscribeApp(wabaId: string, token: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${GRAPH}/${wabaId}/subscribed_apps`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const d: any = await res.json().catch(() => null);
      const why = String(d?.error?.message ?? res.statusText).slice(0, 200);
      console.error(`whatsapp subscribe ${res.status}: ${why}`);
      return { ok: false, error: why };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e).slice(0, 200) };
  }
}

export async function sendWhatsAppText(args: {
  phoneNumberId: string;   // the business's WhatsApp number id (the external_id we matched on)
  to: string;              // the customer's wa_id (their number, digits only)
  text: string;
  token: string;           // the business's WhatsApp access token
}): Promise<{ ok: boolean; error?: string }> {
  if (!args.token) return { ok: false, error: "no_token" };
  if (!args.to || !args.text) return { ok: false, error: "nothing_to_send" };

  // WhatsApp rejects a body over 4096 characters outright. Our replies are far
  // shorter, but a runaway reply should be trimmed, not bounce the whole send.
  const body = args.text.length > 4096 ? args.text.slice(0, 4093) + "..." : args.text;

  try {
    const res = await fetch(
      `${GRAPH}/${args.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${args.token}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: args.to,
          type: "text",
          text: { preview_url: false, body },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) {
      const t = await res.text();
      console.error(`whatsapp send ${res.status}: ${t}`);
      return { ok: false, error: `${res.status} ${t}`.slice(0, 300) };
    }
    return { ok: true };
  } catch (e: any) {
    console.error("whatsapp send failed:", e?.message ?? e);
    return { ok: false, error: String(e?.message ?? e).slice(0, 300) };
  }
}
