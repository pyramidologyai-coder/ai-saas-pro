/**
 * The customer portal API. No account — a short-lived code sent to the contact
 * already on their record, exchanged for a session token.
 *
 * Requesting a code never says whether the contact is known. Saying "no such
 * customer" would let anyone use this to find out who is a patient at a clinic.
 * It does say when no code can be sent at all, to a known address and an unknown
 * one alike: that is about our email, not about the person.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { emailWorks, sendEmail } from "@/lib/email";

const COOKIE = "automology_portal";

/** Long enough to cover an ordinary send. See the request action. */
const REQUEST_TAKES_MS = 2_000;

/**
 * Send a code the moment it is asked for. portal_request only queues it, and it
 * is dead after fifteen minutes, so waiting for the worker meant it arrived
 * late or never. For the same reason a failure is final: a retry in an hour
 * would deliver a code that no longer works.
 */
async function sendCodeNow(db: ReturnType<typeof supabaseAdmin>, slug: string, contact: string) {
  const { data: tenant } = await db.from("tenants").select("id").eq("slug", slug).maybeSingle();
  const tenantId = (tenant as any)?.id as string | undefined;
  if (!tenantId) return;
  // Claimed the way the worker claims, so the two can't both send it.
  const { data: rows, error } = await db.from("outbox")
    .update({ status: "claimed", claimed_at: new Date().toISOString(), attempts: 1 })
    .eq("tenant_id", tenantId).eq("to_address", contact)
    .like("source", "portal_code%").eq("status", "pending").eq("attempts", 0)
    .select("id, to_address, subject, body");
  if (error) throw new Error(error.message);
  for (const row of (rows ?? []) as any[]) {
    const ok = await sendEmail({
      to: row.to_address, subject: row.subject,
      html: `<p style="font:16px/1.6 sans-serif">${String(row.body)
        .replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!))
        .replace(/\n/g, "<br>")}</p>`,
      kind: "portal_code", tenantId, idempotencyKey: row.id,
    });
    await db.from("outbox").update({
      status: ok ? "sent" : "failed", claimed_at: null,
      sent_at: ok ? new Date().toISOString() : null, error: ok ? null : "send failed",
    }).eq("id", row.id);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { slug, action, contact, code } = await req.json();
    if (!slug) return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });

    const db = supabaseAdmin();

    if (action === "request") {
      const to = String(contact ?? "").trim().toLowerCase();
      // Codes go by email and nothing else yet. A number used to be accepted,
      // and the page then said a code had been sent to it.
      if (!/^[^\s@]+@[^\s@]+$/.test(to)) {
        return NextResponse.json({ ok: false, reason: "email_only" });
      }
      // Asked before the address is looked up, so the answer cannot depend on it.
      if (!(await emailWorks())) return NextResponse.json({ ok: false, reason: "cannot_send" });

      const { data, error } = await db.rpc("portal_request", { p_slug: slug, p_contact: to });
      if (error) throw new Error(error.message);
      if (!(data as any)?.ok) return NextResponse.json(data);
      // Only a known customer has anything to send, so answering as soon as it
      // is done would show by the delay who is a patient. Everyone waits alike.
      await Promise.all([
        new Promise(r => setTimeout(r, REQUEST_TAKES_MS)),
        sendCodeNow(db, slug, to).catch(e => console.error("portal code not sent:", e?.message ?? e)),
      ]);
      // Not "sent": this route cannot say so without saying who is a customer.
      return NextResponse.json({ ok: true });
    }

    if (action === "verify") {
      const { data, error } = await db.rpc("portal_verify", {
        p_slug: slug, p_contact: contact ?? "", p_code: code ?? "",
      });
      if (error) throw new Error(error.message);
      const r = data as any;
      if (!r?.ok) return NextResponse.json(r, { status: 401 });

      const res = NextResponse.json({ ok: true });
      res.cookies.set(`${COOKIE}_${slug}`, r.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    }

    if (action === "signout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(`${COOKIE}_${slug}`, "", { path: "/", maxAge: 0 });
      return res;
    }

    return NextResponse.json({ ok: false, reason: "unknown_action" }, { status: 400 });
  } catch (e: any) {
    console.error("portal POST failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug");
  if (!slug) return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });

  const token = req.cookies.get(`${COOKIE}_${slug}`)?.value;

  try {
    if (token) {
      const { data, error } = await supabaseAdmin().rpc("portal_data", { p_token: token });
      if (error) throw new Error(error.message);
      if ((data as any)?.ok) return NextResponse.json(data);
    }
    // codes: false lets the page say so before anybody types their address.
    return NextResponse.json({ ok: false, reason: "signed_out", codes: await emailWorks() });
  } catch (e: any) {
    console.error("portal GET failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
