/**
 * /api/team-chat — one group for a business's people and its AI employees.
 *
 * GET  ?slug=x[&as=staff]             who is in the room and the latest messages
 * GET  ?slug=x&unread=1[&as=staff]    only how many messages this person has not read
 * POST { slug, id, body, to, as }     say something; `to` names the agents asked
 * POST { slug, read, as }             `read` is the newest message they have on screen
 *
 * Reached from two places with two different sign-ins: the dashboard (a
 * business or master session) and /staff/<slug> (one named employee). Not
 * behind middleware, which knows only the first, so the session and the slug
 * are both checked here on every request.
 *
 * Agents speak only when spoken to. A person picks them or writes @name, and an
 * agent may call in a colleague the same way. That is what lets them talk to
 * each other, and MAX_REPLIES is what stops them: without it two polite agents
 * thank each other until the money runs out.
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { askModel } from "@/lib/llm";
import {
  TENANT_COOKIE, mayTouch, verifiedScope, verifiedStaff, verifiedTenant,
} from "@/lib/auth";
import {
  cleanReply, inRoom, mentioned, roomRules, transcriptFor,
  type RoomAgent, type RoomMessage,
} from "@/lib/team-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHOWN = 100;
const CONTEXT = 30;
const MAX_CHARS = 2000;
const MAX_REPLIES = 5;
// Stop starting new replies after this long. Each reply is saved as it is
// written, so a slow model costs the last voices and not the whole answer.
const BUDGET_MS = 35_000;
const PEOPLE_PER_MINUTE = 30;
const REPLIES_PER_HOUR = 120;

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Db = ReturnType<typeof supabaseAdmin>;
type Me = { key: string; role: string; staffId: string | null; userId: string | null };

/** Who is asking, or null. `asStaff` is the staff page, which must not quietly
 *  speak as the owner because the owner once signed in on the same phone. */
