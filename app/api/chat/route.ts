/**
 * The brain. One message in, one reply out.
 *
 * Implements the 9 steps in docs/RUNTIME.md, in that order.
 * Step numbers below map 1:1 to that document — keep them in step.
 *
 * TODO markers are the work. Everything else is the contract.
 */

import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmail, bookingEmail, alertEmail } from "@/lib/email";
import { askModel } from "@/lib/llm";
import { verifiedScope } from "@/lib/auth";

const MAX_CHARS = 2000;
const COST_CAP_USD = 0.40;
const HISTORY_TURNS = 10;

export async function POST(req: NextRequest) {
  try {
    // ── 1 · Receive ─────────────────────────────────────────────────────────
    const body = await req.json();
    const { slug, session, message } = body;
    const agentSlug = typeof body?.agent === "string" && body.agent ? body.agent : null;
    // Where the message came from. The website chat doesn't send this, so it
    // stays "webchat"; the WhatsApp webhook sends "whatsapp" so the conversation
    // is labelled by its real channel for the inbox and analytics.
    const channel = typeof body?.channel === "string" && body.channel ? body.channel : "webchat";

    if (!slug || !session || typeof message !== "string") {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    if (message.length > MAX_CHARS) {
      return NextResponse.json({ error: "too_long" }, { status: 400 });
    }
    // TODO rate limit: 20 messages per session per minute

    const db = supabaseAdmin();

    // ── 2 · Dedupe ──────────────────────────────────────────────────────────
    // The browser will retry. A retry must never produce a second answer.
    const minute = new Date().toISOString().slice(0, 16);
    const idempotencyKey = crypto
      .createHash("sha256")
      .update(`${session}|${message}|${minute}`)
      .digest("hex")
      .slice(0, 32);

    const { data: dupe } = await db
      .from("messages")
      .select("conversation_id")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (dupe) {
      const { data: prev } = await db
        .from("messages")
        .select("body")
        .eq("conversation_id", dupe.conversation_id)
        .eq("sender_type", "ai")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return NextResponse.json({ reply: prev?.body ?? "", conversation_id: dupe.conversation_id });
    }

    // ── 3 · Resolve ─────────────────────────────────────────────────────────
    // tenant_id comes from the slug lookup, server-side. Never from the body.
    const { data: tenant } = await db
      .from("tenants")
      .select("id, name, wallet_balance_usd, timezone, default_language")
      .eq("slug", slug)
      .maybeSingle();

    if (!tenant) return NextResponse.json({ error: "not_found" }, { status: 404 });

    // Domain whitelist — before spending anything.
    // The browser sets Origin; it cannot be forged by page JavaScript.
    const origin = req.headers.get("origin");
    const { data: allowed } = await db.rpc("is_domain_allowed", {
      p_slug: slug,
      p_origin: origin,
    });
    if (allowed !== true) {
      console.warn(`blocked origin "${origin}" for tenant "${slug}"`);
      return NextResponse.json({ error: "origin_not_allowed" }, { status: 403 });
    }

    // Which agent. A business can run several: a public receptionist, an
    // internal HR agent, and so on. No agent named means the primary one.
    let q = db
      .from("ai_employees")
      .select("id, persona_name, compiled_prompt, compiled_tokens, status, audience, slug, sector_id")
      .eq("tenant_id", tenant.id)
      .eq("status", "active");

    q = agentSlug
      ? q.eq("slug", agentSlug)
      : q.order("is_primary", { ascending: false });

    let { data: employee } = await q.limit(1).maybeSingle();

    if (!employee) return NextResponse.json({ error: "no_agent" }, { status: 503 });

    // THE GATE. An internal agent knows staff-only material — HR policy,
    // payroll process, finance rules. It must never answer an anonymous
    // visitor, whatever the origin check said.
    if (employee.audience === "internal") {
      // Verify the session — a slug prefix on an unsigned cookie is not proof.
      // ownsThis holds only for the checked master cookie or a signed tenant
      // cookie for this same business.
      const scope = await verifiedScope(req);
      const ownsThis = scope.master || scope.slug === slug;
      if (!ownsThis) {
        console.warn(`blocked anonymous access to internal agent "${employee.slug}" (${slug})`);
        return NextResponse.json({ error: "staff_only" }, { status: 403 });
      }
    }

    // customer + conversation: find or create
    let { data: customer } = await db
      .from("customers")
      .select("id, opted_out")
      .eq("tenant_id", tenant.id)
      .eq("external_id", session)
      .maybeSingle();

    if (!customer) {
      const { data: created } = await db
        .from("customers")
        .insert({ tenant_id: tenant.id, external_id: session })
        .select("id, opted_out")
        .single();
      customer = created!;
    }

    let { data: conversation } = await db
      .from("conversations")
      .select("id, ai_cost_usd, status, ai_employee_id")
      .eq("tenant_id", tenant.id)
      .eq("customer_id", customer.id)
      .in("status", ["open", "escalated"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!conversation) {
      const { data: created } = await db
        .from("conversations")
        .insert({
          tenant_id: tenant.id,
          ai_employee_id: employee.id,
          customer_id: customer.id,
          channel,
        })
        .select("id, ai_cost_usd, status, ai_employee_id")
        .single();
      conversation = created!;
    }

    // Continue with whichever agent owns this conversation — a prior handover
    // may have moved it — unless the caller asked for a specific one. Only ever
    // follow it to another active public agent, so continuity can never carry a
    // customer into an internal agent that the gate above would have blocked.
    if (!agentSlug && conversation.ai_employee_id
        && conversation.ai_employee_id !== employee.id) {
      const { data: owner } = await db
        .from("ai_employees")
        .select("id, persona_name, compiled_prompt, compiled_tokens, status, audience, slug, sector_id")
        .eq("id", conversation.ai_employee_id)
        .eq("status", "active")
        .eq("audience", "public")
        .maybeSingle();
      if (owner) employee = owner;
    }

    // ── 4 · Hard blocks ─────────────────────────────────────────────────────
    // Return before spending anything. These are not warnings.
    if (customer.opted_out) {
      return NextResponse.json({ error: "opted_out" }, { status: 403 });
    }
    if (Number(tenant.wallet_balance_usd) <= 0) {
      return NextResponse.json({
        reply: "This assistant is paused right now. Someone will be with you shortly.",
        conversation_id: conversation.id,
      });
    }
    if (Number(conversation.ai_cost_usd) >= COST_CAP_USD) {
      await openEscalation(db, tenant.id, conversation.id, "cost_cap_exceeded", "cost_governor", { slug, business: tenant.name, color: (tenant as any).brand_color ?? "#1D6A8C", origin: req.nextUrl.origin, message });
      return NextResponse.json({
        reply: "Let me get a colleague to help you with this — they'll be in touch shortly.",
        conversation_id: conversation.id,
      });
    }

    // ── 5 · Load ────────────────────────────────────────────────────────────
    // Read the cached prompt. Do NOT compile here (ADR-004).
    if (!employee.compiled_prompt) {
      console.error(`ai_employees ${employee.id} has no compiled_prompt`);
      return NextResponse.json({ error: "not_configured" }, { status: 503 });
    }

    const { data: history } = await db
      .from("messages")
      .select("sender_type, body")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .limit(HISTORY_TURNS);

    const turns = (history ?? []).reverse().map(m => ({
      role: m.sender_type === "customer" ? ("user" as const) : ("assistant" as const),
      content: m.body,
    }));

    // ── 6 · Ask the model ───────────────────────────────────────────────────
    const started = Date.now();
    // An insights agent is useless without the numbers. Rather than let the
    // model compose queries — one injection away from reading another tenant —
    // we hand it a fixed briefing and it explains what it's given.
    let briefing = "";
    if ((employee as any).sector_id === "owner") {
      try {
        const days = /month|30 day/i.test(message) ? 30
                   : /year|12 month/i.test(message) ? 365
                   : /today/i.test(message) ? 1 : 7;
        const { data: brief } = await db.rpc("business_briefing", {
          p_slug: slug, p_days: days,
        });
        if (brief) {
          briefing = `\n\nLIVE FIGURES (last ${days} days). These are the only ` +
            `numbers you have. Do not invent any others.\n` +
            JSON.stringify(brief, null, 1);
        }
      } catch (e: any) {
        console.error("briefing failed:", e?.message ?? e);
      }
    }

    // The model has no clock. Without today's date it cannot resolve
    // "tomorrow" or "next Tuesday" into a real booking time.
    const today = new Date().toLocaleDateString("en-GB", {
      weekday: "long", year: "numeric", month: "long", day: "numeric",
      timeZone: tenant.timezone ?? "Asia/Kuala_Lumpur",
    });

    // Tell the agent who it may hand a customer to. Public colleagues only —
    // the query never returns an internal agent, so a public agent is not even
    // aware they exist and cannot be argued into naming one.
    let colleagues = "";
    try {
      const { data: mates } = await db.rpc("public_colleagues", { p_agent_id: employee.id });
      const list = (mates as any[]) ?? [];
      if (list.length > 0) {
        colleagues =
          `\n\nHANDING OVER. If the customer needs something a colleague handles ` +
          `better, pass the conversation to them by ending your reply with this ` +
          `tag on its own line. Never write the word "handover" or show the tag ` +
          `to the customer — just answer, and add the tag if it is needed:\n` +
          `[[HANDOVER to="slug" reason="why"]]\nColleagues:\n` +
          list.map(c => `- ${c.name}, ${c.department} (slug: ${c.slug})`).join("\n");
      }
    } catch (e: any) {
      console.error("colleagues failed:", e?.message ?? e);
    }

    const result = await askModel({
      system: `${employee.compiled_prompt}\n\nToday is ${today}.${briefing}${colleagues}${DIALECT}`,
      messages: [...turns, { role: "user", content: message }],
    });
    const latencyMs = Date.now() - started;

    // ── 7 · Act ─────────────────────────────────────────────────────────────
    let reply = result.text;

    // Handover: the agent may pass the conversation to a public colleague. The
    // tag is stripped, and handover() validates the target and enforces the
    // public→internal rule in the database. Wrapped so a handover failure can
    // never break the reply; on any refusal the customer just gets the answer
    // with the tag removed and is never shown the target or the reason.
    let handedOver = false;
    const ho = parseHandoverTag(reply);
    if (ho) {
      reply = reply.replace(HANDOVER_TAG, "").trim();
      try {
        const { data: hres } = await db.rpc("handover", {
          p_conversation_id: conversation.id,
          p_from_agent: employee.id,
          p_to_slug: ho.to,
          p_reason: ho.reason || null,
        });
        const h = hres as any;
        if (h?.ok) {
          handedOver = true;
          const dept = h.department ? `, who looks after ${String(h.department).toLowerCase()}` : "";
          const line = `You're now speaking with ${h.name}${dept}. How can they help?`;
          reply = reply ? `${reply}\n\n${line}` : line;
        }
      } catch (e: any) {
        console.error("handover failed:", e?.message ?? e);
      }
    }

    // Escalation: the prompt tells the agent to say a colleague will follow up.
    // We detect that and record it, so the owner sees it in the dashboard. Skip
    // it when a handover already happened this turn — the handover is the
    // resolution, and the detector, which matches "colleague", would otherwise
    // fire on the model's own handover wording and overwrite the introduction
    // to the new agent with a generic "someone will follow up".
    if (!handedOver && needsHuman(message, reply)) {
      await openEscalation(db, tenant.id, conversation.id, "agent_requested", "agent", { slug, business: tenant.name, color: (tenant as any).brand_color ?? "#1D6A8C", origin: req.nextUrl.origin, message });
      reply = "Let me get a colleague to help with this — someone will follow up with you shortly.";
    }

    // Someone who talks about booking and then drifts off is a near miss the
    // business never hears about. Record what we had, so it can be followed up.
    if (!BOOK_TAG.test(reply) && /book|appointment|slot|reserve|temujanji/i.test(message)) {
      db.rpc("note_booking_attempt", {
        p_tenant_slug: slug,
        p_conversation_id: conversation.id,
        p_payload: { service: null, when: null, name: null, contact: null },
      }).then(() => {}, () => {});
    }

    // Booking: the agent emits a [[BOOK ...]] tag when it has all four details.
    // We strip the tag from what the customer sees, then try to save it.
    const booking = parseBookingTag(reply);
    // Told to the page so it can react to the booking itself (the Simple
    // figure celebrates), rather than guessing from the wording of the reply.
    let booked = false;
    if (booking) {
      reply = reply.replace(BOOK_TAG, "").trim();

      const { data: result } = await db.rpc("create_booking", {
        p_tenant_slug: slug,
        p_conversation_id: conversation.id,
        p_service_name: booking.service,
        p_scheduled_at: booking.when,
        p_customer_name: booking.name,
        p_phone: booking.phone || null,
        p_email: booking.email || null,
        p_reason: booking.reason || null,
      });

      const r = result as any;
      if (r?.ok) {
        booked = true;
        // Confirm by email if we know where to send it. Never blocks the reply.
        // The agent asked for this directly, so it beats scraping the text.
        const email = booking.email || extractEmail(message) || extractEmail(reply);
        if (email) {
          // the link that lets them cancel without phoning
          let manageUrl: string | null = null;
          try {
            const { data: u } = await db.rpc("booking_manage_url", {
              p_booking_id: r.booking_id, p_origin: req.nextUrl.origin,
            });
            manageUrl = (u as string) ?? null;
          } catch { /* the email is still worth sending without it */ }

          const mail = bookingEmail({
            business: tenant.name,
            manageUrl,
            service: r.service,
            when: formatWhen(r.scheduled_at, tenant.timezone),
            name: booking.name || "there",
            color: (tenant as any).brand_color ?? "#1D6A8C",
            phone: (tenant as any).phone ?? null,
          });
          // Awaited: an unawaited send does not survive the function being
          // frozen once the reply returns, and its 10s abort then fires on
          // wall-clock time. This is the booking confirmation — the one email
          // the whole product is judged on — so it waits.
          await sendEmail({ to: email, kind: "booking", tenantId: tenant.id, ...mail }).catch(() => {});
        }
        // The agent already confirmed in its own voice. Repeating it here reads
        // clumsy, so we only append if the agent somehow said nothing.
        if (!reply) {
          reply = `Booked: ${r.service}, ${formatWhen(r.scheduled_at, tenant.timezone)}. See you then, ${booking.name}.`;
        } else if (r.with) {
          // The agent doesn't know who's free until the booking is made, so the
          // practitioner's name is added after the fact rather than guessed.
          reply = `${reply}\n\nYou're with ${r.with}.`;
        }
      } else {
        reply = bookingFailureMessage(r?.reason);
      }
    }

    // ── 8 · Persist ─────────────────────────────────────────────────────────
    // Before returning. If the browser drops the response, this must survive.
    await db.from("messages").insert([
      {
        tenant_id: tenant.id,
        conversation_id: conversation.id,
        sender_type: "customer",
        body: message,
        idempotency_key: idempotencyKey,
      },
      {
        tenant_id: tenant.id,
        conversation_id: conversation.id,
        sender_type: "ai",
        body: reply,
      },
    ]);

    // The three cost numbers. Cheap now, near-impossible to backfill.
    await db.from("ai_decision_log").insert({
      tenant_id: tenant.id,
      conversation_id: conversation.id,
      ai_employee_id: employee.id,
      decision_type: "response_generated",
      model_used: result.model,
      tokens_in: result.tokensIn,
      tokens_out: result.tokensOut,
      cached_tokens: result.cachedTokens,
      actual_execution_cost: result.costUsd,
      allocated_platform_cost: 0.001,
      billable_usage_value: 0.05,
      latency_ms: latencyMs,
    });

    await db.rpc("debit_wallet", {
      p_tenant_id: tenant.id,
      p_conversation_id: conversation.id,
      p_amount_usd: result.costUsd,
    });
    // debit_wallet is defined in db/0003_functions.sql

    // ── 9 · Reply ───────────────────────────────────────────────────────────
    return NextResponse.json({ reply, conversation_id: conversation.id, booked });

  } catch (err) {
    console.error("chat route failed:", err);
    // Never a stack trace, never a spinner that doesn't end.
    return NextResponse.json({
      reply: "Give me a moment — I'll have someone get back to you.",
    }, { status: 200 });
  }
}


// ─── Booking helpers ─────────────────────────────────────────────────────────

/**
 * The agent signals a confirmed booking with a machine-readable tag:
 *   [[BOOK service="General consultation" when="2026-09-02T15:00" name="Aisyah"]]
 * Parsing a tag is far more reliable than parsing prose, and the tag never
 * reaches the customer.
 */
// The agent now sends contact details too. Older agents may still emit the
// three-field form, so both are accepted — a prompt that hasn't been rebuilt
// yet should degrade, not break.
const BOOK_TAG = /\[\[BOOK\s+service="([^"]*)"\s+when="([^"]*)"\s+name="([^"]*)"(?:\s+phone="([^"]*)")?(?:\s+email="([^"]*)")?(?:\s+reason="([^"]*)")?\s*\]\]/i;

// The agent hands a conversation to a colleague. The server validates the
// target and enforces the public→internal rule; the model only names a slug.
const HANDOVER_TAG = /\[\[HANDOVER\s+to="([^"]*)"(?:\s+reason="([^"]*)")?\s*\]\]/i;

