/**
 * /api/project/messages — questions and feedback about the project.
 *
 *   GET                                  a reader's own; the owner gets everyone's
 *   POST { kind, body, section }         a reader writes, and the owner is alerted
 *   POST { action: "answer", id, answer }   owner only
 *   POST { action: "close" | "open", id }   owner only
 */
import { NextRequest, NextResponse } from "next/server";
import { projectReader } from "@/lib/project";
import { alertProjectOwner } from "@/lib/project-alerts";
import { mailAnswer } from "@/lib/project-mail";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const no = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });
const FIELDS = "id,kind,section,body,created_at,answer,answered_at,closed_at";
// Each one buzzes the owner's phone, so a leaked link must not be able to do it
// all night.
const AN_HOUR = 20;

export async function GET(req: NextRequest) {
  try {
    const who = await projectReader(req);
    if (!who) return no("sign_in", 401);
    const db = supabaseAdmin();
    const { data, error } = who.id
      ? await db.from("project_messages").select(FIELDS).eq("person_id", who.id)
          .order("created_at", { ascending: false }).limit(100)
      : await db.from("project_messages").select(`${FIELDS},project_people(name)`)
          .order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return NextResponse.json({
      ok: true,
      messages: (data ?? []).map(({ project_people: p, ...m }: any) => ({ ...m, name: p?.name ?? null })),
    });
  } catch (e: any) {
    console.error("project messages failed:", e?.message ?? e);
    return no("unavailable", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const who = await projectReader(req);
    if (!who) return no("sign_in", 401);
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== "object") return no("bad_request", 400);
    const db = supabaseAdmin();

    if (b.action) {
      if (!who.master) return no("unauthorised", 403);
      if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return no("bad_request", 400);
      const now = new Date().toISOString();
      let change: Record<string, string | null>;
      if (b.action === "answer") {
        const answer = typeof b.answer === "string" ? b.answer.trim() : "";
        if (!answer || answer.length > 4000) return no("bad_request", 400);
        change = { answer, answered_at: now, closed_at: now };
      } else if (b.action === "close") change = { closed_at: now };
      else if (b.action === "open") change = { closed_at: null };
      else return no("bad_request", 400);
      const { data, error } = await db.from("project_messages").update(change).eq("id", b.id).select("id");
      if (error) throw new Error(error.message);
      if (!data?.length) return no("not_found", 404);
      const mailed = b.action === "answer" && await mailAnswer(b.id, req.nextUrl.origin);
      return NextResponse.json({ ok: true, mailed });
    }

    if (!who.id) return no("owner_cannot_ask", 400);
    const body = typeof b.body === "string" ? b.body.trim() : "";
    const kind = b.kind === "feedback" ? "feedback" : "question";
    if (!body) return no("empty", 400);
    // Longer than the box on the page allows, for the answers from the designs.
    if (body.length > 6000) return no("too_long", 400);
    const section = typeof b.section === "string" ? b.section.slice(0, 80) : null;

    const { count, error: counting } = await db.from("project_messages")
      .select("id", { count: "exact", head: true }).eq("person_id", who.id)
      .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
    if (counting) throw new Error(counting.message);
    if ((count ?? 0) >= AN_HOUR) return no("too_many", 429);

    const { data, error } = await db.from("project_messages")
      .insert({ person_id: who.id, kind, section, body }).select(FIELDS).single();
    if (error) throw new Error(error.message);

    await alertProjectOwner(
      `${kind === "question" ? "Question" : "Feedback"} from ${who.name}`, body, req.nextUrl.origin);
    return NextResponse.json({ ok: true, message: data });
  } catch (e: any) {
    console.error("project message failed:", e?.message ?? e);
    return no("unavailable", 500);
  }
}
