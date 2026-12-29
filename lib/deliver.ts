/**
 * Sends a reply a person wrote in the inbox to the customer, on the channel
 * the conversation came in on.
 *
 * The web page fetches staff replies itself (/api/chat/replies), so nothing is
 * sent for it here. Telegram and WhatsApp have no page to poll: the reply has
 * to be pushed through the business's own connection, the same one the agent
 * answers through.
 *
 * Never throws. The reply is already saved when this runs, so a failed send is
 * reported to the person who wrote it, not turned into an error that would
 * make them write it again.
 */
import { supabaseAdmin } from "@/lib/supabase";
import { sendTelegramText } from "@/lib/telegram";
import { sendWhatsAppText } from "@/lib/whatsapp";

export type Delivery =
  | { ok: true; via: "web" | "telegram" | "whatsapp" }
  | { ok: false; via: string; error: string };

export async function deliverStaffReply(args: {
  tenantId: string;
  channel: string | null;
  session: string | null;
  text: string;
}): Promise<Delivery> {
  const { channel, session, text } = args;
  const via = channel ?? "webchat";
  try {
    if (!channel || channel === "webchat" || channel === "web") return { ok: true, via: "web" };
    const db = supabaseAdmin();

    if (channel === "telegram") {
      // The session is tg:<botId>:<chatId>, written by the Telegram webhook.
      const m = /^tg:(\d+):(-?\d+)$/.exec(session ?? "");
      if (!m) return { ok: false, via, error: "unknown_session" };
      const { data } = await db.rpc("channel_target", { p_provider: "telegram", p_external_id: m[1] });
      const token = (data as { send_token?: string } | null)?.send_token;
      if (!token) return { ok: false, via, error: "not_connected" };
      const r = await sendTelegramText({ token, chatId: Number(m[2]), text });
      return r.ok ? { ok: true, via: "telegram" } : { ok: false, via, error: r.error ?? "send_failed" };
    }

    if (channel === "whatsapp") {
      // The session is wa:<number> and does not say which of the business's
      // numbers it reached, so this uses the business's active one. A business
      // with two WhatsApp numbers would need the number kept on the
      // conversation; none has even one yet.
      const m = /^wa:(\d{5,20})$/.exec(session ?? "");
      if (!m) return { ok: false, via, error: "unknown_session" };
      const { data: cc } = await db.from("channel_connections")
        .select("external_id, send_token")
        .eq("tenant_id", args.tenantId).eq("provider", "whatsapp").eq("status", "active")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!cc?.external_id) return { ok: false, via, error: "not_connected" };
      const token = (cc as any).send_token ?? process.env.WHATSAPP_TOKEN ?? "";
      // Outside 24 hours from the customer's last message WhatsApp refuses free
      // text; the error it gives comes back to the inbox as it is.
      const r = await sendWhatsAppText({ phoneNumberId: cc.external_id, to: m[1], text, token });
      return r.ok ? { ok: true, via: "whatsapp" } : { ok: false, via, error: r.error ?? "send_failed" };
    }

    return { ok: false, via, error: "channel_not_supported" };
  } catch (e: any) {
    return { ok: false, via, error: String(e?.message ?? e).slice(0, 200) };
  }
}
