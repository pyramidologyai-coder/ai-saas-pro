/**
 * Sending as the platform's own Google Workspace mailbox, through the Gmail API.
 *
 * The master connects the mailbox once on /master (Google sign-in, scope
 * gmail.send plus the address). Google returns a refresh token, stored in
 * platform_mail (0064, server-only). Each send swaps it for a short-lived
 * access token and posts one message. The token can send and nothing else:
 * it cannot read, search or delete the mailbox.
 *
 * Nothing here logs a token, a secret or a message body. Errors carry
 * Google's own description, which never contains either.
 */
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
export const GMAIL_SCOPES = "openid email https://www.googleapis.com/auth/gmail.send";

// What an owner may paste. Google client ids end in this suffix; secrets are
// short and URL-safe. Checked before they go into a URL or a form body.
export const CLIENT_ID_RE = /^[0-9]{6,20}-[a-z0-9]{10,64}\.apps\.googleusercontent\.com$/;
export const CLIENT_SECRET_RE = /^[A-Za-z0-9_-]{16,64}$/;

// One recipient, no display name, no separators. Anything a header could be
// split on (CR, LF, comma, semicolon, angle brackets) fails this.
export const ADDRESS_RE = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;

export type MailConfig = {
  client_id: string | null; client_secret: string | null; refresh_token: string | null;
  sender_email: string | null; sender_name: string; connected_at: string | null;
};

export async function readMailConfig(): Promise<MailConfig | null> {
  const { data } = await supabaseAdmin().from("platform_mail")
    .select("client_id, client_secret, refresh_token, sender_email, sender_name, connected_at")
    .eq("id", true).maybeSingle();
  return (data as MailConfig | null) ?? null;
}

export function authUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GMAIL_SCOPES,
    // offline + consent: without both, Google may return no refresh token on
    // a second connect, and the mailbox would stop sending an hour later.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  });
  return `${AUTH}?${q.toString()}`;
}

/** Exchanges the sign-in code for a refresh token and the address it belongs to. */
export async function exchangeCode(args: {
  code: string; clientId: string; clientSecret: string; redirectUri: string;
}): Promise<{ ok: true; refreshToken: string; email: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: args.code, client_id: args.clientId, client_secret: args.clientSecret,
        redirect_uri: args.redirectUri, grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const d: any = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: String(d?.error_description ?? d?.error ?? res.status).slice(0, 200) };
    if (!d?.refresh_token) return { ok: false, error: "no_refresh_token" };
    if (!String(d?.scope ?? "").includes("gmail.send")) return { ok: false, error: "send_permission_not_granted" };
    // The id_token came straight from Google's token endpoint over TLS, which
    // is the case where OpenID Connect allows reading it without checking its
    // signature. We only want the address, and only if Google verified it.
    const claims = decodeJwtPayload(d?.id_token);
    const email = typeof claims?.email === "string" ? claims.email : "";
    if (!email || claims?.email_verified !== true || !ADDRESS_RE.test(email)) {
      return { ok: false, error: "no_verified_address" };
    }
    return { ok: true, refreshToken: d.refresh_token, email };
  } catch (e: any) {
    return { ok: false, error: String(e?.name === "TimeoutError" ? "timeout" : e?.message ?? e).slice(0, 200) };
  }
}

function decodeJwtPayload(jwt: unknown): any {
  if (typeof jwt !== "string") return null;
  const part = jwt.split(".")[1];
  if (!part) return null;
  try { return JSON.parse(Buffer.from(part, "base64url").toString("utf8")); } catch { return null; }
}

// An access token lasts an hour. Kept per instance so a burst of sends makes
// one token call, not one each; keyed by the refresh token so reconnecting a
// different mailbox never sends with the old one.
let cached: { key: string; token: string; until: number } | null = null;

async function accessToken(cfg: MailConfig): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (!cfg.client_id || !cfg.client_secret || !cfg.refresh_token) return { ok: false, error: "not_connected" };
  const key = crypto.createHash("sha256").update(cfg.refresh_token).digest("hex");
  if (cached && cached.key === key && cached.until > Date.now()) return { ok: true, token: cached.token };
  try {
    const res = await fetch(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.client_id, client_secret: cfg.client_secret,
        refresh_token: cfg.refresh_token, grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const d: any = await res.json().catch(() => null);
    if (!res.ok || !d?.access_token) {
      // invalid_grant means the master revoked access or the token expired;
      // the fix is to connect again, which /master says.
      return { ok: false, error: String(d?.error ?? res.status).slice(0, 100) };
    }
    const ttl = Math.max(60, Number(d.expires_in ?? 3600) - 120) * 1000;
    cached = { key, token: d.access_token, until: Date.now() + ttl };
    return { ok: true, token: d.access_token };
  } catch (e: any) {
    return { ok: false, error: String(e?.name === "TimeoutError" ? "timeout" : e?.message ?? e).slice(0, 100) };
  }
}

/** RFC 2047, so a subject or name with accents or Arabic survives the trip. */
function encodeWord(s: string): string {
  return /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
}

// Header values must never carry a line break: one in a subject would let it
// add headers of its own (a Bcc, say). Names also lose quotes and brackets.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const cleanName = (s: string) => oneLine(s).replace(/["<>\\]/g, "").slice(0, 80);

export function buildMime(a: { fromName: string; fromEmail: string; to: string; subject: string; html: string }): string {
  const body = Buffer.from(a.html, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  return [
    `From: "${encodeWord(cleanName(a.fromName))}" <${a.fromEmail}>`,
    `To: <${a.to}>`,
    `Subject: ${encodeWord(oneLine(a.subject).slice(0, 200))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

export async function sendGmail(cfg: MailConfig, a: { to: string; subject: string; html: string }):
  Promise<{ ok: boolean; error?: string }> {
  if (!cfg.sender_email) return { ok: false, error: "not_connected" };
  if (!ADDRESS_RE.test(a.to)) return { ok: false, error: "bad_address" };
  const tok = await accessToken(cfg);
  if (!tok.ok) return { ok: false, error: `gmail_auth: ${tok.error}` };
  const raw = Buffer.from(buildMime({
    fromName: cfg.sender_name, fromEmail: cfg.sender_email, to: a.to, subject: a.subject, html: a.html,
  }), "utf8").toString("base64url");
  try {
    const res = await fetch(SEND, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tok.token}` },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const d: any = await res.json().catch(() => null);
      if (res.status === 401) cached = null; // revoked mid-hour; next send asks again
      return { ok: false, error: `gmail ${res.status} ${String(d?.error?.message ?? "").slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.name === "TimeoutError" ? "timeout" : e?.message ?? e).slice(0, 200) };
  }
}
