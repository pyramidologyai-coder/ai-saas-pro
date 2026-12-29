/**
 * A business, a group and an agency reach what is theirs and nothing else.
 *
 *   npx --no-install tsx --test tests/separation.test.ts
 *
 * The middleware and the routes run for real, with real signed cookies. Only the
 * network is replaced: a small stand-in answers as the database, and anything
 * that would leave the building (a model, Stripe, Telegram) is written down and
 * answered with nothing. No keys and no live data are needed.
 *
 * The awkward case is built in on purpose: a business, a group and an agency are
 * all called "damai". They may be, because each kind picks its names without
 * looking at the others, and all three sign in with the same cookie.
 *
 * Every route file must be listed in COVERED. A new one fails the first test
 * until somebody has decided who may call it.
 */
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { NextRequest } from "next/server";
import {
  AUTH_COOKIE, STAFF_COOKIE, TENANT_COOKIE, masterCookie, staffCookie, tenantCookie,
} from "@/lib/auth";

// Never the real one: a test must not be able to buzz a phone.
const load = (Module as any)._load;
(Module as any)._load = function (name: string, ...rest: unknown[]) {
  return name === "web-push"
    ? { setVapidDetails() {}, sendNotification: async () => ({}), generateVAPIDKeys: () => ({}) }
    : load.call(this, name, ...rest);
};

/* ── the stand-in ─────────────────────────────────────────────────────────── */
//   damai   on its own
//   kl      a branch of the group "damai"
//   salon   a client of the agency "damai"
//   other   nobody's, though an agency is called that too
const BUSINESSES = ["damai", "kl", "salon", "other"];
const GROUPS: Record<string, string[]> = { damai: ["kl"] };
const AGENCIES: Record<string, string[]> = { damai: ["salon"], other: [] };

// Who still works where, and as what today. Nobody else signs in.
const PEOPLE: Record<string, string> = {
  "damai t": "owner", "damai u.1": "manager", "damai s.staff": "staff", "damai s.look": "viewer",
  "other t": "owner", "kl t": "owner", "salon t": "owner",
  "damai o.1": "owner", "damai o.look": "viewer",
  "damai a": "principal", "damai g.agent": "agent", "damai g.look": "viewer", "other a": "principal",
};

const rows: Record<string, any[]> = {
  tenants: BUSINESSES.map(s => ({
    id: `t-${s}`, slug: s, name: `SECRET-${s}`, status: "active",
    allowed_domains: ["*"], timezone: "Asia/Kuala_Lumpur",
  })),
  ai_employees: BUSINESSES.flatMap(s => ["owner", "hr"].map(x => ({
    id: `a-${x}-${s}`, tenant_id: `t-${s}`, slug: x, sector_id: x, audience: "internal",
    status: "active", persona_name: `SECRET-${s}`, department: x, compiled_prompt: "x", config: {},
  }))),
  staff: [
    { id: "staff", tenant_id: "t-damai", name: "SECRET-damai", role: "staff", status: "active" },
    { id: "look", tenant_id: "t-damai", name: "SECRET-damai", role: "viewer", status: "active" },
  ],
  channel_connections: BUSINESSES.map((s, i) => ({
    id: `ch-${s}`, tenant_id: `t-${s}`, provider: "whatsapp", external_id: String(i),
    phone_display: `SECRET-${s}`, status: "active", created_at: "2026-01-01",
  })),
};
for (const t of ["conversations", "items", "escalations", "bookings"]) {
  rows[t] = BUSINESSES.map(s => ({ id: `row-${s}`, tenant_id: `t-${s}`, channel: "web", session_id: "abc" }));
}

type Call = { kind: "rpc" | "read" | "write" | "outside"; name: string; args: any };
let calls: Call[] = [];
let down = false;

const answer = (v: unknown, status = 200) => new Response(JSON.stringify(v), {
  status, headers: { "content-type": "application/json", "content-range": "0-0/0" },
});

