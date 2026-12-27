/**
 * The brake on guessing access codes, shared by /api/login and
 * /api/staff/login. The counting lives in the database (0062) because each
 * serverless instance has its own memory, and a guesser would simply be spread
 * across them.
 *
 * If the database cannot answer, the sign-in goes ahead. That is deliberate:
 * the master password is checked without the database, and it is the way in
 * when something is broken. It is logged as an error, because a limit that is
 * quietly off looks exactly like one that is on.
 */
import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export async function loginAttempt(
  req: NextRequest,
): Promise<{ allowed: boolean; succeeded: () => Promise<void> }> {
  const nothing = async () => {};
  try {
    // Vercel sets this header itself, so a caller cannot choose their address.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`login:${ip}`));
    const ipHash = Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);

    const db = supabaseAdmin();
    const { data, error } = await db.rpc("login_attempt", { p_ip_hash: ipHash });
    if (error) throw new Error(error.message);
    const r = data as { ok: boolean; id?: string } | null;
    if (r?.ok === false) return { allowed: false, succeeded: nothing };

    const id = r?.id;
    if (!id) return { allowed: true, succeeded: nothing };
    return {
      allowed: true,
      succeeded: async () => {
        // Losing this only costs the person one of their ten tries.
        try { await db.rpc("login_succeeded", { p_id: id }); } catch { /* as above */ }
      },
    };
  } catch (e: any) {
    console.error("login limit is OFF, has 0062 been run?", e?.message ?? e);
    return { allowed: true, succeeded: nothing };
  }
}