async function whoIs(req: NextRequest, slug: string, asStaff: boolean): Promise<Me | null> {
  if (asStaff) {
    const s = await verifiedStaff(req);
    return s && s.slug === slug
      ? { key: `s.${s.staffId}`, role: s.role, staffId: s.staffId, userId: null } : null;
  }
  const scope = await verifiedScope(req);
  if (!mayTouch(scope, slug)) return null;
  if (scope.master) return { key: "master", role: "owner", staffId: null, userId: null };
  const role = scope.role ?? "viewer";
  // Newer cookies name the person who signed in; older ones only their role.
  const t = await verifiedTenant(req.cookies.get(TENANT_COOKIE)?.value);
  const who = (t as { who?: string } | null)?.who ?? "";
  const id = who.slice(2);
  return {
    key: who || `r.${role}`, role,
    staffId: who.startsWith("s.") ? id : null,
    userId: who.startsWith("u.") ? id : null,
  };
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The name the others will see. */
async function nameOf(db: Db, me: Me, tenantId: string): Promise<string | null> {
  if (me.key === "master") return "Automology";
  if (me.staffId) {
    // Active, and of this business: a staff cookie outlives being removed.
    const { data } = await db.from("staff").select("name")
      .eq("id", me.staffId).eq("tenant_id", tenantId).eq("status", "active").maybeSingle();
    return (data as { name: string } | null)?.name ?? null;
  }
  if (me.userId) {
    try {
      const { data } = await db.auth.admin.getUserById(me.userId);
      const n = data?.user?.user_metadata?.full_name ?? data?.user?.user_metadata?.name;
      if (typeof n === "string" && n.trim()) return n.trim().slice(0, 60);
    } catch { /* the role is still a true answer */ }
  }
  return title(me.role);
}

async function tenantIdOf(db: Db, slug: string): Promise<string | null> {
  const { data, error } = await db.from("tenants").select("id").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

async function room(db: Db, slug: string) {
  const { data: t, error } = await db.from("tenants").select("id, name").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  const tenant = t as { id: string; name: string } | null;
  if (!tenant) return null;
  const { data: rows, error: agentError } = await db.from("ai_employees")
    .select("id, slug, persona_name, department, sector_id, audience, is_primary, compiled_prompt")
    .eq("tenant_id", tenant.id).eq("status", "active")
    .order("is_primary", { ascending: false }).order("persona_name");
  if (agentError) throw new Error(agentError.message);
  const prompts = new Map<string, string>();
  const agents: RoomAgent[] = [];
  for (const a of (rows ?? []) as any[]) {
    if (!a.slug || !a.compiled_prompt || !inRoom(a)) continue;
    prompts.set(a.id, a.compiled_prompt);
    agents.push({ id: a.id, slug: a.slug, name: a.persona_name,
                  department: a.department, sector_id: a.sector_id, audience: a.audience });
  }
  return { tenant, agents, prompts };
}

async function latest(db: Db, tenantId: string, n: number) {
  const { data, error } = await db.from("team_messages")
    .select("id, author_kind, author_key, ai_employee_id, author_name, body, created_at")
    .eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(n);
  if (error) throw new Error(error.message);
  return ((data ?? []) as (RoomMessage & { author_key: string | null })[]).reverse();
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  if (!SLUG_RE.test(slug)) return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
  try {
    const me = await whoIs(req, slug, req.nextUrl.searchParams.get("as") === "staff");
    if (!me) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });

    const db = supabaseAdmin();
    // Asked every half minute by every open dashboard, so it stops here rather
    // than reading the whole room to count a few rows.
    if (req.nextUrl.searchParams.get("unread")) {
      const tenantId = await tenantIdOf(db, slug);
      if (!tenantId) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
      const { data, error } = await db.rpc("team_unread", { p_tenant: tenantId, p_key: me.key });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true, unread: Number(data) || 0 });
    }

    const r = await room(db, slug);
    if (!r) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });

    const [name, { data: staff }, messages] = await Promise.all([
      nameOf(db, me, r.tenant.id),
      db.from("staff").select("id, name, role").eq("tenant_id", r.tenant.id)
        .eq("status", "active").order("name"),
      latest(db, r.tenant.id, SHOWN),
    ]);
    if (!name) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });

    const slugOf = new Map(r.agents.map(a => [a.id, a.slug]));
    return NextResponse.json({
      ok: true,
      business: r.tenant.name,
      me: { name, role: me.role, can_write: me.role !== "viewer" },
      agents: r.agents.map(a => ({ slug: a.slug, name: a.name, department: a.department, sector_id: a.sector_id })),
      people: ((staff ?? []) as { id: string; name: string; role: string }[])
        .map(s => ({ name: s.name, role: s.role, you: s.id === me.staffId })),
      messages: messages.map(m => ({
        id: m.id, kind: m.author_kind, name: m.author_name, body: m.body, at: m.created_at,
        agent: m.ai_employee_id ? slugOf.get(m.ai_employee_id) ?? null : null,
        mine: m.author_kind === "person" && m.author_key === me.key,
      })),
    });
  } catch (e: any) {
    console.error("team chat read failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json().catch(() => null);
    const slug = typeof b?.slug === "string" ? b.slug : "";
    // Before the rules for writing, because a viewer reads as well.
    if (typeof b?.read === "string") {
      if (!SLUG_RE.test(slug) || !UUID_RE.test(b.read)) {
        return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
      }
      const reader = await whoIs(req, slug, b?.as === "staff");
      if (!reader) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });
      const db = supabaseAdmin();
      const tenantId = await tenantIdOf(db, slug);
      if (!tenantId) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
      const { error } = await db.rpc("team_mark_read", {
        p_tenant: tenantId, p_key: reader.key, p_message: b.read,
      });
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }

    const id = typeof b?.id === "string" ? b.id : "";
    const text = typeof b?.body === "string" ? b.body.trim() : "";
    const to: string[] = Array.isArray(b?.to)
      ? b.to.filter((x: unknown): x is string => typeof x === "string").slice(0, 20) : [];
    if (!SLUG_RE.test(slug) || !UUID_RE.test(id) || !text) {
      return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
    }
    if (text.length > MAX_CHARS) return NextResponse.json({ ok: false, reason: "too_long" }, { status: 400 });

    const me = await whoIs(req, slug, b?.as === "staff");
    if (!me) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });
    if (me.role === "viewer") return NextResponse.json({ ok: false, reason: "not_allowed" }, { status: 403 });

    const db = supabaseAdmin();
    const r = await room(db, slug);
    if (!r) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });
    const tenantId = r.tenant.id;
    const name = await nameOf(db, me, tenantId);
    if (!name) return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });

    const since = (ms: number) => new Date(Date.now() - ms).toISOString();
    const count = async (kind: string, ms: number) => {
      const { count: n, error } = await db.from("team_messages")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId).eq("author_kind", kind).gte("created_at", since(ms));
      if (error) throw new Error(error.message);
      return n ?? 0;
    };
    const [said, replied] = await Promise.all([count("person", 60_000), count("agent", 3_600_000)]);
    if (said >= PEOPLE_PER_MINUTE) {
      return NextResponse.json({ ok: false, reason: "too_many" }, { status: 429 });
    }

    const { error: saveError } = await db.from("team_messages").insert({
      id, tenant_id: tenantId, author_kind: "person", author_key: me.key,
      author_name: name, body: text,
    });
    if (saveError) {
      // The same id again is the browser retrying. It is already saved and the
      // agents were already asked, so asking them again would answer it twice.
      if (saveError.code === "23505") return NextResponse.json({ ok: true, repeat: true, failed: [] });
      throw new Error(saveError.message);
    }

    // Whoever was picked, then whoever the text calls by name.
    const queue: RoomAgent[] = r.agents.filter(a => to.includes(a.slug));
    for (const a of mentioned(text, r.agents)) if (!queue.includes(a)) queue.push(a);
    if (!queue.length) return NextResponse.json({ ok: true, failed: [] });
    if (replied >= REPLIES_PER_HOUR) return NextResponse.json({ ok: true, resting: true, failed: [] });

    const history: RoomMessage[] = await latest(db, tenantId, CONTEXT);
    const today = new Date().toLocaleDateString("en-GB", {
      weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Kuala_Lumpur",
    });
    const started = Date.now();
    const failed: string[] = [];
    let spoken = 0;

    while (queue.length && spoken < MAX_REPLIES && Date.now() - started < BUDGET_MS) {
      const agent = queue.shift()!;
      spoken += 1;
      try {
        const t0 = Date.now();
        const result = await askModel({
          system: `${r.prompts.get(agent.id)}\n\nToday is ${today}.`
            + roomRules(agent, r.agents.filter(a => a !== agent), r.tenant.name),
          messages: transcriptFor(agent.id, history),
        });
        const reply = cleanReply(result.text, agent.name);

        // Counted in the business's total, but not taken from its wallet: an
        // empty wallet pauses the public agent, and staff talking among
        // themselves must not be what stops customers being answered.
        const { error: logError } = await db.from("ai_decision_log").insert({
          tenant_id: tenantId, conversation_id: null, ai_employee_id: agent.id,
          decision_type: "team_chat", model_used: result.model,
          tokens_in: result.tokensIn, tokens_out: result.tokensOut,
          cached_tokens: result.cachedTokens, actual_execution_cost: result.costUsd,
          latency_ms: Date.now() - t0,
        });
        if (logError) console.error("team chat cost not logged:", logError.message);

        if (!reply) { failed.push(agent.name); continue; }
        const { data: row, error } = await db.from("team_messages").insert({
          tenant_id: tenantId, author_kind: "agent", ai_employee_id: agent.id,
          author_name: agent.name, body: reply,
        }).select("id, author_kind, ai_employee_id, author_name, body, created_at").single();
        if (error) throw new Error(error.message);
        history.push(row as RoomMessage);

        for (const a of mentioned(reply, r.agents)) {
          if (a !== agent && !queue.includes(a)) queue.push(a);
        }
      } catch (e: any) {
        // One agent failing must not silence the others that were asked.
        console.error(`team chat: ${agent.slug} did not answer:`, e?.message ?? e);
        failed.push(agent.name);
      }
    }
    return NextResponse.json({ ok: true, failed });
  } catch (e: any) {
    console.error("team chat write failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
