/**
 * Alerts to the owner's devices: Web Push, the browser's own notifications.
 *
 * A push service (Google's for Chrome, Apple's for Safari, Mozilla's for
 * Firefox) only delivers a message signed with the key the browser was given
 * when it subscribed. That key pair is VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if
 * both are set, otherwise one derived from the service role key, the same way
 * lib/telegram.ts derives its webhook secret: it works without anyone adding a
 * variable in Vercel, and the derivation label keeps it from being reused.
 * Changing the key (setting the variables later, or rotating the service role
 * key) makes every subscription useless; each device has to turn alerts on
 * again, and the dead ones are removed on their first failed send.
 *
 * Never throws to the caller. An alert that fails must not break the reply
 * the customer is waiting for.
 */
import crypto from "node:crypto";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase";

// The P-256 group order. A derived private key must be below it; an HMAC output
// is above it about once in four billion tries, and the counter handles that.
const P256_N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");

let cached: { publicKey: string; privateKey: string } | null | undefined;

export function vapidKeys(): { publicKey: string; privateKey: string } | null {
  if (cached !== undefined) return cached;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (pub && priv) return (cached = { publicKey: pub, privateKey: priv });
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) return (cached = null);
  for (let i = 0; i < 8; i++) {
    const d = crypto.createHmac("sha256", base).update(`automology-vapid-v1:${i}`).digest();
    const n = BigInt("0x" + d.toString("hex"));
    if (n === BigInt(0) || n >= P256_N) continue;
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(d);
    return (cached = { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: d.toString("base64url") });
  }
  return (cached = null);
}

export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Alert = { title: string; body: string; url: string; tag?: string };

/** Sends one alert to one device. Returns what the push service said. */
export async function pushTo(target: PushTarget, alert: Alert): Promise<{ ok: boolean; gone: boolean; status?: number }> {
  const keys = vapidKeys();
  if (!keys) return { ok: false, gone: false };
  try {
    const r = await webpush.sendNotification(target, JSON.stringify(alert), {
      // Apple refuses a subject that is not a mailto: or https: address.
      vapidDetails: { subject: "https://automology.com", publicKey: keys.publicKey, privateKey: keys.privateKey },
      // An alert about a waiting customer is useless tomorrow.
      TTL: 60 * 60,
      urgency: "high",
      timeout: 5000,
    });
    return { ok: true, gone: false, status: r.statusCode };
  } catch (e: any) {
    const status = Number(e?.statusCode) || undefined;
    if (status !== 404 && status !== 410) console.error(`push failed ${status ?? ""}: ${String(e?.body ?? e?.message ?? e).slice(0, 200)}`);
    return { ok: false, gone: status === 404 || status === 410, status };
  }
}

/**
 * Alerts everyone at the business who may answer chats, about one
 * conversation. alert_targets() throttles to one alert per conversation every
 * two minutes, and leaves out anyone whose login no longer stands.
 */
export async function alertOwner(args: {
  tenantId: string; conversationId: string; title: string; body: string;
}): Promise<number> {
  try {
    const db = supabaseAdmin();
    const { data, error } = await db.rpc("alert_targets", {
      p_tenant: args.tenantId, p_conversation: args.conversationId, p_login: null,
    });
    if (error || !(data as any)?.ok) return 0;
    const d = data as { slug: string; targets: PushTarget[] };
    if (!d.targets?.length) return 0;
    const alert: Alert = {
      title: args.title.slice(0, 80),
      body: args.body.slice(0, 160),
      url: `/dashboard/${d.slug}/inbox?c=${args.conversationId}`,
      // One notification per conversation: a newer alert replaces the older one
      // on the device instead of stacking.
      tag: args.conversationId,
    };
    return await sendAll(d.targets, alert);
  } catch (e: any) {
    console.error("alertOwner failed:", e?.message ?? e);
    return 0;
  }
}

/** Sends to every target together, records each result, returns how many arrived. */
export async function sendAll(targets: PushTarget[], alert: Alert): Promise<number> {
  const db = supabaseAdmin();
  const results = await Promise.all(targets.slice(0, 20).map(async t => {
    const r = await pushTo(t, alert);
    await db.rpc("push_result", { p_endpoint: t.endpoint, p_ok: r.ok, p_gone: r.gone });
    return r.ok;
  }));
  return results.filter(Boolean).length;
}
