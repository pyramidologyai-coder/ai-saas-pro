/**
 * GET /api/chat/replies?slug=xxx&session=yyy&after=<iso>
 *
 * What the customer's web page polls for: replies a person wrote in the inbox
 * after a point in time, for this browser's session. The agent's own answers
 * arrive in the /api/chat response; a person's can arrive at any moment, with
 * no request to ride on, so the page has to ask.
 *
 * The session id is the credential, as it is for /api/chat: random and kept in
 * one browser. Telegram and WhatsApp session ids are built from a bot and a
 * phone number, which a stranger can guess, so they are refused here. Those
 * customers get the reply pushed to their app (lib/deliver.ts) and have no
 * page to poll from anyway.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isChannelSession } from "@/lib/channel-proof";

const SLUG_RE = /^[a-z0-9-]{1,80}$/;
const SESSION_RE = /^[A-Za-z0-9_.-]{6,120}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:?\d{2})$/;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const slug = q.get("slug") ?? "";
  const session = q.get("session") ?? "";
  if (!SLUG_RE.test(slug) || !SESSION_RE.test(session) || isChannelSession(session)) {
    return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
  }
  // Passed to Postgres as written. Going through a JavaScript Date cut the
  // microseconds to milliseconds, so the cursor fell just before the reply it
  // was taken from and that reply came back on every poll.
  const afterRaw = q.get("after") ?? "";
  const after = ISO_RE.test(afterRaw) && !Number.isNaN(Date.parse(afterRaw)) ? afterRaw : null;

  try {
    const { data, error } = await supabaseAdmin().rpc("staff_replies", {
      p_tenant_slug: slug, p_session: session, p_after: after,
    });
    if (error) throw new Error(error.message);
    return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    console.error("chat replies failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