const AGENCY_DATA = {
  ok: true, agency: { name: "Damai", slug: "damai", access_code: "KEY-AGENCY", wholesale_pct: 60 },
  totals: { clients: 1, ai_cost: 5 }, billing: { margin: 9 },
  staff: [{ name: "Aina", access_code: "KEY-PERSON" }],
  clients: [{ slug: "salon", access_code: "KEY-CLIENT" }],
};

function rpc(name: string, a: any): unknown {
  if (name === "session_role") return PEOPLE[`${a.p_slug} ${a.p_sub}`] ?? null;
  if (name === "session_reach") {
    const role = PEOPLE[`${a.p_slug} ${a.p_sub}`];
    const group = a.p_sub.startsWith("o.");
    if (!role || (!group && !/^(a$|g\.)/.test(a.p_sub))) return null;
    return {
      role, slugs: (group ? GROUPS : AGENCIES)[a.p_slug] ?? [],
      business_role: group ? role : role === "viewer" ? "viewer" : "owner",
    };
  }
  if (name === "agency_data") return AGENCY_DATA;
  if (name === "organisation_data") {
    return { ok: true, name: `SECRET-group-${a.p_org_slug}`, branches: [{ slug: "kl", revenue: 77 }] };
  }
  if (name === "is_domain_allowed") return true;
  if (name === "list_agents") return [{ slug: "owner", sector_id: "owner" }];
  if (name === "billing_state") return { plans: [{ code: "pro", amount: 5, name: "Pro" }] };
  const about = a.p_slug ?? a.p_tenant_slug ?? String(a.p_conversation_id ?? "").replace("row-", "");
  return { ok: true, secret: `SECRET-${about}` };
}

const real = { fetch: globalThis.fetch, error: console.error, warn: console.warn };
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(String(input?.url ?? input));
  const method = (init.method ?? "GET").toUpperCase();
  const body = typeof init.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : init.body;
  if (url.host !== "database.test") {
    calls.push({ kind: "outside", name: url.host + url.pathname, args: body });
    return answer({ ok: true, reply: "hello", candidates: [{ content: { parts: [{ text: "hello" }] } }] });
  }
  if (down) return answer({ message: "down" }, 503);
  const name = url.pathname.split("/").pop()!;
  if (url.pathname.includes("/rpc/")) {
    calls.push({ kind: "rpc", name, args: body });
    return answer(rpc(name, body));
  }
  const filters = [...url.searchParams].filter(([, v]) => v.startsWith("eq."));
  const reading = method === "GET" || method === "HEAD";
  calls.push({ kind: reading ? "read" : "write", name, args: { filters, body } });
  if (!reading) return answer([]);
  const found = (rows[name] ?? []).filter(r =>
    filters.every(([k, v]) => !(k in r) || String(r[k]) === v.slice(3)));
  return answer(String(new Headers(init.headers).get("accept")).includes("pgrst.object")
    ? found[0] ?? null : found);
}) as typeof fetch;

before(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "http://database.test", SUPABASE_SERVICE_ROLE_KEY: "stand-in",
    DASHBOARD_PASSWORD: "stand-in-master", STRIPE_SECRET_KEY: "stand-in", GEMINI_API_KEY: "stand-in",
    LLM_PROVIDER: "gemini", CRON_SECRET: "stand-in-cron",
  });
  console.error = console.warn = () => {};   // refusals are expected, and many
});
after(() => { globalThis.fetch = real.fetch; console.error = real.error; console.warn = real.warn; });
beforeEach(() => { calls = []; down = false; });

/* ── who is asking ────────────────────────────────────────────────────────── */
const signedIn = async (slug: string, role: string, who: string) =>
  `${TENANT_COOKIE}=${await tenantCookie(slug, role, who)}`;
const master = async () => `${AUTH_COOKIE}=${await masterCookie()}`;
const NO_SIG = "0".repeat(64);
const now = () => Math.floor(Date.now() / 1000);

