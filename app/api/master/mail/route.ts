/**
 * /api/master/mail — the platform mailbox. Master password only.
 *
 * GET   whether a mailbox is connected, which address, and the redirect URI to
 *       paste into Google Cloud. Never the client secret or the refresh token.
 * POST  { action: "save_client", client_id, client_secret, sender_name? }
 *       { action: "test", to }          send one test email
 *       { action: "disconnect" }        forget the refresh token
 *
 * Checked here as well as in the middleware, as /api/master does: the mailbox
 * can email anyone as Automology, so a tenant reaching this would be serious.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { AUTH_COOKIE, verifiedMaster } from "@/lib/auth";
import { CLIENT_ID_RE, CLIENT_SECRET_RE, ADDRESS_RE, readMailConfig, sendGmail } from "@/lib/gmail";

// The same check /api/master makes, including the session's expiry.
const isMaster = (req: NextRequest) => verifiedMaster(req.cookies.get(AUTH_COOKIE)?.value);

const deny = () => NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });

// Test sends go to any address the master types. Few are ever needed, so a
// small per-instance brake is enough to stop a stuck button becoming a flood.
let tests: { n: number; reset: number } = { n: 0, reset: 0 };

export async function GET(req: NextRequest) {
  if (!(await isMaster(req))) return deny();
  const cfg = await readMailConfig().catch(() => null);
  return NextResponse.json({
    ok: true,
    connected: !!(cfg?.refresh_token && cfg.sender_email),
    sender_email: cfg?.sender_email ?? null,
    sender_name: cfg?.sender_name ?? "Automology",
    client_set: !!(cfg?.client_id && cfg.client_secret),
    connected_at: cfg?.connected_at ?? null,
    redirect_uri: `${req.nextUrl.origin}/api/master/mail/callback`,
  });
}

export async function POST(req: NextRequest) {
  if (!(await isMaster(req))) return deny();
  const body = await req.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";
  const db = supabaseAdmin();

  try {
    if (action === "save_client") {
      const clientId = typeof body?.client_id === "string" ? body.client_id.trim() : "";
      const clientSecret = typeof body?.client_secret === "string" ? body.client_secret.trim() : "";
      const name = typeof body?.sender_name === "string" ? body.sender_name.trim().slice(0, 80) : "";
      if (!CLIENT_ID_RE.test(clientId)) return NextResponse.json({ ok: false, reason: "bad_client_id" }, { status: 400 });
      if (!CLIENT_SECRET_RE.test(clientSecret)) return NextResponse.json({ ok: false, reason: "bad_client_secret" }, { status: 400 });
      // A new client invalidates the old refresh token, so drop it rather than
      // keep one that will fail on the next send.
      const { error } = await db.from("platform_mail").upsert({
        id: true, client_id: clientId, client_secret: clientSecret,
        refresh_token: null, sender_email: null, connected_at: null,
        ...(name ? { sender_name: name } : {}),
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }

    if (action === "disconnect") {
      const { error } = await db.from("platform_mail")
        .update({ refresh_token: null, sender_email: null, connected_at: null, updated_at: new Date().toISOString() })
        .eq("id", true);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }

    if (action === "test") {
      const to = typeof body?.to === "string" ? body.to.trim() : "";
      if (!ADDRESS_RE.test(to)) return NextResponse.json({ ok: false, reason: "bad_address" }, { status: 400 });
      const now = Date.now();
      if (tests.reset < now) tests = { n: 0, reset: now + 60_000 };
      if (++tests.n > 5) return NextResponse.json({ ok: false, reason: "slow_down" }, { status: 429 });
      const cfg = await readMailConfig();
      if (!cfg?.refresh_token) return NextResponse.json({ ok: false, reason: "not_connected" }, { status: 400 });
      const r = await sendGmail(cfg, {
        to, subject: "Automology test email",
        html: "<p>This is a test from the Automology platform mailbox. If you can read it, email is working.</p>",
      });
      return NextResponse.json(r.ok ? { ok: true } : { ok: false, reason: "send_failed", detail: r.error }, { status: r.ok ? 200 : 502 });
    }

    return NextResponse.json({ ok: false, reason: "unknown_action" }, { status: 400 });
  } catch (e: any) {
    console.error("master mail failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
