/**
 * /api/channels — connect and list a business's messaging channels.
 *
 * GET  ?slug=x                         the business's connections (owner/manager)
 * POST { slug, provider: "whatsapp", phone_number_id, send_token, phone_display, agent }
 *      { slug, provider: "telegram", bot_token, agent }
 *                                       connect, or update, one (owner/manager)
 *
 * The inbound webhooks (/api/channels/whatsapp, /api/channels/telegram) are
 * public — the platforms have to reach them — so they verify the platform's
 * signature or secret instead of a session. This route is the
 * opposite: it changes a connection, so it is gated on the owner's session like
 * the rest of the dashboard, and it never returns the send token back to the
 * browser once stored.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifiedScope, mayTouch } from "@/lib/auth";
import { BOT_TOKEN_RE, getMe, setWebhook, webhookSecret } from "@/lib/telegram";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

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
    return NextResponse.json({ ok: true, connections });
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

    const provider = String(body?.provider ?? "whatsapp");
    if (provider !== "whatsapp" && provider !== "telegram") {
      return NextResponse.json({ ok: false, reason: "unsupported_provider" }, { status: 400 });
    }
    const agentSlug = typeof body?.agent === "string" && body.agent.trim() ? body.agent.trim() : null;
    if (agentSlug !== null && !SLUG_RE.test(agentSlug)) {
      return NextResponse.json({ ok: false, reason: "bad_agent" }, { status: 400 });
    }

    let externalId: string;
    let sendToken: string;
    let phoneDisplay: string | null;
    if (provider === "telegram") {
      // The owner pastes only the bot token. The bot id, which is what an
      // inbound update is matched on, is the part before the colon, but we ask
      // Telegram rather than trust the string: getMe proves the token works.
      sendToken = typeof body?.bot_token === "string" ? body.bot_token.trim() : "";
      if (!BOT_TOKEN_RE.test(sendToken)) {
        return NextResponse.json({ ok: false, reason: "bad_token", needs: "the bot token from @BotFather" }, { status: 400 });
      }
      const me = await getMe(sendToken);
      if (!me.ok || !me.result.is_bot) {
        return NextResponse.json({ ok: false, reason: "token_rejected_by_telegram" }, { status: 400 });
      }
      externalId = String(me.result.id);
      phoneDisplay = me.result.username ? `@${me.result.username}` : null;
    } else {
      externalId = String(body?.phone_number_id ?? "").trim();
      sendToken = typeof body?.send_token === "string" ? body.send_token.trim() : "";
      phoneDisplay = typeof body?.phone_display === "string" ? body.phone_display.trim().slice(0, 40) : null;
      if (!externalId || !sendToken) {
        return NextResponse.json({ ok: false, reason: "missing_fields", needs: "phone_number_id and send_token" }, { status: 400 });
      }
      if (!/^\d{5,32}$/.test(externalId) || sendToken.length > 1024) {
        return NextResponse.json({ ok: false, reason: "bad_fields" }, { status: 400 });
      }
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

    if (provider === "telegram") {
      // Point the bot at us before saving, so a stored connection always has a
      // working webhook behind it. The secret is what the webhook checks.
      const secret = webhookSecret(externalId);
      if (!secret) {
        return NextResponse.json({ ok: false, reason: "not_configured", needs: "a server key (TELEGRAM_WEBHOOK_SECRET or SUPABASE_SERVICE_ROLE_KEY)" }, { status: 503 });
      }
      const url = `${req.nextUrl.origin}/api/channels/telegram?bot=${externalId}`;
      const hook = await setWebhook(sendToken, url, secret);
      if (!hook.ok) {
        return NextResponse.json({ ok: false, reason: "webhook_rejected_by_telegram" }, { status: 502 });
      }
    }

    const row = {
      tenant_id: id, provider, external_id: externalId,
      send_token: sendToken, phone_display: phoneDisplay, agent_slug: agentSlug,
      status: "active",
    };
    const { error } = await db.from("channel_connections")
      .upsert(row, { onConflict: "provider,external_id" });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("channels save failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
