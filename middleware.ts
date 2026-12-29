/**
 * Two jobs:
 *   1. Serve a business's page on their own domain
 *   2. Guard the dashboard
 *
 * Domain routing runs first. A request arriving on chat.someclinic.my is
 * rewritten to that tenant's page, so the customer never sees a slug or our
 * hostname. Our own hosts fall through to normal routing.
 */
import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE, TENANT_COOKIE, homePath, mayTouch, verifiedMaster, verifiedScope, verifiedTenant,
} from "@/lib/auth";

/** Hosts that are ours, not a customer's. */
function isOwnHost(host: string): boolean {
  const h = host.toLowerCase().split(":")[0];
  return h === "localhost" || h.endsWith(".vercel.app") ||
         h === "automology.ai" || h.endsWith(".automology.ai");
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const host = req.headers.get("host") ?? "";

  // ── 1 · custom domains ───────────────────────────────────────────────────
  if (!isOwnHost(host) && !path.startsWith("/api/") && !path.startsWith("/_next")) {
    try {
      const res = await fetch(
        `${req.nextUrl.origin}/api/host?h=${encodeURIComponent(host)}`,
        { headers: { "x-internal": "1" } },
      );
      const j = await res.json();
      if (j?.ok && j.slug) {
        // their domain serves their page at the root
        const url = req.nextUrl.clone();
        url.pathname = path === "/" ? `/demo/${j.slug}` : path;
        return NextResponse.rewrite(url);
      }
    } catch { /* fall through to normal routing */ }
  }

  // The embed is meant to be framed by a customer's website, so it must not
  // inherit any frame-blocking headers. The chat API's origin whitelist is
  // what actually controls who may use it.
  // A customer managing their own booking has no login — the token is the
  // credential, and it's checked on every call.
  if (path.startsWith("/b/") || path.startsWith("/api/manage") ||
      path.startsWith("/my/") || path.startsWith("/api/portal") ||
      path.startsWith("/review/") || path.startsWith("/api/review")) {
    return NextResponse.next();
  }

  if (path.startsWith("/embed/") || path === "/api/embed") {
    const res = NextResponse.next();
    res.headers.delete("x-frame-options");
    res.headers.set("content-security-policy", "frame-ancestors *");
    return res;
  }

  // ── 2 · dashboard gate ───────────────────────────────────────────────────
  const guarded = path.startsWith("/master") || path.startsWith("/api/master") ||
                  path.startsWith("/agency") || path.startsWith("/api/agency") ||
                  path.startsWith("/dashboard") || path.startsWith("/group") ||
                  path.startsWith("/api/dashboard") || path.startsWith("/api/platform") ||
                  path.startsWith("/api/assistant") ||
                  path.startsWith("/api/ask") ||
                  path.startsWith("/api/group");
  if (!guarded) return NextResponse.next();

  if (await verifiedMaster(req.cookies.get(AUTH_COOKIE)?.value)) {
    return NextResponse.next();
  }

  // The platform view is master-only. A tenant session never reaches it.
  if (path.startsWith("/master") || path.startsWith("/api/master")) {
    const to = new URL("/login", req.url);
    to.searchParams.set("next", path);
    return path.startsWith("/api/")
      ? NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 })
      : NextResponse.redirect(to);
  }

  // Verify the signature, not just the shape. An unsigned or tampered cookie is
  // nobody, so it falls through to the login redirect below.
  const own = await verifiedTenant(req.cookies.get(TENANT_COOKIE)?.value);
  if (own) {
    // A group, an agency and a business may share a name, so the page has to
    // match the kind of session as well as the name in it.
    const [, area, name] = path.split("/");
    const home = NextResponse.redirect(new URL(homePath(own), req.url));

    if (area === "group" || area === "agency") {
      return own.kind === area && name === own.slug ? NextResponse.next() : home;
    }

    if (area === "dashboard") {
      if (!name) return home;
      if (own.kind === "business") return name === own.slug ? NextResponse.next() : home;
      // A group opens its branches and an agency its clients. Only the database
      // knows which those are, and only these sessions pay for asking. If it
      // cannot answer, the page may load: every route behind it asks again and
      // refuses, and a blip should not look like being signed out.
      try {
        return mayTouch(await verifiedScope(req), name) ? NextResponse.next() : home;
      } catch { return NextResponse.next(); }
    }

    // What is left is the API, and there the route handler decides. A POST
    // carries its slug in the body, which middleware cannot read: the body is a
    // stream, and consuming it here would break the handler. Rejecting for "no
    // slug in the URL" once blocked every write from a tenant session, while
    // silently working for the master password. So a request that names nothing
    // passes, one that plainly names another business stops here, and every
    // handler compares what it was given against the session itself.
    const asked = req.nextUrl.searchParams.get("slug");
    if (own.kind === "business" && asked && asked !== own.slug) {
      return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 403 });
    }
    return NextResponse.next();
  }

  if (path.startsWith("/api/")) {
    return NextResponse.json({ ok: false, reason: "unauthorised" }, { status: 401 });
  }

  const to = new URL("/login", req.url);
  to.searchParams.set("next", path);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
