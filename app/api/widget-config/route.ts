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
  // An optional agent slug lets a link reach a specific public agent — a
  // business with more than one receptionist can hand out a direct link to each.
  // The chat route already routes by this slug and refuses an internal one; here
  // we only move the presentation (name, face, greeting) to match, so the page
  // does not greet a customer as the primary agent while they talk to another.
  const agentSlug = req.nextUrl.searchParams.get("agent");

  try {
    const db = supabaseAdmin();
    const [{ data, error }, { data: agents }] = await Promise.all([
      db.rpc("get_widget_config", { p_slug: slug }),
      db.rpc("public_agents", { p_tenant_slug: slug }),
    ]);
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const base = data as any;
    let out: any = { ...base, agents: agents ?? [], look: await primaryLook(db, slug) };

    if (agentSlug) {
      const view = await agentView(db, slug, agentSlug);
      if (view) {
        // Keep the greeting's exact wording and language; only swap the name,
        // so "Hello! I'm Nadia…" becomes "Hello! I'm Sara…" with nothing else
        // disturbed. If the names match (or it is the primary) this is a no-op.
        const greeting = base.agent_name && base.greeting
          ? String(base.greeting).split(base.agent_name).join(view.name)
          : base.greeting;
        out = { ...out, agent_name: view.name, look: view.look, greeting };
      }
    }

    return NextResponse.json(out);
  } catch (e: any) {
    console.error("widget-config failed:", e?.message ?? e);
    return NextResponse.json({ error: "unavailable" }, { status: 500 });
  }
}

/**
 * The name and face of a specific agent, for a per-agent link. Returns null —
 * and the caller keeps the primary — for anything that must not be reachable
 * from the public page: a missing, inactive, or internal agent. This is the
 * presentation guard; the chat route holds the real one.
 */
async function agentView(db: ReturnType<typeof supabaseAdmin>, slug: string, agentSlug: string) {
  try {
    const { data: t } = await db.from("tenants").select("id").eq("slug", slug).maybeSingle();
    if (!t) return null;
    const { data: a } = await db.from("ai_employees")
      .select("persona_name, audience, status, config")
      .eq("tenant_id", (t as any).id).eq("slug", agentSlug).maybeSingle();
    if (!a || (a as any).audience !== "public" || (a as any).status !== "active") return null;
    return { name: (a as any).persona_name as string, look: cleanLook((a as any).config?.look) };
  } catch {
    return null;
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
