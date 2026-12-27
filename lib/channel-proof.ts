/**
 * Proof that a /api/chat request came from one of our own channel webhooks.
 *
 * The chat route keys a conversation to whatever session id it is given. For
 * the website that id is random and private to one browser. For WhatsApp it is
 * "wa:<phone number>" and for Telegram "tg:<bot>:<chat>", which a stranger can
 * guess. Without a check, anyone could post to /api/chat with someone else's
 * number as the session and carry on that customer's conversation, bookings
 * included.
 *
 * So those sessions are accepted only with this header: an HMAC over the exact
 * slug, session and message, keyed from the service role key. That key is
 * already server-only and always set, so this needs no new configuration, and
 * the derived key is used for nothing else.
 */
import crypto from "node:crypto";

export const CHANNEL_PROOF_HEADER = "x-channel-proof";

/** Session prefixes only a webhook may use. */
export function isChannelSession(session: string): boolean {
  return session.startsWith("wa:") || session.startsWith("tg:");
}

function key(): Buffer | null {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) return null;
  return crypto.createHmac("sha256", base).update("automology-channel-proof-v1").digest();
}

export function channelProof(slug: string, session: string, message: string): string | null {
  const k = key();
  if (!k) return null;
  return crypto.createHmac("sha256", k).update(`${slug}\n${session}\n${message}`).digest("hex");
}

export function verifyChannelProof(slug: string, session: string, message: string, proof: string): boolean {
  const expected = channelProof(slug, session, message);
  if (!expected || proof.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(proof), Buffer.from(expected));
}
