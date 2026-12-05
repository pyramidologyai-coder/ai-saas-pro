/**
 * GET /api/widget-config?slug=xxx
 * Public branding for the widget. No customer data, no prompt, no costs.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { cleanLook, DEFAULT_LOOK } from "@/lib/looks";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug");
  if (!slug) return NextResponse.json({ error: "missing_slug" }, { status: 400 });

  try {
    const db = supabaseAdmin();
    const [{ data, error }, { data: agents }] = await Promise.all([
      db.rpc("get_widget_config", { p_slug: slug }),
      db.rpc("public_agents", { p_tenant_slug: slug }),
    ]);
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ ...(data as object), agents: agents ?? [], look: await primaryLook(db, slug) });
  } catch (e: any) {
    console.error("widget-config failed:", e?.message ?? e);
    return NextResponse.json({ error: "unavailable" }, { status: 500 });
  }
}

/**
 * How the primary agent looks. Read here rather than added to
 * get_widget_config so a presentation setting needs no migration. Any failure
 * falls back to the drawn figure: a face is never a reason to break the page.
 */
async function primaryLook(db: ReturnType<typeof supabaseAdmin>, slug: string) {
  try {
    const { data: t } = await db.from("tenants").select("id").eq("slug", slug).maybeSingle();
    if (!t) return DEFAULT_LOOK;
    const { data: a } = await db.from("ai_employees").select("config")
      .eq("tenant_id", (t as any).id).eq("is_primary", true).limit(1).maybeSingle();
    return cleanLook((a as any)?.config?.look);
  } catch {
    return DEFAULT_LOOK;
  }
}
