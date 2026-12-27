import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, TENANT_COOKIE, SESSION_SECONDS, safeEqual, masterCookie, tenantCookie } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { loginAttempt } from "@/lib/login-limit";

export async function POST(req: NextRequest) {
  const { password } = await req.json().catch(() => ({ password: "" }));
  const entered = typeof password === "string" ? password.trim() : "";
  if (!entered) {
    return NextResponse.json({ ok: false, reason: "wrong_password" }, { status: 401 });
  }

  // Before either check, so the master password is covered as well.
  const attempt = await loginAttempt(req);
  if (!attempt.allowed) {
    return NextResponse.json({ ok: false, reason: "too_many" }, { status: 429 });
  }

  // 1 · the master password sees every business
  const master = process.env.DASHBOARD_PASSWORD;
  if (master && safeEqual(entered, master)) {
    await attempt.succeeded();
    const res = NextResponse.json({ ok: true, scope: "all", next: "/master" });
    res.cookies.set(AUTH_COOKIE, await masterCookie(), COOKIE);
    res.cookies.set(TENANT_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  }

  // 2 · a business's own access code sees only that business
  try {
    const db = supabaseAdmin();
    const { data } = await db.rpc("resolve_key", { p_code: entered.toUpperCase() });
    const r = data as any;
    if (r?.ok) await attempt.succeeded();
    if (r?.ok && r.scope === "agency" && r.agency_slug) {
      const res = NextResponse.json({
        ok: true, scope: "agency", slug: r.agency_slug, role: r.role,
        name: r.name, next: `/agency/${r.agency_slug}`,
      });
      res.cookies.set(TENANT_COOKIE,
        await tenantCookie(r.agency_slug, r.role, r.staff_id ? `g.${r.staff_id}` : "a"), COOKIE);
      return res;
    }
    if (r?.ok && r.scope === "organisation" && r.org_slug) {
      const res = NextResponse.json({
        ok: true, scope: "organisation", slug: r.org_slug, role: r.role,
        name: r.name, next: `/group/${r.org_slug}`,
      });
      res.cookies.set(TENANT_COOKIE,
        await tenantCookie(r.org_slug, r.role, `o.${r.staff_id}`), COOKIE);
      return res;
    }
    if (r?.ok && r.slug) {
      const res = NextResponse.json({
        ok: true, scope: "tenant", slug: r.slug, role: r.role,
        name: r.name, next: `/dashboard/${r.slug}`,
      });
      // slug : role : signature — the signature covers slug and role together,
      // so neither can be changed by the browser holding the cookie.
      res.cookies.set(TENANT_COOKIE,
        await tenantCookie(r.slug, r.role, r.staff_id ? `s.${r.staff_id}` : "t"), COOKIE);
      return res;
    }
    if (r?.reason === "suspended") {
      return NextResponse.json({ ok: false, reason: "suspended" }, { status: 403 });
    }
  } catch (e: any) {
    console.error("login lookup failed:", e?.message ?? e);
  }

  await new Promise(r => setTimeout(r, 400));   // slow down guessing
  return NextResponse.json({ ok: false, reason: "wrong_password" }, { status: 401 });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(TENANT_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

const COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_SECONDS,
};
