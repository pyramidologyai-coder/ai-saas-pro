/**
 * /api/project — the project page's words and live numbers.
 *
 *   GET     what this reader may see
 *   POST    { key }  sign in with a personal key
 *   DELETE  sign out of this page
 */
import { NextRequest, NextResponse } from "next/server";
import { loginAttempt } from "@/lib/login-limit";
import {
  PROJECT_COOKIE, PROJECT_SECONDS, hashKey, projectCookie, projectReader,
} from "@/lib/project";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const COOKIE = {
  httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, path: "/",
};

/** Counted on each visit, so these cannot go stale the way a typed figure does. */
async function liveNumbers() {
  const db = supabaseAdmin();
  const count = async (table: string, status?: string) => {
    let q = db.from(table).select("*", { count: "exact", head: true });
    if (status) q = q.eq("status", status);
    const { count: n, error } = await q;
    // A missing number is shown as a dash. Zero would be a claim.
    return error ? null : n;
  };
  const [businesses, agents, conversations, messages, emailsTried, emailsFailed, plans] =
    await Promise.all([
      count("tenants"), count("ai_employees", "active"), count("conversations"),
      count("messages"), count("email_log"), count("email_log", "failed"),
      db.from("plans").select("code,label,amount,currency,features").eq("is_active", true).order("sort"),
    ]);
  return {
    businesses, agents, conversations, messages, emailsTried, emailsFailed,
    plans: plans.data ?? [],
  };
}

export async function GET(req: NextRequest) {
  try {
    const who = await projectReader(req);
    if (!who) return NextResponse.json({ ok: false, reason: "sign_in" }, { status: 401 });

    const db = supabaseAdmin();
    let q = db.from("project_sections").select("slug,title,body,audience,updated_at").order("position");
    // Left out of the response, not hidden by the page: anything sent can be read.
    // A guide is written for one reader, so only that reader gets it.
    if (!who.master) {
      const open = who.level === "team" ? "audience.in.(everyone,team)" : "audience.eq.everyone";
      q = who.guide ? q.or(`${open},and(audience.eq.guide,slug.eq.${who.guide})`) : q.or(open);
    }
    const [{ data: sections, error }, live, pictures, agents] = await Promise.all([
      q, liveNumbers(),
      db.from("project_files").select("slug,title,updated_at").like("slug", "design-%").order("position"),
      db.rpc("project_agents"),
    ]);
    if (error) throw new Error(error.message);

    if (who.id) {
      await db.from("project_people").update({ last_seen_at: new Date().toISOString() }).eq("id", who.id);
    }
    return NextResponse.json({
      ok: true, reader: { master: who.master, level: who.level, name: who.name, guide: who.guide },
      sections: sections ?? [], live,
      // The rest of the page is worth having without the pictures.
      designs: pictures.data ?? [],
      // Which business has which agent is for the team. Once there are real
      // customers, a guest should not be able to read off who they are.
      agents: ((agents.data ?? []) as { list: unknown }[])
        .map(a => who.level === "team" ? a : { ...a, list: null }),
    });
  } catch (e: any) {
    console.error("project page failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { key } = await req.json().catch(() => ({ key: "" }));
  if (typeof key !== "string" || !key.trim() || key.length > 100) {
    return NextResponse.json({ ok: false, reason: "wrong_key" }, { status: 401 });
  }
  const attempt = await loginAttempt(req);
  if (!attempt.allowed) {
    return NextResponse.json({ ok: false, reason: "too_many" }, { status: 429 });
  }
  const { data, error } = await supabaseAdmin().from("project_people")
    .select("id,key_hash").eq("key_hash", hashKey(key)).is("removed_at", null).maybeSingle();
  // Said apart from a wrong key, so nobody throws away a good one.
  if (error) {
    console.error("project sign-in failed:", error.message);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 503 });
  }
  if (!data) return NextResponse.json({ ok: false, reason: "wrong_key" }, { status: 401 });

  await attempt.succeeded();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PROJECT_COOKIE, projectCookie(data.id, data.key_hash), { ...COOKIE, maxAge: PROJECT_SECONDS });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PROJECT_COOKIE, "", { ...COOKIE, maxAge: 0 });
  return res;
}