const WHO: Record<string, { cookie: () => Promise<string>; may: string[] }> = {
  "the business damai":       { cookie: () => signedIn("damai", "owner", "t"), may: ["damai"] },
  "its manager, by Google":   { cookie: () => signedIn("damai", "manager", "u.1"), may: ["damai"] },
  "the group damai":          { cookie: () => signedIn("damai", "owner", "o.1"), may: ["kl"] },
  "the agency damai":         { cookie: () => signedIn("damai", "principal", "a"), may: ["salon"] },
  "an agent there":           { cookie: () => signedIn("damai", "agent", "g.agent"), may: ["salon"] },
  "the business other":       { cookie: () => signedIn("other", "owner", "t"), may: ["other"] },
  "the agency other":         { cookie: () => signedIn("other", "principal", "a"), may: [] },
  "nobody":                   { cookie: async () => "", may: [] },
  "a removed person":         { cookie: () => signedIn("damai", "owner", "s.gone"), may: [] },
  "a removed group person":   { cookie: () => signedIn("damai", "owner", "o.gone"), may: [] },
  "an unknown sort of login": { cookie: () => signedIn("damai", "owner", "x.1"), may: [] },
  "a made-up cookie":         { cookie: async () => `${TENANT_COOKIE}=damai:owner:t:${now()}:${NO_SIG}`, may: [] },
  "an old-style cookie":      { cookie: async () => `${TENANT_COOKIE}=damai:owner:anything`, may: [] },
  // The signature covers every part, so none can be swapped for another.
  "a cookie with its name changed": {
    cookie: async () => (await signedIn("other", "owner", "t")).replace("other", "damai"), may: [] },
  "a cookie with its kind changed": {
    cookie: async () => (await signedIn("damai", "owner", "t")).replace(":t:", ":o.1:"), may: [] },
  "a made-up master cookie":  { cookie: async () => `${AUTH_COOKIE}=${now()}:${NO_SIG}`, may: [] },
};

