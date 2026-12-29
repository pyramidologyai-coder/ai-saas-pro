/**
 * /api/staff/login — an individual staff member signs in with their own code.
 *
 * Distinct from /api/login, which is the business as a whole (owner/manager
 * dashboard). This binds the session to one person, so the internal HR agent
 * can answer "my leave balance" for exactly them. The access code is checked by
 * staff_identify in the database; we never hold it, and the cookie carries only
 * the signed staff id, never the code.
 *
 * GET                     -> who is signed in (from the cookie), and which staff
 *                            agents they can talk to, so the page can restore the
 *                            session on reload
 * POST   { slug, code }   -> sets the staff cookie, returns
 *                            { ok, name, role, business, agent, agents }
 * DELETE                  -> clears it (sign out)
 */
import { NextRequest, NextResponse } from "next/server";
import { SESSION_SECONDS, STAFF_COOKIE, staffCookie, verifiedStaff } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { loginAttempt } from "@/lib/login-limit";

export const runtime = "nodejs";

/**
 * The internal agents a staff member of this business talks to: HR, payroll
 * and finance, one of each (the primary if there are several), in that order.
 * `agent` stays the HR one, so a page from before 0075 keeps working.
 */
const STAFF_SECTORS = ["hr", "payroll", "finance"] as const;
type StaffAgent = { slug: string; name: string; role: (typeof STAFF_SECTORS)[number] };

async function hrAgent(db: ReturnType<typeof supabaseAdmin>, slug: string) {
  const { data: t } = await db.from("tenants").select("id, name").eq("slug", slug).maybeSingle();
  const tenant = t as { id: string; name: string } | null;
  if (!tenant) return { business: null as string | null, agent: null as StaffAgent | null, agents: [] as StaffAgent[] };
  const { data: rows } = await db.from("ai_employees")
    .select("slug, persona_name, sector_id, is_primary")
    .eq("tenant_id", tenant.id)
    .eq("audience", "internal")
    .in("sector_id", STAFF_SECTORS as unknown as string[])
    .eq("status", "active")
    .order("is_primary", { ascending: false });
  const all = (rows ?? []) as { slug: string; persona_name: string; sector_id: string }[];
  const agents: StaffAgent[] = [];
  for (const role of STAFF_SECTORS) {
    const a = all.find(r => r.sector_id === role);
    if (a) agents.push({ slug: a.slug, name: a.persona_name, role });
  }
  return {
    business: tenant.name,
    agent: agents.find(a => a.role === "hr") ?? null,
    agents,
  };
}

export async function GET(req: NextRequest) {
  const staff = await verifiedStaff(req);
  if (!staff) return NextResponse.json({ ok: false });
  try {
    const db = supabaseAdmin();
    const { data: me } = await db.from("staff").select("name").eq("id", staff.staffId).maybeSingle();
    const { business, agent, agents } = await hrAgent(db, staff.slug);
    return NextResponse.json({
      ok: true, slug: staff.slug, role: staff.role,
      name: (me as any)?.name ?? null, business, agent, agents,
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
      const { business, agent, agents } = await hrAgent(db, s);
      const res = NextResponse.json({ ok: true, name: r.name, role: r.role, business, agent, agents });
      // The signature covers who it is and when they signed in, so the browser
      // holding the cookie cannot change either.
      res.cookies.set(STAFF_COOKIE,
        await staffCookie(s, r.staff_id, r.role), COOKIE);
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
  maxAge: SESSION_SECONDS,
};