function parseHandoverTag(text: string): { to: string; reason: string } | null {
  const m = text.match(HANDOVER_TAG);
  if (!m || !m[1]?.trim()) return null;
  return { to: m[1].trim(), reason: (m[2] ?? "").trim() };
}

type BookingTag = {
  service: string; when: string; name: string;
  phone: string; email: string; reason: string;
};

function parseBookingTag(text: string): BookingTag | null {
  const m = text.match(BOOK_TAG);
  if (!m) return null;

  const when = new Date(m[2]);
  if (isNaN(when.getTime())) return null;   // unparseable date: treat as no booking

  return {
    service: m[1].trim(),
    when: m[2].trim(),
    name: (m[3] ?? "").trim(),
    phone: (m[4] ?? "").trim(),
    email: (m[5] ?? "").trim(),
    reason: (m[6] ?? "").trim(),
  };
}

function bookingFailureMessage(reason?: string): string {
  switch (reason) {
    case "slot_taken":
      return "That slot has just been taken, sorry. Would another time work?";
    case "outside_hours":
    case "closed_that_day":
      return "We're closed at that time. Could you pick a time within our opening hours?";
    case "in_the_past":
      return "That time has already passed — which day did you have in mind?";
    case "fully_booked":
      return "We're fully booked at that time. Would another slot work?";
    case "no_contact":
      return "Before I confirm — could I take a phone number, in case anything changes?";
    case "bad_phone":
      return "That number looks a little short. Could you give it to me again?";
    case "unknown_service":
      return "I couldn't match that to one of our services. Which one did you want?";
    default:
      return "I couldn't complete that booking. Let me get a colleague to help — someone will follow up shortly.";
  }
}