/* ── what they ask for ────────────────────────────────────────────────────── */
type Handler = (req: NextRequest, ctx?: any) => Promise<Response>;
type Sent = [method: string, req: NextRequest];
const at = (p: string) => `http://localhost${p}`;
const get = (p: string, cookie: string): Sent => ["GET", new NextRequest(at(p), { headers: { cookie } })];
const send = (p: string, body: unknown, cookie: string, method = "POST"): Sent => [method, new NextRequest(at(p), {
  method, headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body),
})];
const q = (o: Record<string, unknown>) => new URLSearchParams(
  Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();

const route = (name: string): Promise<Record<string, Handler>> => import(`@/app/api/${name}/route`);
const UUID = "00000000-0000-4000-8000-000000000001";

/** One request about one business. An undefined slug is one that was left out. */
type Ask = { name: string; route: string; go: (slug: any, cookie: string) => Sent };
const write = (name: string, r: string, body: Record<string, unknown>, method = "POST"): Ask =>
  ({ name, route: r, go: (slug, c) => send(`/api/${r}`, { ...body, slug }, c, method) });
const read = (name: string, r: string, extra: Record<string, unknown> = {}): Ask =>
  ({ name, route: r, go: (slug, c) => get(`/api/${r}?${q({ ...extra, slug })}`, c) });

const BY_NAME: Ask[] = [
  read("the desk", "dashboard"),
  read("the inbox", "dashboard", { inbox: 1 }),
  read("every module", "platform"),
  write("change settings", "platform", { action: "settings", payload: { name: "x" } }),
  write("ask for figures", "ask", { message: "hello" }),
  write("the assistant", "assistant", { messages: [{ role: "user", content: "hello" }] }),
  read("agents' looks", "agent-look"),
  write("change a look", "agent-look", { agent: "hr", look: {} }),
  read("channels", "channels"),
  write("connect a channel", "channels", {
    provider: "whatsapp", phone_number_id: "1234567890", send_token: "E".repeat(60), app_secret: "a".repeat(32) }),
  read("the team room", "team-chat"),
  write("write in the team room", "team-chat", { id: UUID, body: "hello" }),
  write("start a payment", "billing", { plan: "pro" }),
  { name: "upload a document", route: "upload", go: (slug, cookie) => {
    const f = new FormData();
    if (slug !== undefined) f.set("slug", String(slug));
    const text = "Our opening hours are nine to six on every weekday. ".repeat(9);
    f.set("file", new File([text], "hours.txt", { type: "text/plain" }));
    return ["POST", new NextRequest(at("/api/upload"), { method: "POST", headers: { cookie }, body: f })];
  } },
];

// Alerts belong to one login at one business, so a group or an agency has none.
const ALERTS: Ask[] = [
  read("alert devices", "push"),
  write("switch alerts on", "push", { subscription: { endpoint: "https://push.test/1", keys: {} } }),
  write("send a test alert", "push", { action: "test" }),
  write("switch alerts off", "push", { endpoint: "https://push.test/1" }, "DELETE"),
];

// These carry a row's id. The row decides whose it is, whatever name comes with it.
const BY_ID: { name: string; go: (id: string, slug: any, cookie: string) => Sent }[] = [
  { name: "one chat", go: (thread, slug, c) => get(`/api/dashboard?${q({ thread, slug })}`, c) },
  { name: "a price", go: (itemId, slug, c) => send("/api/dashboard", { itemId, price: 1, slug }, c) },
  ...[{ action: "resolve_escalation" }, { action: "booking_status", status: "cancelled" },
      { action: "owner_reply", body: "hello" }, { action: "hand_back" }].map(b => ({
    name: b.action,
    go: (id: string, slug: any, c: string) => send("/api/dashboard", { ...b, id, slug }, c),
  })),
];

/* ── the two verdicts ─────────────────────────────────────────────────────── */
const SESSION = ["session_role", "session_reach"];
type Result = { status: number; text: string };

async function run([method, req]: Sent, name: string): Promise<Result> {
  calls = [];
  const res = await (await route(name))[method](req);
  return { status: res.status, text: await res.text() };
}

/** Refused, told nothing, and nothing was changed or fetched on the way. */
function refused(r: Result, about: string) {
  assert.ok([400, 401, 403, 404].includes(r.status), `${about}: answered ${r.status}`);
  assert.doesNotMatch(r.text, /SECRET-|KEY-/, `${about}: gave something away`);
  const did = calls.filter(c =>
    c.kind === "write" || c.kind === "outside" || (c.kind === "rpc" && !SESSION.includes(c.name)));
  assert.deepEqual(did, [], `${about}: did something first`);
}

/** Answered, and every call it made was about that business. */
function served(r: Result, about: string, slug: string) {
  assert.equal(r.status, 200, `${about}: ${r.status} ${r.text}`);
  const work = calls.filter(c => !SESSION.includes(c.name));
  assert.ok(work.length, `${about}: did nothing`);
  for (const b of BUSINESSES.filter(b => b !== slug)) {
    assert.ok(!r.text.includes(`SECRET-${b}`), `${about}: answered with ${b}'s data`);
    const strayed = work.filter(c => c.args?.p_slug === b || c.args?.p_tenant_slug === b ||
      JSON.stringify(c.args?.filters ?? "").includes(`-${b}"`) || c.args?.body?.tenant_id === `t-${b}`);
    assert.deepEqual(strayed, [], `${about}: touched ${b}`);
  }
}

/* ── the API ──────────────────────────────────────────────────────────────── */
const COVERED: Record<string, string[]> = {
  "one business, by name or by a row's id": [
    "agent-look", "ask", "assistant", "billing", "channels", "dashboard", "platform", "push", "team-chat", "upload"],
  "one group or one agency": ["agency", "group"],
  "the master password only": [
    "master", "master/mail", "master/mail/callback", "master/mail/start", "project/manage"],
  "a key of its own": [
    "billing/webhook", "channels/telegram", "channels/whatsapp", "cron", "project", "project/file/[slug]", "staff/login"],
  "public, with staff-only agents behind a session": ["chat"],
  // Not tested here. What is sent is itself the proof (a password, a booking's
  // link, a code by email), or there is nothing private in the answer.
  "no business session involved": [
    "auth/choose", "auth/google", "chat/replies", "embed", "health", "host", "login", "manage", "portal",
    "recover-key", "review", "signup", "unsubscribe", "widget-config"],
};

test("every API route has been thought about", () => {
  const root = path.join(process.cwd(), "app", "api");
  const found = (fs.readdirSync(root, { recursive: true }) as string[])
    .map(f => f.split(path.sep).join("/")).filter(f => f.endsWith("/route.ts"))
    .map(f => f.slice(0, -"/route.ts".length)).sort();
  assert.deepEqual(found, Object.values(COVERED).flat().sort());
});

test("by name: each session opens its own businesses and is refused every other", async () => {
  for (const [who, { cookie, may }] of Object.entries(WHO)) {
    const c = await cookie();
    for (const a of BY_NAME) for (const slug of BUSINESSES) {
      const about = `${who}, ${a.name}, ${slug}`;
      const r = await run(a.go(slug, c), a.route);
      if (may.includes(slug)) served(r, about, slug); else refused(r, about);
    }
  }
});

test("by name: left out, misspelt or dressed up, it opens nothing", async () => {
  const odd = [undefined, "", "damaii", "Damai", "damai ", " damai", "group:damai", "agency:damai", "business:damai",
               "*", "%", "null", ["damai", "other"], { slug: "damai" }, true, 0];
  for (const who of ["the business damai", "the group damai", "the agency damai", "nobody"]) {
    const c = await WHO[who].cookie();
    for (const a of [...BY_NAME, ...ALERTS]) for (const slug of odd) {
      const r = await run(a.go(slug, c), a.route);
      if (a.name === "alert devices" && !slug && slug !== 0) {
        // With no business named, it answers with the public half of a key.
        assert.doesNotMatch(r.text, /SECRET-/); assert.deepEqual(calls, []); continue;
      }
      refused(r, `${who}, ${a.name}, ${JSON.stringify(slug)}`);
    }
  }
});

test("by id: the row says whose it is, whatever name is sent with it", async () => {
  for (const [who, { cookie, may }] of Object.entries(WHO)) {
    const c = await cookie();
    for (const a of BY_ID) for (const slug of BUSINESSES) for (const named of new Set([undefined, slug, may[0]])) {
      const about = `${who}, ${a.name}, a row of ${slug}, naming ${named}`;
      const r = await run(a.go(`row-${slug}`, named, c), "dashboard");
      if (may.includes(slug)) served(r, about, slug); else refused(r, about);
    }
    refused(await run(BY_ID[0].go("row-nowhere", undefined, c), "dashboard"), `${who}, a chat that is not there`);
  }
});

test("alerts: one login at one business", async () => {
  for (const [who, { cookie, may }] of Object.entries(WHO)) {
    const c = await cookie();
    for (const a of ALERTS) for (const slug of BUSINESSES) {
      const r = await run(a.go(slug, c), a.route);
      const about = `${who}, ${a.name}, ${slug}`;
      if (may.includes(slug) && /^the business|Google/.test(who)) served(r, about, slug); else refused(r, about);
    }
  }
});

test("the master password opens every business, and only it lists them", async () => {
  const c = await master();
  for (const a of BY_NAME) for (const slug of BUSINESSES) {
    served(await run(a.go(slug, c), a.route), `master, ${a.name}, ${slug}`, slug);
  }
  assert.equal((await run(get("/api/dashboard?businesses=1", c), "dashboard")).status, 200);
  for (const [who, { cookie }] of Object.entries(WHO)) {
    refused(await run(get("/api/dashboard?businesses=1", await cookie()), "dashboard"), who);
  }
});

test("a group is read by that group, not by a business or an agency of the same name", async () => {
  for (const [who, { cookie }] of Object.entries(WHO)) {
    const c = await cookie();
    for (const org of ["damai", "other", "Damai", "damai ", "", undefined]) {
      const r = await run(get(`/api/group?${q({ org })}`, c), "group");
      if (who === "the group damai" && org === "damai") {
        assert.equal(r.status, 200); assert.match(r.text, /SECRET-group-damai.*revenue/);
      } else refused(r, `${who}, group ${org}`);
    }
    // Its own name in another place does not stand in for the group's.
    if (who !== "the group damai") refused(await run(get("/api/group?slug=damai&org=damai", c), "group"), who);
  }
});

test("a group viewer is not told what a branch collected, and changes nothing in it", async () => {
  // The cookie says owner; the database says viewer, and the database is right.
  const c = await signedIn("damai", "owner", "o.look");
  const r = await run(get("/api/group?org=damai", c), "group");
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /revenue/);
  await run(send("/api/platform", { slug: "kl", action: "settings", payload: {} }, c), "platform");
  assert.equal(calls.find(x => x.name === "guarded_action")?.args.p_role, "viewer");
});

