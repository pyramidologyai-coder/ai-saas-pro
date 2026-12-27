/**
 * /api/staff/login — an individual staff member signs in with their own code.
 *
 * Distinct from /api/login, which is the business as a whole (owner/manager
 * dashboard). This binds the session to one person, so the internal HR agent
 * can answer "my leave balance" for exactly them. The access code is checked by
 * staff_identify in the database; we never hold it, and the cookie carries only
 * the signed staff id, never the code.
 *
 * GET                     -> who is signed in (from the cookie), and which HR
 *                            agent they can talk to, so the page can restore the
 *                            session on reload
 * POST   { slug, code }   -> sets the staff cookie, returns { ok, name, role, agent }
 * DELETE                  -> clears it (sign out)
 */
import { NextRequest, NextResponse } from "next/server";
import { STAFF_COOKIE, signStaff, verifiedStaff } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { loginAttempt } from "@/lib/login-limit";

export const runtime = "nodejs";

/** The internal HR agent a staff member of this business talks to, if any. */
async function hrAgent(db: ReturnType<typeof supabaseAdmin>, slug: string) {
  const { data: t } = await db.from("tenants").select("id, name").eq("slug", slug).maybeSingle();
  const tenant = t as { id: string; name: string } | null;
  if (!tenant) return { business: null as string | null, agent: null as null | { slug: string; name: string } };
  const { data: a } = await db.from("ai_employees")
    .select("slug, persona_name")
    .eq("tenant_id", tenant.id)
    .eq("audience", "internal")
    .eq("sector_id", "hr")
    .eq("status", "active")
    .order("is_primary", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = a as { slug: string; persona_name: string } | null;
  return {
    business: tenant.name,
    agent: row ? { slug: row.slug, name: row.persona_name } : null,
  };
}

export async function GET(req: NextRequest) {
  const staff = await verifiedStaff(req);
  if (!staff) return NextResponse.json({ ok: false });
  try {
    const db = supabaseAdmin();
    const { data: me } = await db.from("staff").select("name").eq("id", staff.staffId).maybeSingle();
    const { business, agent } = await hrAgent(db, staff.slug);
    return NextResponse.json({
      ok: true, slug: staff.slug, role: staff.role,
      name: (me as any)?.name ?? null, business, agent,
    });
  } catch (e: any) {
    console.error("staff me failed:", e?.message ?? e);
    return NextResponse.json({ ok: false });
  }
}

export async function POST(req: NextRequest) {
  const { slug, code } = await req.json().catch(() => ({ slug: "", code: "" }));
  const s = typeof slug === "string" ? slug.trim() : "";
  const c = typeof code === "string" ? code.trim() : "";
  if (!s || !c) {
    return NextResponse.json({ ok: false, reason: "missing" }, { status: 400 });
  }

  const attempt = await loginAttempt(req);
  if (!attempt.allowed) {
    return NextResponse.json({ ok: false, reason: "too_many" }, { status: 429 });
  }

  try {
    const db = supabaseAdmin();
    const { data } = await db.rpc("staff_identify", { p_slug: s, p_code: c });
    const r = data as { ok: boolean; staff_id?: string; name?: string; role?: string } | null;
    if (r?.ok && r.staff_id && r.role) {
      await attempt.succeeded();
      const { business, agent } = await hrAgent(db, s);
      const res = NextResponse.json({ ok: true, name: r.name, role: r.role, business, agent });
      // slug : staffId : role : signature — the signature covers all three, so
      // the browser holding the cookie cannot change who it is.
      res.cookies.set(STAFF_COOKIE,
        `${s}:${r.staff_id}:${r.role}:${await signStaff(s, r.staff_id, r.role)}`, COOKIE);
      return res;
    }
  } catch (e: any) {
    console.error("staff login failed:", e?.message ?? e);
  }

  await new Promise(r => setTimeout(r, 400));   // slow down guessing
  return NextResponse.json({ ok: false, reason: "wrong_code" }, { status: 401 });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(STAFF_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

const COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 14,
};
