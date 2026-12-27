/**
 * GET  /api/dashboard?slug=xxx          → the owner's page data
 * GET  /api/dashboard?businesses=1      → every business (index page, master only)
 * GET  /api/dashboard?thread=<uuid>     → one conversation, in full
 * GET  /api/dashboard?inbox=1&slug=xxx  → the conversations, newest first (the inbox)
 * POST /api/dashboard                   → an action (see below)
 *
 * middleware.ts only proves that somebody is signed in. It lets a tenant session
 * through whenever the URL carries no slug, so each branch below has to decide
 * for itself whose data it is. This file used to check a slug only when one was
 * sent: leaving it out let any business list every other one, and an id was
 * enough to read a chat or change a price anywhere, whatever the role.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifiedScope, mayTouch } from "@/lib/auth";
import { deskFor, threadFor } from "@/lib/role-view";
import { deliverStaffReply } from "@/lib/deliver";

/** The business a row belongs to, read from the row and never from the request. */
async function ownerSlug(
  db: ReturnType<typeof supabaseAdmin>,
  table: "conversations" | "items" | "escalations" | "bookings", id: string,
): Promise<string | null> {
  const { data: row, error } = await db.from(table).select("tenant_id").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return null;
  const { data: t, error: tErr } = await db.from("tenants").select("slug")
    .eq("id", (row as any).tenant_id).maybeSingle();
  if (tErr) throw new Error(tErr.message);
  return (t as { slug: string } | null)?.slug ?? null;
}

const unauthorised = () =>
  NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
// Somebody else's row and a row that does not exist get the same answer, so an
// id cannot be tested for being real.
const notFound = () =>
  NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const wanted = q.get("slug");
  const scope = await verifiedScope(req);
  if (!scope.master && !scope.slug) return unauthorised();
  if (wanted && !mayTouch(scope, wanted)) return unauthorised();
  const db = supabaseAdmin();

  try {
    if (q.get("businesses")) {
      if (!scope.master) return unauthorised();
      const { data, error } = await db.rpc("list_businesses");
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, businesses: data ?? [] });
    }

    const thread = q.get("thread");
    if (thread) {
      const slug = await ownerSlug(db, "conversations", thread);
      if (!slug || !mayTouch(scope, slug)) return notFound();
      const { data, error } = await db.rpc("conversation_thread", {
        p_conversation_id: thread,
      });
      if (error) throw new Error(error.message);
      return NextResponse.json(threadFor(scope.role, data as any));
    }

    const slug = q.get("slug");
    if (!slug) return NextResponse.json({ ok: false, reason: "missing_slug" }, { status: 400 });

    // mayTouch(scope, slug) was checked above, because the inbox always names
    // its slug.
    if (q.get("inbox")) {
      const { data, error } = await db.rpc("inbox", { p_slug: slug, p_limit: 60 });
      if (error) throw new Error(error.message);
      // The role travels with the data, so the page can say a viewer reads
      // only rather than offering a box that would refuse them.
      return NextResponse.json({ ...(data as object), role: scope.role });
    }

    const { data, error } = await db.rpc("dashboard_data", { p_slug: slug });
    if (error) throw new Error(error.message);
    return NextResponse.json(deskFor(scope.role, data as any));
  } catch (e: any) {
    console.error("dashboard GET failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // The slug arrives in the body, past middleware's reach. Check it here.
    const scope = await verifiedScope(req);
    if (!scope.master && !scope.slug) return unauthorised();
    if (body.slug && !mayTouch(scope, body.slug)) return unauthorised();
    const db = supabaseAdmin();

    let action: "price" | "resolve_escalation" | "booking_status" | "owner_reply" | "hand_back";
    let table: "items" | "escalations" | "bookings" | "conversations";
    let payload: Record<string, unknown>;

    // price change → rebuilds the agent's prompt
    if (body.action === "price" || body.itemId !== undefined) {
      if (!body.itemId || typeof body.price !== "number") {
        return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
      }
      action = "price"; table = "items";
      payload = { id: body.itemId, price: body.price };
    } else if (body.action === "resolve_escalation") {
      action = "resolve_escalation"; table = "escalations";
      payload = { id: body.id };
    } else if (body.action === "booking_status") {
      action = "booking_status"; table = "bookings";
      payload = { id: body.id, status: body.status };
    } else if (body.action === "owner_reply") {
      if (typeof body.body !== "string" || !body.body.trim()) {
        return NextResponse.json({ ok: false, reason: "body_required" }, { status: 400 });
      }
      action = "owner_reply"; table = "conversations";
      payload = { id: body.id, body: body.body.slice(0, 2000) };
    } else if (body.action === "hand_back") {
      action = "hand_back"; table = "conversations";
      payload = { id: body.id };
    } else {
      return NextResponse.json({ ok: false, reason: "unknown_action" }, { status: 400 });
    }
    if (!payload.id) return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });

    const slug = await ownerSlug(db, table, String(payload.id));
    if (!slug || !mayTouch(scope, slug)) return notFound();

    // Through guarded_action, like /api/platform, rather than the bare function:
    // that is where the role is checked and the change goes in the audit log.
    const { data, error } = await db.rpc("guarded_action", {
      p_slug: slug,
      p_role: scope.role ?? "viewer",
      p_action: action,
      p_payload: { ...payload, actor: scope.master ? "platform" : scope.role },
    });
    if (error) throw new Error(error.message);

    // The reply is saved; now it has to reach the customer. The result says
    // how, so the inbox can tell the person whether it arrived rather than
    // letting them assume so.
    if (action === "owner_reply" && (data as any)?.ok) {
      const d = data as { channel: string | null; session: string | null };
      const { data: conv } = await db.from("conversations").select("tenant_id")
        .eq("id", String(payload.id)).maybeSingle();
      const delivery = await deliverStaffReply({
        tenantId: (conv as any)?.tenant_id ?? "", channel: d.channel, session: d.session,
        text: String(payload.body),
      });
      if (!delivery.ok) console.error(`owner_reply ${payload.id}: ${delivery.via} send failed: ${delivery.error}`);
      // The session is the customer's key to their own conversation; the
      // person in the inbox has no use for it.
      const { session: _session, ...rest } = data as Record<string, unknown>;
      return NextResponse.json({ ...rest, delivery });
    }
    return NextResponse.json(data);
  } catch (e: any) {
    console.error("dashboard POST failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
