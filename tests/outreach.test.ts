/**
 * Messages, unsubscribing and sign-in codes, at the route level.
 *
 *   npx --no-install tsx --test tests/outreach.test.ts
 *
 * The routes run for real against a stand-in: global fetch is replaced, so
 * nothing here touches the network, sends an email or needs a key. Who gets what
 * and when is decided in the database, and is tested there.
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

import { GET as cron } from "@/app/api/cron/route";
import { GET as unsubInfo, POST as unsub } from "@/app/api/unsubscribe/route";
import { GET as portal, POST as portalPost } from "@/app/api/portal/route";
import { bookingEmail, emailWorks, welcomeEmail } from "@/lib/email";
import { WORDS, localWhen } from "@/lib/customer-words";

type Call = { path: string; url: string; method: string; headers: Headers; body: any };
let calls: Call[] = [];
let answers: Record<string, unknown> = {};

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const to = (name: string) => calls.filter(c => c.path.endsWith(`/${name}`));

globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = String(input?.url ?? input);
  const c: Call = {
    url, path: new URL(url).pathname, method: init.method ?? "GET", headers: new Headers(init.headers),
    body: typeof init.body === "string" && init.body ? JSON.parse(init.body) : null,
  };
  calls.push(c);
  const name = c.path.split("/").pop()!;
  const a = answers[`${c.method} ${name}`] ?? answers[name];
  if (a instanceof Response) return a.clone();
  if (a === undefined) {
    if (["log_email", "finish_outbox", "platform_mail"].includes(name)) return json(null);
    throw new Error(`unexpected call: ${c.method} ${c.path}`);
  }
  return json(a);
}) as typeof fetch;
console.error = () => {}; console.warn = () => {};

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://database.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  process.env.CRON_SECRET = "test-cron";
  process.env.RESEND_API_KEY = "test";
  calls = []; answers = {};
});

const get = (path: string, headers: Record<string, string> = {}) => new NextRequest(`http://localhost${path}`, { headers });
const post = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
const run = () => cron(get("/api/cron", { authorization: "Bearer test-cron" }));

const item = (o: object) => ({
  id: "row-1", to: "mei@example.test", subject: "Hello", body: "Line <one>\nLine two", source: "win_back",
  tenant_id: "t1", slug: "damai", manage_token: null, marketing: true, unsubscribe_token: "stop-1", ...o,
});
const worker = (...items: object[]) => {
  answers = { outbox_is_marketing: true, queue_automations: { queued: 0, problems: [] },
    claim_outbox: { items, expired: 0 }, emails: { id: "x" } };
};

/* ── the worker ────────────────────────────────────────────────────────── */

test("worker: refuses without the secret, and touches nothing", async () => {
  assert.equal((await cron(get("/api/cron"))).status, 401);
  assert.equal((await cron(get("/api/cron?key=wrong"))).status, 401);
  delete process.env.CRON_SECRET;
  assert.equal((await run()).status, 503);
  assert.equal(calls.length, 0);
});

test("worker: before 0068 has run it sends nothing and claims nothing", async () => {
  answers = { outbox_is_marketing: json({ message: "function does not exist" }, 404) };
  const r = await run();
  assert.equal(r.status, 503);
  assert.equal((await r.json()).reason, "run_0068_first");
  assert.equal(calls.length, 1);
});

test("worker: marketing carries a stop link and the row's own key", async () => {
  worker(item({}));
  assert.deepEqual(await (await run()).json(), { ok: true, queued: 0, sent: 1, failed: 0, expired: 0, problems: [] });
  const [mail] = to("emails");
  assert.equal(mail.headers.get("idempotency-key"), "row-1");
  assert.match(mail.body.html, /http:\/\/localhost\/u\/stop-1/);
  assert.match(mail.body.html, /Line &lt;one&gt;<br>/);
  assert.equal(mail.body.headers["List-Unsubscribe"], "<http://localhost/api/unsubscribe?token=stop-1>");
  assert.equal(to("finish_outbox")[0].body.p_ok, true);
});

test("worker: marketing with no stop link is not sent", async () => {
  worker(item({ unsubscribe_token: null }));
  assert.equal((await (await run()).json()).failed, 1);
  assert.equal(to("emails").length, 0);
  assert.equal(to("finish_outbox")[0].body.p_error, "no unsubscribe link");
});

test("worker: a reminder links to the booking, and has no stop link", async () => {
  worker(item({ source: "booking_reminder", marketing: false, manage_token: "bk-1" }));
  await run();
  const [mail] = to("emails");
  assert.match(mail.body.html, /\/b\/bk-1/);
  assert.ok(!mail.body.html.includes("/u/") && !mail.body.headers);
});

test("worker: a refused email is recorded as failed", async () => {
  worker(item({}));
  answers.emails = json({ message: "domain not verified" }, 403);
  assert.equal((await (await run()).json()).failed, 1);
  assert.equal(to("finish_outbox")[0].body.p_ok, false);
});

/* ── unsubscribing ─────────────────────────────────────────────────────── */

test("unsubscribe: opening the link only looks; pressing the button acts", async () => {
  answers = { unsubscribe_info: { ok: true }, unsubscribe_by_token: { ok: true } };
  await unsubInfo(get("/api/unsubscribe?token=a"));
  assert.deepEqual(calls.map(c => c.path.split("/").pop()), ["unsubscribe_info"]);
  await unsub(post("/api/unsubscribe", { token: "a" }));
  // A mail app's own button sends a form, with the token in the address.
  await unsub(new NextRequest("http://localhost/api/unsubscribe?token=b", { method: "POST", body: "List-Unsubscribe=One-Click" }));
  assert.deepEqual(to("unsubscribe_by_token").map(c => c.body.p_token), ["a", "b"]);
  assert.equal((await unsub(post("/api/unsubscribe", {}))).status, 400);
});

