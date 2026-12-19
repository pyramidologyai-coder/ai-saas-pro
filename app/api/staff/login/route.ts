/**
 * /api/staff/login — an individual staff member signs in with their own code.
 *
 * Distinct from /api/login, which is the business as a whole (owner/manager
 * dashboard). This binds the session to one person, so the internal HR agent
 * can answer "my leave balance" for exactly them. The access code is checked by
 * staff_identify in the database; we never hold it, and the cookie carries only
 * the signed staff id, never the code.
 *
 * POST   { slug, code }   -> sets the staff cookie, returns { ok, name, role }
 * DELETE                  -> clears it (sign out)
 */
import { NextRequest, NextResponse } from "next/server";
import { STAFF_COOKIE, signStaff } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const { slug, code } = await req.json().catch(() => ({ slug: "", code: "" }));
  const s = typeof slug === "string" ? slug.trim() : "";
  const c = typeof code === "string" ? code.trim() : "";
  if (!s || !c) {
    return NextResponse.json({ ok: false, reason: "missing" }, { status: 400 });
  }

  try {
    const db = supabaseAdmin();
    const { data } = await db.rpc("staff_identify", { p_slug: s, p_code: c });
    const r = data as { ok: boolean; staff_id?: string; name?: string; role?: string } | null;
    if (r?.ok && r.staff_id && r.role) {
      const res = NextResponse.json({ ok: true, name: r.name, role: r.role });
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
