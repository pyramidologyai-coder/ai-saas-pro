/**
 * /api/channels/telegram?bot=<bot id> — the Telegram Bot API webhook.
 *
 * POST An update from a business's bot. We match it to the business by the
 *      bot's id, run the message through the same brain the website chat uses
 *      (booking, handover, escalation, logging and the wallet all behave the
 *      same), and send the reply back from that business's bot.
 *
 * Security:
 *  - Telegram does not sign the body. Instead, when the webhook is set we hand
 *    Telegram a secret, and it sends that secret back in
 *    X-Telegram-Bot-Api-Secret-Token on every update. The secret is derived
 *    from a platform key and the bot id (lib/telegram.ts), so the bot
 *    id in the URL cannot be used to forge one. It is checked, in constant
 *    time, before the body is parsed.
 *  - Without a platform key (TELEGRAM_WEBHOOK_SECRET, or failing that the
 *    service role key) we refuse everything. There is no traffic
 *    to lose: a bot cannot be connected until the key is set anyway.
 *  - Only private chats are answered. A bot added to a group would otherwise
 *    reply to every member's message, spending the business's wallet.
 *  - The body is capped before it is read into memory as JSON.
 *
 * We answer Telegram 200 for anything we have accepted, even if handling it
 * failed: a non-200 makes Telegram redeliver, and a redelivery would answer the
 * customer twice.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { webhookSecret, sendTelegramText, sendTyping } from "@/lib/telegram";
import { CHANNEL_PROOF_HEADER, channelProof } from "@/lib/channel-proof";

export const runtime = "nodejs";

// A text update is a few hundred bytes. Anything near this is not one.
const MAX_BODY = 64 * 1024;
// Matches the chat route's limit, so we can say so instead of going silent.
const MAX_CHARS = 2000;
const BOT_ID_RE = /^\d{5,16}$/;

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function POST(req: NextRequest) {
  const botId = req.nextUrl.searchParams.get("bot") ?? "";
  if (!BOT_ID_RE.test(botId)) return new NextResponse("not found", { status: 404 });

  const expected = webhookSecret(botId);
  if (!expected) {
    console.warn("telegram webhook: no platform key — refusing");
    return new NextResponse("not configured", { status: 503 });
  }
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!safeEqual(got, expected)) {
    console.warn(`telegram webhook: bad secret for bot ${botId}`);
    return new NextResponse("forbidden", { status: 401 });
  }

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) return new NextResponse("too large", { status: 413 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return new NextResponse("too large", { status: 413 });

  let update: any;
  try {
    update = JSON.parse(raw);
  } catch {
    return NextResponse.json({ received: true }); // nothing we can do with it
  }

  try {
    const m = update?.message;
    // Edits, channel posts, joins and the rest are acknowledged and ignored.
    if (!m || m?.chat?.type !== "private" || typeof m?.chat?.id !== "number") {
      return NextResponse.json({ received: true });
    }
    const chatId: number = m.chat.id;
    let text: string | undefined = typeof m.text === "string" ? m.text.trim() : undefined;
    if (!text) return NextResponse.json({ received: true }); // photos, voice: a later step

    const db = supabaseAdmin();
    const { data: targetJson } = await db.rpc("channel_target", {
      p_provider: "telegram",
      p_external_id: botId,
    });
    const target = targetJson as
      | { tenant_id: string; slug: string; send_token: string | null; agent_slug: string | null }
      | null;
    if (!target?.slug || !target.send_token) {
      console.warn(`telegram: no active connection for bot ${botId}`);
      return NextResponse.json({ received: true });
    }
    const token = target.send_token;

    // Opening a bot sends "/start" (optionally with a deep-link payload). To
    // the agent that is simply someone saying hello.
    if (/^\/start(\s|$)/.test(text)) text = "Hello";

    if (text.length > MAX_CHARS) {
      await sendTelegramText({ token, chatId,
        text: "That message is a little long for me. Could you send it in shorter parts?" });
      return NextResponse.json({ received: true });
    }

    await sendTyping(token, chatId);

    // The session keys the conversation to this Telegram chat, so a thread is
    // continuous the same way a website session is. The bot id is included
    // because a chat id is only unique per bot.
    const session = `tg:${botId}:${chatId}`;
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
          channel: "telegram",
        }),
      });
      const d = await res.json();
      // A refusal has no reply in it, so without this line the customer hears
      // nothing and neither do we.
      if (!res.ok) console.error(`telegram: chat refused ${target.slug}: ${res.status} ${d?.error ?? ""}`);
      reply = typeof d?.reply === "string" ? d.reply : "";
    } catch (e: any) {
      console.error("telegram: chat pipeline failed:", e?.message ?? e);
    }

    if (reply) await sendTelegramText({ token, chatId, text: reply });
  } catch (e: any) {
    // Log, but still return 200 — a redelivery would double-answer the customer.
    console.error("telegram webhook failed:", e?.message ?? e);
  }

  return NextResponse.json({ received: true });
}
