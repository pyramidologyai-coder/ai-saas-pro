/**
 * /api/agent-look — read or set how a business's AI employees look.
 *
 * GET  ?slug=x                  every agent's look, for the dashboard
 * POST { slug, agent, look }    set one agent's look (owner or manager)
 *
 * Not behind middleware, so like /api/upload it verifies the session and the
 * slug itself. The public page never calls this; /api/widget-config carries
 * the primary agent's look for it.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifiedScope, mayTouch } from "@/lib/auth";
import { cleanLook } from "@/lib/looks";

async function tenantId(db: ReturnType<typeof supabaseAdmin>, slug: string) {
  const { data } = await db.from("tenants").select("id").eq("slug", slug).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  const scope = await verifiedScope(req);
  if (!mayTouch(scope, slug)) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
  try {
    const db = supabaseAdmin();
    const id = await tenantId(db, slug);
    if (!id) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
    const { data, error } = await db.from("ai_employees").select("slug, config").eq("tenant_id", id);
    if (error) throw new Error(error.message);
    const looks: Record<string, unknown> = {};
    for (const a of (data ?? []) as { slug: string; config: any }[]) {
      if (a.slug) looks[a.slug] = cleanLook(a.config?.look);
    }
    return NextResponse.json({ ok: true, looks });
  } catch (e: any) {
    console.error("agent-look read failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const slug = String(body?.slug ?? "");
    const agent = String(body?.agent ?? "");
    const scope = await verifiedScope(req);
    if (!mayTouch(scope, slug)) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    const role = scope.master ? "owner" : (scope.role ?? "viewer");
    if (role !== "owner" && role !== "manager") {
      return NextResponse.json({ ok: false, reason: "not_allowed", needs: "owner or manager", your_role: role }, { status: 403 });
    }

    const look = cleanLook(body?.look);
    // Asked for a photo or portrait but it didn't pass: say so rather than
    // quietly saving the default, which would look like the click did nothing.
    if (body?.look?.style && body.look.style !== look.style) {
      return NextResponse.json({ ok: false, reason: "photo_not_accepted" }, { status: 400 });
    }

    const db = supabaseAdmin();
    const id = await tenantId(db, slug);
    if (!id) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
    const { data: row } = await db.from("ai_employees").select("id, config")
      .eq("tenant_id", id).eq("slug", agent).maybeSingle();
    if (!row) return NextResponse.json({ ok: false, reason: "no_such_agent" }, { status: 404 });

    const config = { ...((row as any).config ?? {}), look };
    const { error } = await db.from("ai_employees").update({ config }).eq("id", (row as any).id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, look });
  } catch (e: any) {
    console.error("agent-look save failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
