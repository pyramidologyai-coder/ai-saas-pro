/**
 * The staff assistant console, inside the dashboard.
 *
 * Separate from /api/chat because the shape of the problem is different: this
 * caller is already authenticated, already scoped to a business, and may act
 * on what it sees. Sharing a route with the public chat would mean one set of
 * guards trying to serve two very different threat models.
 *
 * It began as the owner's insights assistant only. It now answers for any of
 * the business's *internal* agents — HR, payroll, finance, owner insights — so
 * a manager can ask each of them from one place. The agent is named by its
 * slug; a request with no slug falls back to the owner insights agent, so the
 * old callers keep working unchanged.
 *
 * Two things stay owner-insights-only, on purpose:
 *  - the live figures briefing (today's diary and the week), and
 *  - the [[DO]] action tag that can confirm or move a booking.
 * HR, payroll and finance answer from their own compiled prompt — their typed
 * notes and documents — and are given no booking figures and no power to act.
 * An HR agent has no business reading the diary, and none of them books.
 *
 * Actions (owner only) are referred to by the NUMBER the assistant was shown,
 * never by id. The server resolves that number against the same window it just
 * sent.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { askModel } from "@/lib/llm";
import { verifiedScope, mayTouch } from "@/lib/auth";

const DO_TAG =
  /\[\[DO\s+action="([a-z_]+)"\s+ref="(\d+)"(?:\s+when="([^"]*)")?\s*\]\]/i;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { slug, messages } = body;
    if (!slug || !Array.isArray(messages)) {
      return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
    }
    // Which internal agent to talk to. No slug means the owner insights agent,
    // so the dashboard's original "Ask your assistant" keeps working.
    const wantSlug = typeof body.agent === "string" && body.agent.trim()
      ? body.agent.trim() : null;

    const scope = await verifiedScope(req);
    if (!mayTouch(scope, slug)) {
      return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    }
    const role = scope.master ? "owner" : (scope.role ?? "viewer");

    // The staff agents speak about the business's own affairs — its figures, its
    // HR policy, its payroll. That is for the people who run it, not every seat
    // with a dashboard login. Role-scoped access for individual staff is a
    // separate, later piece of work; until then this is owner and manager only,
    // the same bar /api/ask already holds for the figures.
    if (!["owner", "manager"].includes(role)) {
      return NextResponse.json({
        ok: false, reason: "not_allowed",
        reply: "Your role can see the dashboard but not talk to the staff assistants.",
      }, { status: 403 });
    }

    const db = supabaseAdmin();

    const { data: tenant } = await db
      .from("tenants").select("id").eq("slug", slug).maybeSingle();
    if (!tenant) {
      return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
    }

    // Resolve the agent. A named one is matched by slug within this business; no
    // name falls back to the owner insights agent. Either way it must be active.
    let agentQ = db
      .from("ai_employees")
      .select("id, persona_name, compiled_prompt, sector_id, audience")
      .eq("tenant_id", (tenant as any).id)
      .eq("status", "active");
    agentQ = wantSlug ? agentQ.eq("slug", wantSlug) : agentQ.eq("sector_id", "owner");
    const { data: agent } = await agentQ.limit(1).maybeSingle();

    if (!agent?.compiled_prompt) {
      return NextResponse.json({
        ok: false, reason: "no_assistant",
        reply: wantSlug
          ? "That assistant isn't set up yet. An owner can add it from the AI employees page."
          : "No assistant is set up for this business yet. An owner can add " +
            "one from the AI employees page.",
      });
    }

    // THE GATE, again. This console reaches staff-only agents, so the agent it
    // resolved must be an internal one. A public (customer-facing) agent is
    // reached through the public page, not here — refusing it keeps the two
    // threat models apart even if a public slug is passed by mistake or on
    // purpose.
    if ((agent as any).audience !== "internal") {
      return NextResponse.json({
        ok: false, reason: "not_internal",
        reply: "That's a customer-facing agent. You can talk to it from its own page.",
      }, { status: 403 });
    }

    const isOwnerInsights = (agent as any).sector_id === "owner";

    const now = new Date().toLocaleDateString("en-GB", {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
      timeZone: "Asia/Kuala_Lumpur",
    });

    // Only the owner insights agent is given live figures and the power to act.
    // The others answer from their compiled prompt alone.
    let context = "";
    let days = 1;
    if (isOwnerInsights) {
      // How far ahead to look. "Tomorrow" and "this week" are common enough to
      // be worth reading off the last message.
      const last = String(messages[messages.length - 1]?.content ?? "");
      days = /week/i.test(last) ? 7 : /tomorrow/i.test(last) ? 2 : 1;

      const [{ data: today }, { data: brief }] = await Promise.all([
        db.rpc("today_briefing", { p_slug: slug, p_days: days }),
        db.rpc("business_briefing", { p_slug: slug, p_days: 7 }),
      ]);

      context =
        `\n\nTODAY (${days === 1 ? "today" : `next ${days} days`}). ` +
        `These are the only bookings you may act on, by their ref number.\n` +
        JSON.stringify(today, null, 1) +
        `\n\nTHE LAST 7 DAYS\n` + JSON.stringify(brief, null, 1);
    }

    const result = await askModel({
      system: `${(agent as any).compiled_prompt}\n\nToday is ${now}.${context}`,
      messages: messages.slice(-12).map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content ?? ""),
      })),
    });

    let reply = result.text;
    let acted: string | null = null;

    // The action tag is honoured only for the owner insights agent. A staff
    // agent that somehow emitted it would have it stripped and ignored — HR and
    // payroll do not move the diary.
    const tag = reply.match(DO_TAG);
    if (tag) {
      reply = reply.replace(DO_TAG, "").trim();
      if (isOwnerInsights) {
        const { data: outcome } = await db.rpc("owner_action", {
          p_slug: slug, p_role: role,
          p_action: tag[1].toLowerCase(),
          p_ref: Number(tag[2]),
          p_when: tag[3] || null,
          p_days: days,
        });
        const o = outcome as any;
        acted = o?.ok ? "done" : "failed";
        // The database's own words beat a model paraphrasing what it thinks
        // happened — especially when it didn't.
        if (o?.say) reply = reply ? `${reply}\n\n${o.say}` : o.say;
        else if (!o?.ok) reply = `${reply}\n\nThat didn't work — ${String(o?.reason ?? "unknown").replace(/_/g, " ")}.`;
      }
    }

    return NextResponse.json({ ok: true, reply, acted, agent: (agent as any).persona_name });
  } catch (e: any) {
    console.error("assistant failed:", e?.message ?? e);
    return NextResponse.json({
      ok: false, reason: "unavailable",
      reply: "I couldn't reach the assistant just then. Try again in a moment.",
    }, { status: 500 });
  }
}
