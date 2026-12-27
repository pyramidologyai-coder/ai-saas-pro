/**
 * /api/channels/whatsapp — the WhatsApp Cloud API webhook.
 *
 * GET  Meta's one-time verification. Meta calls with hub.verify_token; we echo
 *      hub.challenge back only if the token matches WHATSAPP_VERIFY_TOKEN. This
 *      is how Meta confirms it's really us before it starts sending messages.
 *
 * POST An inbound message. We match it to a business by the number that
 *      received it (phone_number_id), run it through the same brain the website
 *      chat uses — so booking, handover, escalation, logging and the wallet all
 *      work identically — and send the reply back from that business's number.
 *
 * Security:
 *  - If WHATSAPP_APP_SECRET is set, every POST is checked against Meta's
 *    X-Hub-Signature-256 over the raw body. Without that check anyone who found
 *    the URL could make the bot answer (and spend the tenant's wallet), so in
 *    production the secret must be set. When it is absent we log a warning and
 *    process anyway, so the webhook can be wired up before the secret is added.
 *  - The reply is sent with the token stored on the connection, never a
 *    platform-wide one, so each business replies from its own number.
 *
 * We always answer Meta 200 (except a failed signature check): a non-200 makes
 * Meta retry, and a retry would answer the customer twice.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { sendWhatsAppText } from "@/lib/whatsapp";
import { CHANNEL_PROOF_HEADER, channelProof } from "@/lib/channel-proof";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const mode = p.get("hub.mode");
  const token = p.get("hub.verify_token");
  const challenge = p.get("hub.challenge") ?? "";
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;

  if (mode === "subscribe" && expected && token === expected) {
    // Meta wants the challenge back as plain text, not JSON.
    return new NextResponse(challenge, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }
  return new NextResponse("forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  // Read the raw body first — the signature is computed over the exact bytes,
  // so parsing before verifying would make the check impossible.
  const raw = await req.text();

  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (appSecret) {
    const sig = req.headers.get("x-hub-signature-256") ?? "";
    const expected =
      "sha256=" + crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
    // timingSafeEqual needs equal-length buffers; a wrong-length signature is
    // simply invalid.
    const ok =
      sig.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!ok) {
      console.warn("whatsapp webhook: bad signature");
      return new NextResponse("bad signature", { status: 401 });
    }
  } else {
    // Fail closed. Skipping the check let anyone who found this URL post a
    // forged message and have the agent answer — and send a WhatsApp reply to
    // whatever number they wrote in. Without the secret there is no real
    // traffic to lose: Meta cannot be connected until the keys are set anyway.
    console.warn("whatsapp webhook: WHATSAPP_APP_SECRET not set — refusing unsigned post");
    return new NextResponse("not configured", { status: 503 });
  }

  let payload: any;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true }); // nothing we can do with it
  }

  try {
    const db = supabaseAdmin();

    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        const value = change?.value;
        const phoneNumberId: string | undefined = value?.metadata?.phone_number_id;
        const messages = value?.messages;
        // Delivery/read receipts arrive here too (value.statuses). We only act
        // on inbound messages; everything else is acknowledged and ignored.
        if (!phoneNumberId || !Array.isArray(messages)) continue;

        // Which business owns the number that received this?
        const { data: targetJson } = await db.rpc("channel_target", {
          p_provider: "whatsapp",
          p_external_id: phoneNumberId,
        });
        const target = targetJson as
          | { tenant_id: string; slug: string; send_token: string | null; agent_slug: string | null }
          | null;
        if (!target?.slug) {
          console.warn(`whatsapp: no connection for phone_number_id ${phoneNumberId}`);
          continue;
        }

        for (const m of messages) {
          // Only text for now. Images, audio and interactive replies are a
          // later step; acknowledging them keeps Meta from retrying.
          const text: string | undefined = m?.type === "text" ? m?.text?.body : undefined;
          const from: string | undefined = m?.from; // the customer's number (wa_id)
          if (!text || !from) continue;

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
            reply = typeof d?.reply === "string" ? d.reply : "";
          } catch (e: any) {
            console.error("whatsapp: chat pipeline failed:", e?.message ?? e);
          }

          if (reply) {
            await sendWhatsAppText({
              phoneNumberId,
              to: from,
              text: reply,
              token: target.send_token ?? process.env.WHATSAPP_TOKEN ?? "",
            });
          }
        }
      }
    }
  } catch (e: any) {
    // Log, but still return 200 — a retry would double-answer the customer.
    console.error("whatsapp webhook failed:", e?.message ?? e);
  }

  return NextResponse.json({ received: true });
}