test("an agency is read and changed by that agency only", async () => {
  const OWN: Record<string, string> = {
    "the agency damai": "damai", "an agent there": "damai", "the agency other": "other" };
  for (const [who, { cookie }] of Object.entries(WHO)) {
    const c = await cookie(), own = OWN[who];
    for (const agency of ["damai", "other", "Damai", "damai ", undefined]) {
      const asks = [get(`/api/agency?${q({ agency })}`, c), ...["add_client", "branding", "add_staff"].map(action =>
        send("/api/agency", { agency, action, payload: { name: "x" } }, c))];
      for (const a of asks) {
        const r = await run(a, "agency");
        const about = `${who}, agency ${agency}, ${a[0]}`;
        // Left out, it means the session's own.
        if (!own || (agency !== undefined && agency !== own)) { refused(r, about); continue; }
        assert.equal(r.status, 200, about);
        const work = calls.filter(x => !SESSION.includes(x.name));
        assert.equal(work.length, 1, about);
        assert.equal(work[0].args.p_agency_slug ?? work[0].args.p_slug, own, about);
      }
    }
    for (const agency of [["damai"], { a: 1 }, true]) {
      refused(await run(send("/api/agency", { agency, action: "branding" }, c), "agency"), `${who}, an odd name`);
    }
  }
});