function formatWhen(iso: string, timeZone?: string | null): string {
  try {
    return new Date(iso).toLocaleString("en-GB", {
      weekday: "long", day: "numeric", month: "long",
      hour: "2-digit", minute: "2-digit",
      timeZone: timeZone ?? "Asia/Kuala_Lumpur",
    });
  } catch {
    return iso;
  }
}

/**
 * Cheap escalation detector for v1. The prompt does the real work — this just
 * notices when the agent handed over, so the owner sees it in the dashboard.
 * Replace with structured tool-calling when the golden tests demand it.
 */
function needsHuman(customerMsg: string, agentReply: string): boolean {
  const reply = agentReply.toLowerCase();
  // The model does not reliably reach for the same words twice. Asked to waive a
  // fee it answered "I can pass your request to our clinic manager to follow up
  // with you", which matched none of the original five phrases, so the promise
  // was made to the customer and recorded nowhere. These cover the handover
  // wordings actually seen; the phrase list is the weakness, not the coverage,
  // and the real fix is an [[ESCALATE]] tag the model emits deliberately.
  const handedOver =
    reply.includes("colleague") ||
    reply.includes("someone will get back") ||
    reply.includes("will follow up with you") ||
    reply.includes("follow up with you") ||
    reply.includes("pass your request") ||
    reply.includes("pass it to the owner") ||
    reply.includes("pass this to the owner") ||
    reply.includes("clinic manager") ||
    reply.includes("our manager") ||
    reply.includes("the manager");

  const msg = customerMsg.toLowerCase();
  const urgent =
    msg.includes("refund") ||
    msg.includes("complain") ||
    msg.includes("allergic") ||
    msg.includes("reaction") ||
    msg.includes("burn") ||
    msg.includes("lawyer") ||
    msg.includes("manager");

  return handedOver || urgent;
}

