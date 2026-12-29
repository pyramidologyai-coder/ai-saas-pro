/**
 * /api/project/mail — updates by email.
 *
 *   GET                              the reader's own address; for the owner,
 *                                    the news that would go out and whether a
 *                                    mailbox is connected
 *   POST { email }                   a reader sets their address, "" removes it
 *   POST { email, id }               the owner sets somebody else's
 *   POST { action: "send", note }    the owner sends the latest news
 */
import { NextRequest, NextResponse } from "next/server";
import { readMailConfig } from "@/lib/gmail";
import { projectReader } from "@/lib/project";
import { goodAddress, latestNews, mailNews } from "@/lib/project-mail";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const no = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });

export async function GET(req: NextRequest) {
  try {
    const who = await projectReader(req);
    if (!who) return no("sign_in", 401);
    if (!who.master) {
      const { data, error } = await supabaseAdmin().from("project_people").select("email").eq("id", who.id!).maybeSingle();
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, email: data?.email ?? null });
    }
    const [news, mail] = await Promise.all([latestNews(), readMailConfig()]);
    return NextResponse.json({ ok: true, news, connected: !!(mail?.refresh_token && mail.sender_email) });
  } catch (e: any) {
    console.error("project mail failed:", e?.message ?? e);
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

    if (b.action === "send") {
      if (!who.master) return no("unauthorised", 403);
      const mail = await readMailConfig();
      if (!mail?.refresh_token || !mail.sender_email) return no("not_connected", 409);
      const news = await latestNews();
      if (!news) return no("no_news", 409);
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
      const { data, error } = await db.from("project_people").select("id,name,email")
        .is("removed_at", null).not("email", "is", null).limit(50);
      if (error) throw new Error(error.message);
      const sent: string[] = [], failed: string[] = [];
      // One email each, so nobody sees another person's address.
      await Promise.all((data ?? []).map(async p => {
        const r = await mailNews({ name: p.name, email: p.email! }, news, note, req.nextUrl.origin);
        if (!r.ok) { console.error("project news failed:", r.error); failed.push(p.name); return; }
        sent.push(p.name);
        await db.from("project_people").update({ mailed_at: new Date().toISOString() }).eq("id", p.id);
      }));
      return NextResponse.json({ ok: true, sent, failed });
    }

    // Whose address: their own, whatever id they send. Only the owner may name
    // another person.
    const id = who.master ? b.id : who.id;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || typeof b.email !== "string") return no("bad_request", 400);
    const email = b.email.trim();
    if (email && !goodAddress(email)) return no("bad_address", 400);
    const { data, error } = await db.from("project_people")
      .update({ email: email || null }).eq("id", id).is("removed_at", null).select("id");
    if (error) throw new Error(error.message);
    return data?.length ? NextResponse.json({ ok: true, email: email || null }) : no("not_found", 404);
  } catch (e: any) {
    console.error("project mail failed:", e?.message ?? e);
    return no("unavailable", 500);
  }
}
