/**
 * /api/project/manage — people and words. Master password only.
 *
 *   GET                                       everyone with a key
 *   POST { action: "add", name, level, guide }  returns the key, once
 *   POST { action: "new_key", id }            replaces it, ends the old one
 *   POST { action: "level", id, level }
 *   POST { action: "remove", id }
 *   POST { action: "save", slug, body }       a section's text
 */
import { NextRequest, NextResponse } from "next/server";
import { hashKey, isMaster, newKey } from "@/lib/project";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const no = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });

export async function GET(req: NextRequest) {
  if (!(await isMaster(req))) return no("unauthorised", 403);
  const { data, error } = await supabaseAdmin().from("project_people")
    .select("id,name,level,guide,created_at,last_seen_at,email,mailed_at").is("removed_at", null).order("created_at");
  if (error) return no("unavailable", 500);
  return NextResponse.json({ ok: true, people: data ?? [] });
}

export async function POST(req: NextRequest) {
  if (!(await isMaster(req))) return no("unauthorised", 403);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return no("bad_request", 400);

  const db = supabaseAdmin();
  const level = b.level === "team" ? "team" : "guest";
  const id = typeof b.id === "string" && /^[0-9a-f-]{36}$/.test(b.id) ? b.id : null;
  // Every write asks for the row back: an update that matched nothing is not an
  // error to the database, and would otherwise be reported here as a success.
  const done = ({ data, error }: { data: unknown[] | null; error: { message: string } | null }, extra = {}) => {
    if (error) { console.error("project manage failed:", error.message); return no("unavailable", 500); }
    return data?.length ? NextResponse.json({ ok: true, ...extra }) : no("not_found", 404);
  };

  if (b.action === "add") {
    const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
    if (!name) return no("name_needed", 400);
    const guide = typeof b.guide === "string" && /^[a-z0-9-]{1,40}$/.test(b.guide) ? b.guide : null;
    const key = newKey();
    return done(await db.from("project_people")
      .insert({ name, level, guide, key_hash: hashKey(key) }).select("id"), { key });
  }
  if (b.action === "save") {
    if (typeof b.slug !== "string" || typeof b.body !== "string" || b.body.length > 40_000) {
      return no("bad_request", 400);
    }
    return done(await db.from("project_sections")
      .update({ body: b.body, updated_at: new Date().toISOString() }).eq("slug", b.slug).select("slug"));
  }
  if (!id) return no("bad_request", 400);
  if (b.action === "new_key") {
    const key = newKey();
    return done(await db.from("project_people")
      .update({ key_hash: hashKey(key) }).eq("id", id).is("removed_at", null).select("id"), { key });
  }
  if (b.action === "level") {
    return done(await db.from("project_people").update({ level }).eq("id", id).select("id"));
  }
  if (b.action === "remove") {
    return done(await db.from("project_people")
      .update({ removed_at: new Date().toISOString() }).eq("id", id).select("id"));
  }
  return no("bad_request", 400);
}
