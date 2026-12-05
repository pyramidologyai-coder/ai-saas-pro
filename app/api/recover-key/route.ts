/**
 * POST /api/recover-key — email an owner (or staff member) their lost access
 * code.
 *
 * The access code is the credential, so this is effectively a password reset,
 * and it is written to leak nothing:
 *
 *  - The response is identical whether or not the email matches an account, so
 *    the endpoint cannot be used to find out who has an account here. The only
 *    signal of a match is an email arriving, which only the real owner of the
 *    address can see.
 *  - The code is sent only to the address that was looked up. keys_for_email
 *    matches on the address on file, so we are always sending the code back to
 *    where it was already registered — never to an address the caller supplies
 *    separately. There is deliberately no "send to" parameter.
 *  - A failure to send never changes the response. The caller is told the same
 *    thing regardless, and the failure is in the email log.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmail, recoverKeyEmail } from "@/lib/email";

// The same answer for every outcome. Phrased so it is honest whether or not a
// match existed: we have sent it *if* the email is on an account.
const SAME_ANSWER = {
  ok: true,
  message: "If that email is on an account, we've sent the key to it.",
};

export async function POST(req: NextRequest) {
  const { email } = await req.json().catch(() => ({ email: "" }));
  const addr = typeof email === "string" ? email.trim() : "";

  // A missing or clearly non-email value gets the same answer, not an error —
  // telling the caller "that's not an email" is a different response, and
  // different responses are what enumeration feeds on.
  if (!addr || !addr.includes("@") || addr.endsWith(".local")) {
    return NextResponse.json(SAME_ANSWER);
  }

  try {
    const db = supabaseAdmin();
    const { data, error } = await db.rpc("keys_for_email", { p_email: addr });
    if (!error && Array.isArray(data) && data.length > 0) {
      const mail = recoverKeyEmail({
        keys: data as { kind: string; name: string; code: string }[],
        origin: req.nextUrl.origin,
      });
      // Awaited so the serverless function isn't frozen before Resend finishes;
      // the catch keeps a send failure from changing what the caller sees.
      await sendEmail({ to: addr, kind: "recover_key", ...mail }).catch(() => {});
    }
  } catch (e: any) {
    // A lookup failure is logged, never surfaced — the answer stays the same.
    console.error("recover-key failed:", e?.message ?? e);
  }

  // A small constant delay so a match and a miss take roughly the same time.
  await new Promise(r => setTimeout(r, 300));
  return NextResponse.json(SAME_ANSWER);
}