test("an agency's keys and money go by role", async () => {
  const see = async (role: string, who: string) =>
    (await run(get("/api/agency", await signedIn("damai", role, who)), "agency")).text;
  const principal = await see("principal", "a");
  for (const s of ["KEY-AGENCY", "KEY-PERSON", "KEY-CLIENT", "margin", "ai_cost"]) assert.ok(principal.includes(s), s);
  const agent = await see("agent", "g.agent");
  assert.match(agent, /KEY-CLIENT/);
  assert.doesNotMatch(agent, /KEY-AGENCY|KEY-PERSON|margin|ai_cost|wholesale/);
  // Signed in as a principal, made a viewer since.
  assert.doesNotMatch(await see("principal", "g.look"), /KEY-|margin|ai_cost|wholesale/);
});

test("the role is the database's at every request, not the cookie's", async () => {
  const c = await signedIn("damai", "owner", "s.look");
  const notForViewers = ["ask for figures", "the assistant", "start a payment", "change a look",
                         "connect a channel", "write in the team room"];
  for (const a of BY_NAME.filter(a => notForViewers.includes(a.name))) {
    refused(await run(a.go("damai", c), a.route), `a viewer, ${a.name}`);
  }
  // What a role may change is decided by guarded_action, so it must be told the truth.
  await run(send("/api/platform", { slug: "damai", action: "settings", payload: { actor: "owner" } }, c), "platform");
  const { args } = calls.find(x => x.name === "guarded_action")!;
  assert.equal(args.p_role, "viewer");
  assert.equal(args.p_payload.actor, "viewer");
});

