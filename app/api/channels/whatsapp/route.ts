/**
 * /api/channels/whatsapp[?n=<phone_number_id>] — the WhatsApp Cloud API webhook.
 *
 * GET  Meta's one-time verification. Meta calls with hub.verify_token; we echo
 *      hub.challenge back only if the token matches. This is how Meta confirms
 *      it's really us before it starts sending messages.
 *
 * POST An inbound message. We match it to a business by the number that
 *      received it (phone_number_id), run it through the same brain the website
 *      chat uses — so booking, handover, escalation, logging and the wallet all
 *      work identically — and send the reply back from that business's number.
 *
 * Two ways in (0061):
 *  - Per business, with ?n=<phone_number_id>. The business connected its own
 *    Meta app, and its app secret is stored on the connection. The number in
 *    the URL says which secret to check before the body is read, the verify
 *    token is derived per number (lib/whatsapp.ts), and any message in the
 *    payload for a different number is ignored, so one business's app cannot
 *    speak for another's. Nothing has to be set in Vercel for this.
 *  - Platform, without ?n. One Meta app for everyone, verified with
 *    WHATSAPP_APP_SECRET and WHATSAPP_VERIFY_TOKEN. Kept for when Automology
 *    becomes a Meta Tech Provider.
 *
 * Security:
 *  - Every POST is checked against Meta's X-Hub-Signature-256 over the raw
 *    body, in constant time, before parsing. Without a secret to check against
 *    we refuse: skipping the check would let anyone who found the URL make the
 *    bot answer, spend the tenant's wallet, and send a WhatsApp message to
 *    whatever number they wrote in.
 *  - The body is capped before it is read.
 *  - The reply is sent with the token stored on the connection, so each
 *    business replies from its own number.
 *
 * We always answer Meta 200 once the signature is good: a non-200 makes Meta
 * retry, and a retry would answer the customer twice.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { sendWhatsAppText, verifyTokenFor, PHONE_ID_RE } from "@/lib/whatsapp";
import { CHANNEL_PROOF_HEADER, channelProof } from "@/lib/channel-proof";

export const runtime = "nodejs";

// Meta batches, but a real delivery is a few kilobytes.
const MAX_BODY = 256 * 1024;
// Matches the chat route's limit, so we can say so instead of going silent.
const MAX_CHARS = 2000;

type Target = {
  tenant_id: string; slug: string; send_token: string | null;
  app_secret: string | null; agent_slug: string | null;
};

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function targetFor(db: ReturnType<typeof supabaseAdmin>, phoneNumberId: string) {
  const { data } = await db.rpc("channel_target", {
    p_provider: "whatsapp",
    p_external_id: phoneNumberId,
  });
  return (data as Target | null) ?? null;
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const mode = p.get("hub.mode");
  const token = p.get("hub.verify_token") ?? "";
  const challenge = p.get("hub.challenge") ?? "";
  const n = p.get("n");

  const expected = n !== null
    ? (PHONE_ID_RE.test(n) ? verifyTokenFor(n) : null)
    : process.env.WHATSAPP_VERIFY_TOKEN ?? null;

  // Meta's challenge is a number. Echoing anything else back would make this
  // URL a reflector for whatever a caller put in it.
  if (mode === "subscribe" && expected && safeEqual(token, expected)
      && /^[A-Za-z0-9_-]{1,128}$/.test(challenge)) {
    // Meta wants the challenge back as plain text, not JSON.
    return new NextResponse(challenge, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }
  return new NextResponse("forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const n = req.nextUrl.searchParams.get("n");
  if (n !== null && !PHONE_ID_RE.test(n)) return new NextResponse("not found", { status: 404 });

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return new NextResponse("too large", { status: 413 });

  // Read the raw body first — the signature is computed over the exact bytes,
  // so parsing before verifying would make the check impossible.
  const raw = await req.text();
  if (raw.length > MAX_BODY) return new NextResponse("too large", { status: 413 });

  const db = supabaseAdmin();

  // Which secret signs this post? Per business: the one stored on the number's
  // connection (falling back to the platform secret for a number connected
  // through the platform app). Platform: the environment's.
  let pinned: Target | null = null;
  let appSecret: string | undefined;
  if (n !== null) {
    pinned = await targetFor(db, n);
    if (!pinned?.slug) return new NextResponse("not found", { status: 404 });
    appSecret = pinned.app_secret ?? process.env.WHATSAPP_APP_SECRET;
  } else {
    appSecret = process.env.WHATSAPP_APP_SECRET;
  }
  if (!appSecret) {
    console.warn("whatsapp webhook: no app secret for this post — refusing");
    return new NextResponse("not configured", { status: 503 });
  }

  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
  if (!safeEqual(sig, expected)) {
    console.warn(`whatsapp webhook: bad signature${n ? ` for ${n}` : ""}`);
    return new NextResponse("bad signature", { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true }); // nothing we can do with it
  }

  try {
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        const value = change?.value;
        const phoneNumberId: string | undefined = value?.metadata?.phone_number_id;
        const messages = value?.messages;
        // Delivery/read receipts arrive here too (value.statuses). We only act
        // on inbound messages; everything else is acknowledged and ignored.
        if (!phoneNumberId || !Array.isArray(messages)) continue;

        // A post signed with one business's secret may only act for that
        // business's number.
        if (n !== null && phoneNumberId !== n) {
          console.warn(`whatsapp: post for ${n} named ${phoneNumberId} — ignored`);
          continue;
        }

        // Which business owns the number that received this?
        const target = pinned ?? await targetFor(db, phoneNumberId);
        if (!target?.slug) {
          console.warn(`whatsapp: no connection for phone_number_id ${phoneNumberId}`);
          continue;
        }
        const token = target.send_token ?? process.env.WHATSAPP_TOKEN ?? "";

        for (const m of messages) {
          // Only text for now. Images, audio and interactive replies are a
          // later step; acknowledging them keeps Meta from retrying.
          const text: string | undefined = m?.type === "text" ? m?.text?.body : undefined;
          const from: string | undefined = m?.from; // the customer's number (wa_id)
          if (!text || !from || !/^\d{5,20}$/.test(from)) continue;

          if (text.length > MAX_CHARS) {
            await sendWhatsAppText({ phoneNumberId, to: from, token,
              text: "That message is a little long for me. Could you send it in shorter parts?" });
            continue;
          }

          // The session keys the conversation to this customer's number, so a
          // WhatsApp thread is continuous the same way a website session is.
          const session = `wa:${from}`;
          let reply = "";
          try {
            const res = await fetch(`${req.nextUrl.origin}/api/chat`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                [CHANNEL_PROOF_HEADER]: channelProof(target.slug, session, text) ?? "",
              },
              body: JSON.stringify({
                slug: target.slug,
                session,
                message: text,
                agent: target.agent_slug ?? undefined,
                channel: "whatsapp",
              }),
            });
            const d = await res.json();
            // A refusal has no reply in it, so without this line the customer hears
            // nothing and neither do we.
            if (!res.ok) console.error(`whatsapp: chat refused ${target.slug}: ${res.status} ${d?.error ?? ""}`);
            reply = typeof d?.reply === "string" ? d.reply : "";
          } catch (e: any) {
            console.error("whatsapp: chat pipeline failed:", e?.message ?? e);
          }

          if (reply) await sendWhatsAppText({ phoneNumberId, to: from, text: reply, token });
        }
      }
    }
  } catch (e: any) {
    // Log, but still return 200 — a retry would double-answer the customer.
    console.error("whatsapp webhook failed:", e?.message ?? e);
  }

  return NextResponse.json({ received: true });
}
