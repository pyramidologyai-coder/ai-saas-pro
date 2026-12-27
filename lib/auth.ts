/**
 * Two ways in.
 *
 *   AUTH_COOKIE   — the master password. Sees every business. That's you.
 *   TENANT_COOKIE — a business's own access code. Sees only their dashboard.
 *
 * Cookies hold a hash, never the secret, and are httpOnly so page scripts
 * can't read them. Real per-user accounts with Supabase Auth come when
 * businesses need more than one login each.
 */

export const AUTH_COOKIE = "automology_auth";
export const TENANT_COOKIE = "automology_tenant";
// An individual staff member's session, set when they sign in with their own
// access code (see /api/staff/login). Distinct from the tenant cookie, which is
// the business as a whole: this one carries which person it is, so an internal
// HR agent can answer "my leave" for exactly them and no one else.
export const STAFF_COOKIE = "automology_staff";

/** Comparison that doesn't leak the answer through timing. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Which slug a tenant cookie is for, if it's well formed. */
export function slugFromTenantCookie(v: string | undefined): string | null {
  if (!v) return null;
  const i = v.indexOf(":");
  return i > 0 ? v.slice(0, i) : null;
}

/**
 * The role in a tenant cookie. Older cookies were `slug:proof` with no role —
 * those read as owner, which is what they meant at the time.
 */
export function roleFromTenantCookie(v: string | undefined): string | null {
  if (!v) return null;
  const parts = v.split(":");
  return parts.length >= 3 ? parts[1] : "owner";
}

/**
 * Which business this session may touch, and as what.
 *
 * Called by every route that accepts a slug in a request body. Middleware
 * cannot read a body, so this is the only place the two can be compared — and
 * without it a tenant session could name any slug it liked.
 */
export function sessionScope(req: { cookies: { get(name: string): { value: string } | undefined } }) {
  const master = Boolean(req.cookies.get(AUTH_COOKIE)?.value);
  const cookie = req.cookies.get(TENANT_COOKIE)?.value;
  return {
    master,
    slug: slugFromTenantCookie(cookie),
    role: master ? "owner" : (roleFromTenantCookie(cookie) ?? "viewer"),
  };
}

/** True if this session may act on that slug. Master may act on any. */
export function mayTouch(
  scope: { master: boolean; slug: string | null }, wanted: string | null | undefined,
): boolean {
  if (scope.master) return true;
  if (!scope.slug) return false;
  if (!wanted) return false;
  return scope.slug === wanted;
}

/* ── verified sessions ──────────────────────────────────────────────────────
 * Every cookie ends in an HMAC of the rest of it, keyed by the master password —
 * a secret only the server holds. It is checked on every request.
 *
 * Before this it was not. The third segment was a hash of the access code that
 * nothing ever read back, so a browser could set `damai-clinic:owner:anything`
 * and be treated as the owner of any business, without ever knowing its code.
 * slugFromTenantCookie / roleFromTenantCookie / sessionScope above still parse
 * the cookie without checking it — they are kept only so older imports compile,
 * and must not be used to decide what a request may do. Use verifiedScope.
 *
 * Keying on DASHBOARD_PASSWORD means rotating it signs every tenant out, which
 * is a fair price for not carrying a second secret that could sit unset and
 * quietly leave every session forgeable.
 */
async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("");
}

/* ── how long, and who ───────────────────────────────────────────────────────
 * Every cookie carries the second it was issued, inside the signature. The
 * browser's own maxAge is only a request to the browser; this is the limit that
 * holds for a copy of the cookie kept somewhere else.
 *
 * A tenant cookie is `slug:role:who:issued:sig` and a staff cookie is
 * `slug:staffId:role:issued:sig`. `who` is one of the forms listed in
 * 0063_session_role.sql. The role in the cookie is what it was at sign-in;
 * verifiedScope and verifiedStaff replace it with today's.
 */
export const SESSION_SECONDS = 60 * 60 * 24 * 14;

const nowSeconds = () => Math.floor(Date.now() / 1000);

function fresh(issued: string): boolean {
  if (!/^\d{10}$/.test(issued)) return false;
  const age = nowSeconds() - Number(issued);
  // A minute of slack for clocks that disagree between instances.
  return age >= -60 && age < SESSION_SECONDS;
}