async function openEscalation(
  db: ReturnType<typeof supabaseAdmin>,
  tenantId: string,
  conversationId: string,
  reason: string,
  source: string,
  notify?: { slug: string; business: string; color: string; origin: string; message: string },
) {
  await db.from("escalations").insert({
    tenant_id: tenantId,
    conversation_id: conversationId,
    reason,
    trigger_source: source,
  });

      // Tell the owner. An escalation nobody sees is the same as no escalation.
      try {
        if (notify) {
          const { data: targets } = await db.rpc("notify_targets", { p_tenant_slug: notify.slug });
          for (const to of ((targets as any)?.emails ?? []).slice(0, 3)) {
            const mail = alertEmail({
              business: notify.business,
              customer: "A visitor",
              reason,
              message: notify.message,
              color: notify.color,
              origin: notify.origin,
              slug: notify.slug,
            });
            await sendEmail({ to, kind: "escalation", tenantId, ...mail }).catch(() => {});
          }
        }
      } catch { /* alerting must never break the reply */ }
  await db.from("conversations")
    .update({ status: "escalated", escalated_at: new Date().toISOString(), escalation_reason: reason })
    .eq("id", conversationId);
}


/** Pull an email address out of a message, if the customer gave one. */
function extractEmail(text: string): string | null {
  const m = text?.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  return m ? m[0] : null;
}

