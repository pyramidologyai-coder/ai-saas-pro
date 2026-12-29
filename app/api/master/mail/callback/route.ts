/**
 * GET /api/master/mail/callback — where Google returns after the master
 * connects the platform mailbox. Master password only.
 *
 * Checks the state against the HttpOnly cookie set by /start before using the
 * code (OAuth CSRF), clears the cookie either way so a state works once, then
 * exchanges the code and stores the refresh token and address. Every outcome
 * lands back on /master with a short reason, never with a token in the URL.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { AUTH_COOKIE, verifiedMaster } from "@/lib/auth";
import { exchangeCode, readMailConfig } from "@/lib/gmail";

const STATE_COOKIE = "automology_mail_state";

function back(req: NextRequest, outcome: string) {
  const res = NextResponse.redirect(new URL(`/master?mail=${outcome}`, req.url));
  res.cookies.set(STATE_COOKIE, "", { path: "/api/master/mail", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  if (!(await verifiedMaster(req.cookies.get(AUTH_COOKIE)?.value))) {
    return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
  }

  const p = req.nextUrl.searchParams;
  if (p.get("error")) return back(req, "cancelled"); // the master said no on Google's page

  const state = p.get("state") ?? "";
  const expected = req.cookies.get(STATE_COOKIE)?.value ?? "";
  const stateOk = state.length === 64 && expected.length === 64
    && crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expected));
  if (!stateOk) return back(req, "bad_state");

  const code = p.get("code") ?? "";
  if (!code || code.length > 512) return back(req, "no_code");

  const cfg = await readMailConfig().catch(() => null);
  if (!cfg?.client_id || !cfg.client_secret) return back(req, "no_client");

  const r = await exchangeCode({
    code, clientId: cfg.client_id, clientSecret: cfg.client_secret,
    redirectUri: `${req.nextUrl.origin}/api/master/mail/callback`,
  });
  if (!r.ok) {
    console.error(`mail connect failed: ${r.error}`);
    const known = ["no_refresh_token", "send_permission_not_granted", "no_verified_address"];
    return back(req, known.includes(r.error) ? r.error : "google_refused");
  }

  const { error } = await supabaseAdmin().from("platform_mail")
    .update({ refresh_token: r.refreshToken, sender_email: r.email,
              connected_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error) {
    console.error("mail connect save failed:", error.message);
    return back(req, "save_failed");
  }
  return back(req, "connected");
}
