/**
 * GET /api/cron — the worker that actually sends things.
 *
 * Two steps, deliberately separate:
 *   1. queue_automations() turns rules into outbox rows
 *   2. claim a batch, send it, mark each one done
 *
 * Rows are claimed before sending, and a claim returns only its own rows, so two
 * overlapping runs can't send the same message twice (0068). A crash mid-send
 * retries rather than vanishing, and the outbox id goes to Resend as an
 * idempotency key so that retry isn't a second email.
 *
 * Protected by CRON_SECRET. Vercel Cron sends it automatically; without the
 * variable set the route refuses rather than running open to the internet.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmail } from "@/lib/email";

// No explicit maxDuration: an account-level limit lower than the value here
// fails the whole deployment. Vercel applies the plan default instead, and
// the worker takes 25 messages at a time so it finishes well inside it.

/**
 * WHO CALLS THIS. vercel.json asks for 08:00 UTC daily (16:00 in Kuala Lumpur),
 * and that has never fired: Vercel only runs crons on a production deployment,
 * and this app is deployed as a preview. Even in production the free plan allows
 * one run a day, which is no use for a reminder and misses the morning briefing
 * altogether, since that is only queued between 08:00 and 12:00 local time.
 *
 * So something else has to call it every 15 minutes. CRON.md has two free ways,
 * step by step. Running it more often is safe.
 */

type Item = {
  id: string; to: string; subject: string | null; body: string;
  source: string; tenant_id: string; slug: string;
  manage_token: string | null; marketing: boolean; unsubscribe_token: string | null;
};

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ ok: false, reason: "cron_not_configured" }, { status: 503 });
  }

  // Vercel Cron sends the header. An external scheduler may only manage a
  // query string, so both are accepted — the secret is the same either way.
  const auth = req.headers.get("authorization") ?? "";
  const key = req.nextUrl.searchParams.get("key") ?? "";
  if (auth !== `Bearer ${secret}` && key !== secret) {
    return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });
  }

  const db = supabaseAdmin();

  // The rules this route relies on (who has unsubscribed, what is too old, what
  // counts as marketing) live in 0068. Against the older functions it would send
  // months-old rows and offers nobody can stop, so without 0068 it sends nothing.
  const { data: ready, error: notReady } = await db.rpc("outbox_is_marketing", { p_source: "win_back" });
  if (notReady || ready !== true) {
    console.error("cron refused: run db/0068_outreach.sql first.", notReady?.message ?? "");
    return NextResponse.json({ ok: false, reason: "run_0068_first" }, { status: 503 });
  }

  const origin = req.nextUrl.origin;
  let queued = 0, sent = 0, failed = 0;
  // Supabase returns errors rather than throwing them. Ignoring them here made a
  // broken queue look like a quiet day.
  const problems: string[] = [];

  try {
    const { data: q, error: queueError } = await db.rpc("queue_automations");
    queued = (q as any)?.queued ?? 0;
    if (queueError) problems.push(`queue_automations: ${queueError.message}`);
    problems.push(...((q as any)?.problems ?? []));

    // Carry on even if queueing failed: alerts already waiting still matter.
    const { data: batch, error: claimError } = await db.rpc("claim_outbox", { p_limit: 25 });
    if (claimError) throw new Error(`claim_outbox: ${claimError.message}`);
    const items = ((batch as any)?.items ?? []) as Item[];

    for (const item of items) {
      let ok = false, reason = "send failed";
      if (item.marketing && !item.unsubscribe_token) {
        // Never send marketing nobody can stop.
        reason = "no unsubscribe link";
      } else {
        const unsubscribe = item.marketing ? item.unsubscribe_token : null;
        ok = await sendEmail({
          to: item.to,
          subject: item.subject ?? "A message for you",
          html: wrap(item.body, linkFor(item, origin),
                     unsubscribe ? `${origin}/u/${unsubscribe}` : null),
          kind: item.source.split(":")[0],
          tenantId: item.tenant_id,
          idempotencyKey: item.id,
          unsubscribeUrl: unsubscribe ? `${origin}/api/unsubscribe?token=${unsubscribe}` : undefined,
        });
      }
      ok ? sent++ : failed++;

      const { error } = await db.rpc("finish_outbox", {
        p_id: item.id, p_ok: ok, p_error: ok ? null : reason,
      });
      if (error) problems.push(`finish_outbox: ${error.message}`);
    }

    if (problems.length) console.error("cron problems:", problems.join(" | "));
    return NextResponse.json({
      ok: problems.length === 0, queued, sent, failed,
      expired: (batch as any)?.expired ?? 0, problems,
    });
  } catch (e: any) {
    console.error("cron failed:", e?.message ?? e, problems.join(" | "));
    return NextResponse.json({ ok: false, reason: "error", queued, sent, failed }, { status: 500 });
  }
}

/** The one thing the reader can do about this message. */
function linkFor(item: Item, origin: string): { href: string; label: string } | null {
  if (item.source === "booking_reminder" && item.manage_token) {
    return { href: `${origin}/b/${item.manage_token}`, label: "Change or cancel" };
  }
  // A review request without a link is just a nice thought. The booking's own
  // token means one tap lands on the stars.
  if (item.source === "review_request" && item.manage_token) {
    return { href: `${origin}/review/${item.manage_token}`, label: "Tell us how it went" };
  }
  if (item.source === "win_back" || item.source === "no_show_followup" || item.source.startsWith("waitlist_")) {
    return { href: `${origin}/demo/${item.slug}`, label: "Book a time" };
  }
  if (item.source === "daily_briefing") {
    return { href: `${origin}/dashboard/${item.slug}`, label: "Open my dashboard" };
  }
  return null;
}

function wrap(body: string, link: { href: string; label: string } | null, unsubscribe: string | null) {
  const safe = body.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
  return `<div style="background:#F4F2ED;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
    <div style="max-width:520px;margin:0 auto;background:#FBFAF7;border-radius:14px;
                border:1px solid #E7E3DC;padding:30px 26px;font-size:15px;line-height:1.6;color:#12100E">
      ${safe.replace(/\n/g, "<br>")}
      ${link ? `<p style="margin:24px 0 0"><a href="${link.href}" style="display:inline-block;background:#12100E;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px">${link.label}</a></p>` : ""}
      ${unsubscribe ? `<p style="margin:28px 0 0;color:#7A756D;font-size:12px">Don't want these? <a href="${unsubscribe}" style="color:#7A756D">Unsubscribe</a></p>` : ""}
    </div></div>`;
}