/**
 * Which Arabic, and which Malay. "Reply in the customer's language" left the
 * model answering every Arabic speaker in formal Modern Standard Arabic, which
 * reads like a government letter to someone who wrote in Gulf or Egyptian
 * dialect. Mirroring the variety the customer writes in is what a person at
 * the counter would do. Added here, at runtime, rather than to each sector
 * template, so every agent has it from the next message without a rebuild.
 *
 * Naming the dialects was enough for Egyptian but not for Gulf: tested on
 * 6 Dec, a Gulf question came back in near-formal Arabic. The marker words
 * below are what the model was missing; each list is the handful of everyday
 * words that give a dialect away, and the instruction is to answer with them.
 */
const DIALECT =
  "\n\nLANGUAGE. Answer in the language and the variety the customer writes in. " +
  "If they write Arabic in a dialect, reply in that same dialect, plainly, using " +
  "its everyday words, not formal Arabic with a few dialect words added. Recognise " +
  "them by words like these, and answer with words like these: " +
  "Gulf (وش، ابي، أبغى، شلون، الحين، زين، وايد، عندكم، تبي، نقدر، يصير); " +
  "Egyptian (عايز، إزاي، امتى، كده، بتاع، دلوقتي، ممكن، تحب); " +
  "Levantine (شو، بدي، كيف، هلق، منيح، كتير، فيك); " +
  "Iraqi (شكو، أريد، هواية، شلون، اكو، ماكو). " +
  "If they write formal Arabic, or you cannot tell, use simple Modern Standard " +
  "Arabic. If they mix Malay and English, mix the same way. Prices, times, dates " +
  "and names stay exact in every language.";