test("master-only routes refuse every other session", async () => {
  for (const [who, { cookie }] of Object.entries(WHO)) {
    const c = await cookie();
    const asks: [string, Sent][] = [
      ["master", get("/api/master", c)],
      ["master", get("/api/master?view=shareholder&slug=damai", c)],
      ["master/mail", get("/api/master/mail", c)],
      ["master/mail", send("/api/master/mail", { action: "disconnect" }, c)],
      ["master/mail/start", get("/api/master/mail/start", c)],
      ["master/mail/callback", get("/api/master/mail/callback?code=1&state=1", c)],
      ["project/manage", get("/api/project/manage", c)],
      ["project/manage", send("/api/project/manage", { action: "add", name: "x", level: "team" }, c)],
    ];
    for (const [name, a] of asks) refused(await run(a, name), `${who}, ${a[0]} ${name}`);
  }
});

test("routes with a key of their own do not take a business session instead", async () => {
  const paid = { type: "checkout.session.completed", data: { object: { metadata: { slug: "damai" } } } };
  for (const [who, { cookie }] of Object.entries(WHO)) {
    const c = await cookie();
    const asks: [string, Sent][] = [
      ["cron", get("/api/cron", c)],
      ["cron", get("/api/cron?key=wrong", c)],
      ["project", get("/api/project", c)],
      ["billing/webhook", send("/api/billing/webhook", paid, c)],
      ["channels/telegram", send("/api/channels/telegram?bot=1", { message: { text: "x", chat: { id: 1 } } }, c)],
      ["channels/whatsapp", send("/api/channels/whatsapp", { entry: [] }, c)],
    ];
    for (const [name, a] of asks) {
      const r = await run(a, name);
      assert.ok([400, 401, 403, 404, 503].includes(r.status), `${who}, ${name}: ${r.status}`);
      assert.deepEqual(calls.filter(x => x.kind === "write" || x.kind === "outside"), [], `${who}, ${name}`);
    }
    const file = await (await route("project/file/[slug]")).GET(get("/api/project/file/x", c)[1], { params: { slug: "x" } });
    assert.equal(file.status, 401, who);
    const me = await run(get("/api/staff/login", c), "staff/login");
    assert.doesNotMatch(me.text, /SECRET-/, `${who}: a dashboard session is not an employee's`);
  }
});

test("staff-only agents answer people of that business and nobody else", async () => {
  const say = (slug: string, cookie: string) => run(
    send("/api/chat", { slug, agent: "hr", session: "session-1234", message: "hello" }, cookie), "chat");
  for (const who of Object.keys(WHO).filter(w => !WHO[w].may.includes("damai"))) {
    const r = await say("damai", await WHO[who].cookie());
    assert.equal(r.status, 403, `${who}: ${r.status} ${r.text}`);
    assert.match(r.text, /staff_only/, who);
  }
  const employee = `${STAFF_COOKIE}=${await staffCookie("damai", "staff", "staff")}`;
  assert.match((await say("other", employee)).text, /staff_only/);
  // Past the gate the stand-in knows too little to hold a conversation, so these
  // two only say that the gate itself opened.
  assert.doesNotMatch((await say("damai", employee)).text, /staff_only/);
  assert.doesNotMatch((await say("damai", await WHO["the business damai"].cookie())).text, /staff_only/);
});

test("an employee's own session opens the team room of their business only", async () => {
  const c = `${STAFF_COOKIE}=${await staffCookie("damai", "staff", "owner")}`;
  const room = (slug: string) => run(get(`/api/team-chat?${q({ slug, as: "staff" })}`, c), "team-chat");
  served(await room("damai"), "an employee, their own room", "damai");
  for (const s of ["kl", "salon", "other"]) refused(await room(s), `an employee, the room of ${s}`);
  // And it does not count as a dashboard session.
  for (const a of BY_NAME) refused(await run(a.go("damai", c), a.route), `an employee, ${a.name}`);
});

