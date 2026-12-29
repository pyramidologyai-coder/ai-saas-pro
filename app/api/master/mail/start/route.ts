/**
 * GET /api/master/mail/start — sends the master to Google to connect the
 * platform mailbox. Master password only.
 *
 * The state is a random value kept in an HttpOnly cookie and checked on the
 * way back, so a sign-in someone else started cannot be completed into our
 * mailbox setting (OAuth CSRF). SameSite=Lax lets the cookie ride along on
 * Google's top-level redirect back, and the path keeps it off every other
 * request.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { AUTH_COOKIE, verifiedMaster } from "@/lib/auth";
import { authUrl, readMailConfig } from "@/lib/gmail";

const STATE_COOKIE = "automology_mail_state";

export async function GET(req: NextRequest) {
  if (!(await verifiedMaster(req.cookies.get(AUTH_COOKIE)?.value))) {
    return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
  }

  const cfg = await readMailConfig().catch(() => null);
  if (!cfg?.client_id || !cfg.client_secret) {
    return NextResponse.redirect(new URL("/master?mail=no_client", req.url));
  }

  const state = crypto.randomBytes(32).toString("hex");
  const redirectUri = `${req.nextUrl.origin}/api/master/mail/callback`;
  const res = NextResponse.redirect(authUrl(cfg.client_id, redirectUri, state));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/master/mail",
    maxAge: 600,
  });
  return res;
}
