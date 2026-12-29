/**
 * GET    /api/push                 → the public key a browser subscribes with
 * GET    /api/push?slug=xxx        → how many devices this login and the business have on
 * POST   /api/push                 → { slug, subscription, device }: alerts on for this device
 * POST   /api/push                 → { slug, action: "test" }: a test alert to this login's devices
 * DELETE /api/push                 → { slug, endpoint }: alerts off for this device
 *
 * Not behind middleware's dashboard gate, so every branch that touches a
 * business checks the session itself. A device is tied to the login that
 * turned it on (lib/auth.ts names logins), which is why the master password,
 * which is nobody's login at any one business, cannot subscribe.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { TENANT_COOKIE, verifiedScope, verifiedTenant, mayTouch } from "@/lib/auth";
import { vapidKeys, sendAll, type PushTarget } from "@/lib/push";

const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });

/** The business and login of this request, or why not. */
async function who(req: NextRequest, slug: unknown) {
  if (typeof slug !== "string" || !slug) return { error: json({ ok: false, reason: "missing_slug" }, 400) };
  const scope = await verifiedScope(req);
  if (!mayTouch(scope, slug)) return { error: json({ ok: false, reason: "unauthorised" }, 403) };
  const t = await verifiedTenant(req.cookies.get(TENANT_COOKIE)?.value);
  if (!t || t.slug !== slug) return { error: json({ ok: false, reason: "sign_in_as_the_business" }, 403) };
  return { slug, login: t.who };
}

export async function GET(req: NextRequest) {
  const keys = vapidKeys();
  const slug = req.nextUrl.searchParams.get("slug");
  if (!slug) return json({ ok: !!keys, key: keys?.publicKey ?? null });
  const w = await who(req, slug);
  if ("error" in w) return w.error;
  const { data, error } = await supabaseAdmin().rpc("push_devices", { p_slug: w.slug, p_login: w.login });
  if (error) return json({ ok: false, reason: "unavailable" }, 500);
  return json({ ...(data as object), key: keys?.publicKey ?? null });
}

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
  const w = await who(req, body?.slug);
  if ("error" in w) return w.error;
  const db = supabaseAdmin();

  if (body.action === "test") {
    const { data: tenant } = await db.from("tenants").select("id, name").eq("slug", w.slug).maybeSingle();
    if (!tenant) return json({ ok: false, reason: "unknown_tenant" }, 404);
    const { data } = await db.rpc("alert_targets", { p_tenant: tenant.id, p_conversation: null, p_login: w.login });
    const targets = ((data as any)?.targets ?? []) as PushTarget[];
    if (!targets.length) return json({ ok: false, reason: "no_devices" });
    const sent = await sendAll(targets, {
      title: `${tenant.name}: alerts are on`,
      body: "This is how you will hear that a customer is waiting for you.",
      url: `/dashboard/${w.slug}/inbox`, tag: "automology-test",
    });
    return json({ ok: sent > 0, sent, of: targets.length, reason: sent ? undefined : "push_service_refused" });
  }

  const sub = body?.subscription;
  if (!sub || typeof sub.endpoint !== "string") return json({ ok: false, reason: "bad_subscription" }, 400);
  const { data, error } = await db.rpc("push_subscribe", {
    p_slug: w.slug, p_login: w.login,
    p_sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys?.p256dh, auth: sub.keys?.auth } },
    p_device: typeof body.device === "string" ? body.device : null,
  });
  if (error) return json({ ok: false, reason: "unavailable" }, 500);
  return json(data);
}

export async function DELETE(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return json({ ok: false, reason: "bad_request" }, 400); }
  const w = await who(req, body?.slug);
  if ("error" in w) return w.error;
  if (typeof body.endpoint !== "string") return json({ ok: false, reason: "bad_request" }, 400);
  const { data, error } = await supabaseAdmin().rpc("push_unsubscribe", { p_slug: w.slug, p_endpoint: body.endpoint });
  if (error) return json({ ok: false, reason: "unavailable" }, 500);
  return json(data);
}
