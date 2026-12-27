/** GET /api/group?org=xxx — every branch in a group, at a glance. */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifiedScope, mayTouch } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const org = req.nextUrl.searchParams.get("org");
  if (!org) return NextResponse.json({ ok: false, reason: "missing_org" }, { status: 400 });
  try {
    // Middleware has only checked the signature, not that the person is still here.
    if (!mayTouch(await verifiedScope(req), org)) {
      return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    }
    const db = supabaseAdmin();
    const { data, error } = await db.rpc("organisation_data", { p_org_slug: org });
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e: any) {
    console.error("group failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
