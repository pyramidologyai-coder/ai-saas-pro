/**
 * Talking to the Telegram Bot API.
 *
 * Each business brings its own bot (made with @BotFather), so replies come from
 * the business's bot rather than one platform bot. The bot token is passed in
 * by the caller — read from the channel_connections row, never from the model.
 *
 * The token is part of every request URL (that is how the Bot API works), so
 * nothing here ever logs a URL or an error object that might carry one. Only
 * Telegram's status and its own error description are logged.
 *
 * A send failure is returned, not thrown: the inbound webhook must still answer
 * Telegram with 200, or Telegram redelivers and the customer is answered twice.
 */
import crypto from "node:crypto";

const API = "https://api.telegram.org";

// The shape BotFather issues: the bot's numeric id, a colon, then the secret.
// Checked before the token goes anywhere, so a pasted sentence or a megabyte
// never reaches a URL.
export const BOT_TOKEN_RE = /^(\d{5,16}):[A-Za-z0-9_-]{30,64}$/;

// Telegram rejects a message over 4096 characters outright.
const MAX_TEXT = 4096;

type TgResult<T> = { ok: true; result: T } | { ok: false; error: string };

async function call<T>(token: string, method: string, body: unknown): Promise<TgResult<T>> {
  if (!BOT_TOKEN_RE.test(token)) return { ok: false, error: "bad_token" };
  try {
    const res = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
    });
    const d: any = await res.json().catch(() => null);
    if (!res.ok || !d?.ok) {
      const why = String(d?.description ?? res.statusText ?? "failed").slice(0, 200);
      console.error(`telegram ${method} ${res.status}: ${why}`);
      return { ok: false, error: `${res.status} ${why}` };
    }
    return { ok: true, result: d.result as T };
  } catch (e: any) {
    // e.message from fetch does not include the URL, but keep it short anyway.
    const why = String(e?.name === "TimeoutError" ? "timeout" : e?.message ?? e).slice(0, 200);
    console.error(`telegram ${method} failed: ${why}`);
    return { ok: false, error: why };
  }
}

/** Who the token belongs to. Used to validate a token before it is stored. */
export async function getMe(token: string) {
  return call<{ id: number; is_bot: boolean; username?: string; first_name?: string }>(
    token, "getMe", {});
}

/**
 * The secret Telegram echoes back in X-Telegram-Bot-Api-Secret-Token on every
 * update. Derived from the platform key and the bot id, so nothing extra is
 * stored per connection, and one leaked bot secret says nothing about another.
 * Base64url fits Telegram's allowed alphabet (A-Z, a-z, 0-9, _ and -).
 *
 * The platform key is TELEGRAM_WEBHOOK_SECRET if set, otherwise one derived
 * from the service role key, which is already server-only and always set. The
 * fallback exists so Telegram works without anyone adding a variable in Vercel;
 * the derivation label keeps it from being reused for anything else. Changing
 * either key (setting TELEGRAM_WEBHOOK_SECRET later, or rotating the service
 * role key) changes every bot's secret, so each bot must be reconnected from
 * the dashboard afterwards.
 */
function platformKey(): string | Buffer | null {
  const own = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (own && own.length >= 32) return own;
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) return null;
  return crypto.createHmac("sha256", base).update("automology-telegram-webhook-v1").digest();
}

export function telegramKeySource(): "own" | "derived" | null {
  const own = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (own && own.length >= 32) return "own";
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? "derived" : null;
}

export function webhookSecret(botId: string): string | null {
  const key = platformKey();
  if (!key) return null;
  return crypto.createHmac("sha256", key).update(`telegram:${botId}`).digest("base64url");
}

/** Point the bot at our webhook. Only private messages are asked for. */
export async function setWebhook(token: string, url: string, secret: string) {
  return call<boolean>(token, "setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message"],
    // A bot that sat unconnected may have a backlog; answering week-old
    // messages all at once would confuse the customers who sent them.
    drop_pending_updates: true,
  });
}

/** Shows "typing..." while the agent thinks. Best effort; failures are ignored. */
export async function sendTyping(token: string, chatId: number) {
  await call(token, "sendChatAction", { chat_id: chatId, action: "typing" });
}

export async function sendTelegramText(args: {
  token: string;
  chatId: number;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!args.text) return { ok: false, error: "nothing_to_send" };
  // Our replies are far shorter, but a runaway one should be trimmed, not bounce.
  const text = args.text.length > MAX_TEXT ? args.text.slice(0, MAX_TEXT - 3) + "..." : args.text;
  // Plain text, no parse_mode: the reply is model output, and Markdown or HTML
  // parsing would let a stray asterisk or angle bracket make the send fail.
  const r = await call(args.token, "sendMessage", {
    chat_id: args.chatId,
    text,
    link_preview_options: { is_disabled: true },
  });
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}
