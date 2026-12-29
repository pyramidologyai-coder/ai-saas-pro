/** GET /api/group?org=xxx — every branch in a group, at a glance. */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { mayOpenHome, verifiedScope } from "@/lib/auth";
import { seesMoney } from "@/lib/role-view";

export async function GET(req: NextRequest) {
  const org = req.nextUrl.searchParams.get("org");
  if (!org) return NextResponse.json({ ok: false, reason: "missing_org" }, { status: 400 });
  try {
    // Middleware has only checked the signature, not that the person is still here.
    // Asked for as a group: a business may have the very same name.
    const scope = await verifiedScope(req);
    if (!mayOpenHome(scope, "group", org)) {
      return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    }
    const db = supabaseAdmin();
    const { data, error } = await db.rpc("organisation_data", { p_org_slug: org });
    if (error) throw new Error(error.message);
    // What a branch has collected is for the people who may see money there.
    const d = data as { branches?: Record<string, unknown>[] } | null;
    if (!seesMoney(scope.role) && Array.isArray(d?.branches)) {
      for (const b of d.branches) delete b.revenue;
    }
    return NextResponse.json(d);
  } catch (e: any) {
    console.error("group failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
