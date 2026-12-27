/**
 * /api/channels — connect and list a business's messaging channels.
 *
 * GET  ?slug=x                         the business's connections (owner/manager)
 * POST { slug, provider, phone_number_id, send_token, agent }
 *                                       connect, or update, one (owner/manager)
 * DELETE { slug, id }                   disconnect one (owner/manager)
 *
 * The inbound webhook (/api/channels/whatsapp) is public — Meta has to reach
 * it — so it verifies Meta's signature instead of a session. This route is the
 * opposite: it changes a connection, so it is gated on the owner's session like
 * the rest of the dashboard, and it never returns the send token back to the
 * browser once stored.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifiedScope, mayTouch } from "@/lib/auth";
import { checkWhatsAppNumber } from "@/lib/whatsapp";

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
    const { data, error } = await db.from("channel_connections")
      .select("id, provider, external_id, phone_display, agent_slug, status, send_token, created_at")
      .eq("tenant_id", id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    // Never hand the token back to the browser — only whether one is set.
    const connections = ((data ?? []) as any[]).map(c => ({
      id: c.id, provider: c.provider, external_id: c.external_id,
      phone_display: c.phone_display, agent_slug: c.agent_slug,
      status: c.status, token_set: !!c.send_token, created_at: c.created_at,
    }));
    // Without both of these Meta cannot deliver anything, however well the
    // number is connected. Say so rather than showing a healthy connection that
    // never receives a message. Only whether they are set, never the values.
    const webhookReady =
      !!process.env.WHATSAPP_VERIFY_TOKEN && !!process.env.WHATSAPP_APP_SECRET;
    return NextResponse.json({ ok: true, connections, webhook_ready: webhookReady });
  } catch (e: any) {
    console.error("channels read failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const slug = String(body?.slug ?? "");
    const scope = await verifiedScope(req);
    if (!mayTouch(scope, slug)) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    const role = scope.master ? "owner" : (scope.role ?? "viewer");
    if (role !== "owner" && role !== "manager") {
      return NextResponse.json({ ok: false, reason: "not_allowed", needs: "owner or manager", your_role: role }, { status: 403 });
    }

    // Only WhatsApp for now; the shape is ready for more providers.
    const provider = String(body?.provider ?? "whatsapp");
    if (provider !== "whatsapp") {
      return NextResponse.json({ ok: false, reason: "unsupported_provider" }, { status: 400 });
    }
    const externalId = String(body?.phone_number_id ?? "").trim();
    const sendToken = typeof body?.send_token === "string" ? body.send_token.trim() : "";
    const agentSlug = typeof body?.agent === "string" && body.agent.trim() ? body.agent.trim() : null;
    if (!externalId || !sendToken) {
      return NextResponse.json({ ok: false, reason: "missing_fields", needs: "phone_number_id and send_token" }, { status: 400 });
    }
    // Meta's id is digits only. The usual mistake is pasting the phone number
    // itself, with its plus sign and spaces.
    if (!/^\d{5,25}$/.test(externalId)) {
      return NextResponse.json({ ok: false, reason: "bad_phone_number_id" }, { status: 400 });
    }

    const db = supabaseAdmin();
    const id = await tenantId(db, slug);
    if (!id) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });

    // A phone number belongs to one business. Upsert on (provider, external_id)
    // so re-connecting the same number updates it rather than erroring, but
    // guard against stealing a number already linked to another tenant.
    const { data: existing } = await db.from("channel_connections")
      .select("id, tenant_id").eq("provider", provider).eq("external_id", externalId).maybeSingle();
    if (existing && (existing as any).tenant_id !== id) {
      return NextResponse.json({ ok: false, reason: "number_in_use" }, { status: 409 });
    }

    // Customers write to this number, so only a public agent may answer it. The
    // chat route would refuse an internal one anyway, but silently: the customer
    // would simply never hear back.
    if (agentSlug) {
      const { data: agent, error: agentError } = await db.from("ai_employees")
        .select("id").eq("tenant_id", id).eq("slug", agentSlug)
        .eq("audience", "public").eq("status", "active").maybeSingle();
      if (agentError) throw new Error(agentError.message);
      if (!agent) return NextResponse.json({ ok: false, reason: "agent_not_public" }, { status: 400 });
    }

    const check = await checkWhatsAppNumber(externalId, sendToken);
    if (!check.ok) {
      return NextResponse.json({ ok: false, reason: check.reason },
        { status: check.reason === "meta_unreachable" ? 502 : 400 });
    }

    const row = {
      tenant_id: id, provider, external_id: externalId,
      send_token: sendToken, phone_display: check.phone, agent_slug: agentSlug,
      status: "active",
    };
    const { error } = await db.from("channel_connections")
      .upsert(row, { onConflict: "provider,external_id" });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, phone_display: check.phone, name: check.name });
  } catch (e: any) {
    console.error("channels save failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const slug = String(body?.slug ?? "");
    const scope = await verifiedScope(req);
    if (!mayTouch(scope, slug)) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    const role = scope.master ? "owner" : (scope.role ?? "viewer");
    if (role !== "owner" && role !== "manager") {
      return NextResponse.json({ ok: false, reason: "not_allowed", needs: "owner or manager", your_role: role }, { status: 403 });
    }

    const db = supabaseAdmin();
    const id = await tenantId(db, slug);
    if (!id) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });

    // The row goes, not just its status: it holds a live token, and a business
    // that disconnects should not leave one behind with us. Matching on the
    // tenant as well keeps one business from removing another's by id.
    const { data, error } = await db.from("channel_connections")
      .delete().eq("id", String(body?.id ?? "")).eq("tenant_id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("channels delete failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