/* ── sign-in codes ─────────────────────────────────────────────────────── */

const ask = (contact: string) => portalPost(post("/api/portal", { slug: "damai", action: "request", contact }));

test("email works only once something has got through since the last refusal", async () => {
  answers = { email_log: [{ status: "failed" }] }; assert.equal(await emailWorks(), false);
  answers = { email_log: [{ status: "sent" }] };   assert.equal(await emailWorks(), true);
  answers = { email_log: [] };                     assert.equal(await emailWorks(), true);
  delete process.env.RESEND_API_KEY;               assert.equal(await emailWorks(), false);
});

test("email works through a connected mailbox, whatever Resend said before it", async () => {
  delete process.env.RESEND_API_KEY;
  const mailbox = { client_id: "c", client_secret: "s", refresh_token: "r", sender_email: "hello@example.test", connected_at: "2026-12-29T10:00:00Z" };
  answers = { platform_mail: mailbox, email_log: [] };
  assert.equal(await emailWorks(), true);
  const asked = decodeURIComponent(to("email_log")[0].url.replace(/\+/g, " "));
  assert.match(asked, /created_at=gte.2026-12-29T10:00:00Z/);
  assert.match(asked, /gmail_auth: invalid/);
  answers.email_log = [{ status: "failed" }];
  assert.equal(await emailWorks(), false);
});

test("codes: when email is down the page is told, and nobody is looked up", async () => {
  answers = { email_log: [{ status: "failed" }] };
  assert.deepEqual(await (await ask("mei@example.test")).json(), { ok: false, reason: "cannot_send" });
  assert.equal(to("portal_request").length, 0);
  assert.equal((await (await portal(get("/api/portal?slug=damai"))).json()).codes, false);
});

test("codes: a phone number is told email only, before anything is asked", async () => {
  assert.deepEqual(await (await ask("012-345 6789")).json(), { ok: false, reason: "email_only" });
  assert.equal(calls.length, 0);
});

test("codes: known and unknown addresses get the same answer in the same time", async () => {
  answers = { email_log: [], portal_request: { ok: true }, tenants: { id: "t1" }, emails: { id: "x" },
    "PATCH outbox": [{ id: "o1", to_address: "mei@example.test", subject: "Your code", body: "123456" }] };
  const time = async () => { const at = Date.now(); const r = await (await ask(" Mei@Example.test ")).json(); return [r, Date.now() - at] as const; };
  const [known, took] = await time();
  assert.equal(to("emails").length, 1);
  assert.equal(to("portal_request")[0].body.p_contact, "mei@example.test");
  answers["PATCH outbox"] = [];
  const [unknown, tookToo] = await time();
  assert.deepEqual(known, unknown);
  assert.equal(to("emails").length, 1);
  assert.ok(took >= 1950 && tookToo >= 1950 && Math.abs(took - tookToo) < 500, `${took} and ${tookToo}`);
});

test("codes: one that would not send is final, never retried after it has expired", async () => {
  answers = { email_log: [], portal_request: { ok: true }, tenants: { id: "t1" }, emails: json({}, 500),
    "PATCH outbox": [{ id: "o1", to_address: "mei@example.test", subject: "Your code", body: "123456" }] };
  assert.deepEqual(await (await ask("mei@example.test")).json(), { ok: true });
  assert.equal(to("outbox").at(-1)!.body.status, "failed");
});

test("codes: a database fault is ours, not signed out", async () => {
  answers = { email_log: json({ message: "down" }, 500) };
  const r = await portal(get("/api/portal?slug=damai"));
  assert.equal(r.status, 500);
  assert.equal((await r.json()).reason, "unavailable");
});

/* ── words ─────────────────────────────────────────────────────────────── */

test("emails show names as typed, and only a real colour is used", () => {
  const b = bookingEmail({ business: "Tan & Co", service: "Cut <short>", when: "Mon", name: "Mei", color: "red;x", phone: null });
  assert.equal(b.subject, "Your appointment at Tan & Co");
  assert.match(b.html, /Cut &lt;short&gt;/);
  assert.ok(!b.html.includes("red;x"));
  assert.match(welcomeEmail({ business: "B", agent: "A & B", slug: "b", code: "C", color: "#112233", origin: "http://x" }).html, /A &amp; B/);
});

test("every language fills the same gaps as English, and none is left empty", () => {
  const gaps = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [lang, w] of Object.entries(WORDS)) for (const [k, v] of Object.entries(WORDS.en)) {
    const mine = (w as any)[k] as string;
    assert.ok(mine, `${lang}.${k}`);
    assert.equal(gaps(mine), gaps(v), `${lang}.${k}`);
  }
});

test("dates keep the business's clock in every language", () => {
  const s = "Tuesday 29 Dec 2026, 15:00";
  assert.equal(localWhen(s, "en"), s);
  for (const l of ["ms", "ar", "zh"] as const) { assert.match(localWhen(s, l), /29/); assert.match(localWhen(s, l), /15:00/); assert.match(localWhen(s, l), /2026/); }
  assert.match(localWhen("29 Dec 2026", "zh"), /2026年12月29日/);
  assert.equal(localWhen("soon", "ar"), "soon");
});
