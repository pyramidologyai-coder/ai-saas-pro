/**
 * GET  ?token=… → which business this is. Changes nothing: mail scanners open
 *                 every link in a message, and must not unsubscribe anybody.
 * POST          → unsubscribe. The page sends the token as JSON. A mail app's own
 *                 unsubscribe button (RFC 8058) POSTs a form to the address in
 *                 the List-Unsubscribe header, so there it is in the query string.
 *
 * No login: the token is the credential, and all it can do is stop messages.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.json({ ok: false, reason: "bad_link" }, { status: 400 });
  try {
    const { data, error } = await supabaseAdmin().rpc("unsubscribe_info", { p_token: token });
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e: any) {
    console.error("unsubscribe GET failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token")
      ?? (await req.json().catch(() => null))?.token;
    if (typeof token !== "string" || !token) {
      return NextResponse.json({ ok: false, reason: "bad_link" }, { status: 400 });
    }
    const { data, error } = await supabaseAdmin().rpc("unsubscribe_by_token", { p_token: token });
    if (error) throw new Error(error.message);
    return NextResponse.json(data);
  } catch (e: any) {
    console.error("unsubscribe failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
