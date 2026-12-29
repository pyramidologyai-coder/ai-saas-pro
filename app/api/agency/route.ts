/**
 * The agency API.
 *
 * Every call is scoped to the agency in the session cookie. An agency asking
 * about a slug it doesn't own gets nothing — checked here, not assumed. That
 * matters more than usual: another agency's client list is their prospect
 * list, and leaking it would end the relationship.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { mayOpenHome, verifiedScope, type Scope } from "@/lib/auth";

/**
 * Which agency a request is about, and as what role there, or null if it is not
 * theirs. Leaving the name out means their own. A session for a business or a
 * group of the same name is not an agency, so it gets null.
 */
function agencyFor(s: Scope, asked: unknown): { slug: string; role: string } | null {
  const slug = asked ?? s.home?.slug;
  if (typeof slug !== "string" || !slug || !mayOpenHome(s, "agency", slug)) return null;
  return { slug, role: s.master ? "principal" : s.home!.role };
}

const refused = () =>
  NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });

/**
 * agency_data returns everything, whoever asks. Cut here by the rules in
 * agency_can: keys to the agency itself are for whoever manages its staff, a
 * client's key for whoever sets clients up, and money for whoever does billing.
 */
function visibleTo(role: string, data: any): any {
  if (!data?.ok || role === "principal") return data;
  const { billing: _billing, ...out } = data;
  const drop = (row: any, ...keys: string[]) =>
    Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => !keys.includes(k)));
  out.agency = drop(out.agency, "access_code", "wholesale_pct");
  out.totals = drop(out.totals, "ai_cost");
  out.staff = (out.staff ?? []).map((s: any) => drop(s, "access_code"));
  if (role !== "manager" && role !== "agent") {
    out.clients = (out.clients ?? []).map((c: any) => drop(c, "access_code"));
  }
  return out;
}

export async function GET(req: NextRequest) {
  try {
    const a = agencyFor(await verifiedScope(req), req.nextUrl.searchParams.get("agency"));
    if (!a) return refused();

    const db = supabaseAdmin();
    const { data, error } = await db.rpc("agency_data", { p_agency_slug: a.slug });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ...visibleTo(a.role, data), role: a.role });
  } catch (e: any) {
    console.error("agency GET failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const a = agencyFor(await verifiedScope(req), b?.agency);
    if (!a) return refused();

    const db = supabaseAdmin();
    const { slug, role } = a;

    if (b.action === "add_client") {
      const { data, error } = await db.rpc("agency_add_client", {
        p_agency_slug: slug, p_role: role, p_payload: b.payload ?? {},
      });
      if (error) throw new Error(error.message);
      return NextResponse.json(data);
    }

    if (b.action === "branding") {
      const { data, error } = await db.rpc("update_agency", {
        p_slug: slug, p_role: role, p_payload: b.payload ?? {},
      });
      if (error) throw new Error(error.message);
      return NextResponse.json(data);
    }

    if (b.action === "add_staff") {
      const { data, error } = await db.rpc("agency_add_staff", {
        p_slug: slug, p_role: role, p_payload: b.payload ?? {},
      });
      if (error) throw new Error(error.message);
      return NextResponse.json(data);
    }

    return NextResponse.json({ ok: false, reason: "unknown_action" }, { status: 400 });
  } catch (e: any) {
    console.error("agency POST failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