/** Master password sessions: `issued:sig`. */
export async function masterCookie(): Promise<string> {
  const issued = String(nowSeconds());
  return `${issued}:${await hmacHex(process.env.DASHBOARD_PASSWORD ?? "", `master:v2:${issued}`)}`;
}

export async function verifiedMaster(cookie: string | undefined): Promise<boolean> {
  const secret = process.env.DASHBOARD_PASSWORD;
  if (!cookie || !secret) return false;
  const [issued, sig, ...rest] = cookie.split(":");
  if (rest.length || !sig || !fresh(issued)) return false;
  return safeEqual(sig, await hmacHex(secret, `master:v2:${issued}`));
}

/** The cookie for a business, agency or group session. `who` is who signed in. */
export async function tenantCookie(slug: string, role: string, who: string): Promise<string> {
  const body = `${slug}:${role}:${who}:${nowSeconds()}`;
  return `${body}:${await hmacHex(process.env.DASHBOARD_PASSWORD ?? "", `sess:v2:${body}`)}`;
}

/** The cookie for one named employee. */
export async function staffCookie(slug: string, staffId: string, role: string): Promise<string> {
  const body = `${slug}:${staffId}:${role}:${nowSeconds()}`;
  return `${body}:${await hmacHex(process.env.DASHBOARD_PASSWORD ?? "", `staff:v2:${body}`)}`;
}

/** The four signed parts of a five-part cookie, or null if forged or expired. */
async function signedParts(cookie: string | undefined, purpose: string): Promise<string[] | null> {
  const secret = process.env.DASHBOARD_PASSWORD;
  if (!cookie || !secret) return null;
  const parts = cookie.split(":");
  if (parts.length !== 5 || parts.some(p => !p)) return null;
  const [sig] = parts.splice(4, 1);
  if (!fresh(parts[3])) return null;
  return safeEqual(sig, await hmacHex(secret, `${purpose}:${parts.join(":")}`)) ? parts : null;
}

/**
 * The slug and role a tenant cookie was issued with, or null if forged or
 * expired. The signature only: it cannot know that somebody was removed since.
 * That is enough for middleware, which decides whether to show a page; the data
 * on the page comes from routes, and those use verifiedScope.
 */
export async function verifiedTenant(
  cookie: string | undefined,
): Promise<{ slug: string; role: string; who: string } | null> {
  const p = await signedParts(cookie, "sess:v2");
  return p ? { slug: p[0], role: p[1], who: p[2] } : null;
}

/**
 * The role this login has today, or null if it no longer stands. Plain fetch
 * rather than supabaseAdmin because middleware imports this file, and the
 * client library does not belong in the Edge bundle.
 *
 * Throws when the database cannot answer. Returning null would sign people out
 * on a blip, and returning the cookie's role would let a removed person in.
 */
async function roleToday(slug: string, who: string): Promise<string | null> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/session_role`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ p_slug: slug, p_sub: who }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`session check failed (${res.status}), has 0063 been run?`);
  const role = await res.json();
  return typeof role === "string" && role ? role : null;
}

/** The trusted staff identity in a staff cookie, or null if absent, forged or removed. */
export async function verifiedStaff(
  req: { cookies: { get(name: string): { value: string } | undefined } },
): Promise<{ slug: string; staffId: string; role: string } | null> {
  const p = await signedParts(req.cookies.get(STAFF_COOKIE)?.value, "staff:v2");
  if (!p) return null;
  const role = await roleToday(p[0], `s.${p[1]}`);
  return role ? { slug: p[0], staffId: p[1], role } : null;
}

/**
 * Who this request is, verified. Master is the checked master cookie; a tenant
 * is a cookie whose signature holds and whose person is still there. Anyone else
 * is nobody — slug and role come back null and every guard fails closed. This is
 * the only trustworthy reading of a session; it replaces sessionScope, which
 * trusted the cookie unchecked.
 */
export async function verifiedScope(
  req: { cookies: { get(name: string): { value: string } | undefined } },
): Promise<{ master: boolean; slug: string | null; role: string | null }> {
  if (await verifiedMaster(req.cookies.get(AUTH_COOKIE)?.value)) {
    return { master: true, slug: null, role: "owner" };
  }
  const t = await verifiedTenant(req.cookies.get(TENANT_COOKIE)?.value);
  const role = t ? await roleToday(t.slug, t.who) : null;
  return t && role ? { master: false, slug: t.slug, role } : { master: false, slug: null, role: null };
}