test("when the database cannot answer, nobody is let in", async () => {
  for (const who of ["the business damai", "the group damai", "the agency damai"]) {
    const c = await WHO[who].cookie();
    down = true;
    for (const a of BY_NAME) {
      const [m, req] = a.go(WHO[who].may[0], c);
      // Some routes throw here, and Next answers that with a 500. Either is a no.
      const res = await (await route(a.route))[m](req).catch(() => new Response("", { status: 500 }));
      assert.ok(res.status >= 400, `${who}, ${a.name}: ${res.status}`);
      assert.doesNotMatch(await res.text(), /SECRET-/);
    }
    down = false;
  }
});

/* ── the pages, and the gate in front of the API ──────────────────────────── */
async function open(p: string, cookie: string): Promise<string> {
  const { middleware } = await import("@/middleware");
  const res = await middleware(new NextRequest(at(p), { headers: { cookie, host: "localhost" } }));
  if (res.headers.get("x-middleware-next")) return "open";
  const to = res.headers.get("location");
  return to ? new URL(to).pathname : String(res.status);
}

test("pages: each session is shown its own and sent home from the rest", async () => {
  const see = async (who: string, want: Record<string, string>) => {
    const c = await WHO[who].cookie();
    for (const [p, w] of Object.entries(want)) assert.equal(await open(p, c), w, `${who}, ${p}`);
  };
  await see("the business damai", {
    "/dashboard/damai": "open", "/dashboard/damai/inbox": "open", "/dashboard": "/dashboard/damai",
    "/dashboard/kl": "/dashboard/damai", "/dashboard/other/inbox": "/dashboard/damai",
    "/group/damai": "/dashboard/damai", "/agency/damai": "/dashboard/damai", "/master": "/login",
  });
  await see("the group damai", {
    "/group/damai": "open", "/dashboard/kl": "open", "/dashboard/kl/inbox": "open",
    "/dashboard/damai": "/group/damai", "/dashboard/salon": "/group/damai", "/dashboard": "/group/damai",
    "/group/other": "/group/damai", "/agency/damai": "/group/damai", "/master": "/login",
  });
  await see("the agency damai", {
    "/agency/damai": "open", "/dashboard/salon": "open",
    "/dashboard/damai": "/agency/damai", "/dashboard/kl": "/agency/damai", "/dashboard": "/agency/damai",
    "/agency/other": "/agency/damai", "/group/damai": "/agency/damai", "/master": "/login",
  });
  for (const who of ["nobody", "a made-up cookie", "an old-style cookie", "a cookie with its name changed",
                     "a cookie with its kind changed", "an unknown sort of login", "a made-up master cookie"]) {
    await see(who, { "/dashboard/damai": "/login", "/dashboard": "/login", "/group/damai": "/login",
                     "/agency/damai": "/login", "/master": "/login" });
  }
});

test("pages: nobody is sent round in circles", async () => {
  for (const [who, { cookie }] of Object.entries(WHO)) {
    const c = await cookie();
    for (const p of ["/dashboard", "/dashboard/damai", "/dashboard/kl", "/group", "/group/damai", "/agency", "/agency/damai"]) {
      const next = await open(p, c);
      if (next === "open" || next === "/login") continue;
      assert.equal(await open(next, c), "open", `${who}, ${p} then ${next}`);
    }
  }
});

test("the gate in front of the API answers as an API, not with a page", async () => {
  for (const p of ["/api/dashboard", "/api/platform", "/api/group", "/api/agency", "/api/assistant", "/api/ask"]) {
    assert.equal(await open(p, ""), "401", p);
    assert.equal(await open(`${p}?slug=other`, await WHO["the business damai"].cookie()), "403", p);
    // A name in the body cannot be seen from here, so these go on to the route.
    for (const who of ["the business damai", "the group damai", "the agency damai"]) {
      assert.equal(await open(p, await WHO[who].cookie()), "open", `${who}, ${p}`);
    }
  }
  assert.equal(await open("/api/master", await WHO["the agency damai"].cookie()), "403");
});
