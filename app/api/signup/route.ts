/**
 * POST /api/signup — provision a new business.
 *
 * Public on purpose: this is the front door. Rate limiting and email
 * verification belong here before real traffic, but the database function does
 * the validation that matters (unique slug, required name, sector fallback).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmail, welcomeEmail } from "@/lib/email";
import { cleanLook } from "@/lib/looks";

export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();

    if (!payload?.name || String(payload.name).trim().length < 2) {
      return NextResponse.json({ ok: false, reason: "name_required" }, { status: 400 });
    }

    // Every business made here is an owner accepting the terms, so a signup
    // without a terms version is refused rather than created with no record of
    // what was agreed to (0046). create_tenant only stamps the acceptance when
    // the version is present, because branches and agency clients go through
    // it too and none of those is an owner agreeing to anything.
    const terms = typeof payload.terms_version === "string"
      ? payload.terms_version.trim().slice(0, 20) : "";
    if (!terms) {
      return NextResponse.json({ ok: false, reason: "terms_required" }, { status: 400 });
    }
    payload.terms_version = terms;

    const db = supabaseAdmin();

    // If the form sent a Google access token, verify it here and link the
    // business to that person directly. We never trust an id the browser
    // claims — only one the token actually proves. A verified Google address
    // also overrides whatever email was typed, so the owner can always be
    // found by the account they signed in with. A bad or expired token is not
    // fatal: we simply fall back to an ordinary (unlinked) signup.
    const accessToken = typeof payload.access_token === "string" ? payload.access_token : null;
    if (accessToken) {
      try {
        const { data: u, error: uErr } = await db.auth.getUser(accessToken);
        if (!uErr && u?.user?.id) {
          // Signing up again when you already have an account is almost always
          // a mistake — people reach for "get started" out of habit. Rather
          // than make a duplicate business, adopt whatever this verified person
          // already owns and send them to sign in. claim_memberships is how the
          // Google login adopts businesses too, so the two paths agree.
          const { data: claim } = await db.rpc("claim_memberships", {
            p_user: u.user.id,
            p_email: u.user.email ?? "",
          });
          const existing = ((claim as any)?.businesses as any[]) ?? [];
          if (existing.length > 0) {
            // The browser still holds the Google session, so /auth/callback
            // will sign them straight in (one business) or let them choose
            // (several). Nothing is created.
            return NextResponse.json({ ok: false, reason: "already_registered", next: "/auth/callback" });
          }
          payload.user_id = u.user.id;
          if (u.user.email) payload.email = u.user.email;
        }
      } catch {
        console.warn("signup: google token verification unavailable — unlinked signup");
      }
    }
    // The token never reaches the database function.
    delete payload.access_token;

    // One IP shouldn't be able to create businesses forever. The address is
    // hashed, not stored — we only need to count, not to know who.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const ipHash = Array.from(new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`signup:${ip}`))))
      .map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);

    // The rate limiter arrives in migration 0022. If that hasn't been run yet,
    // signup must still work — a missing optional guard is not a reason to
    // refuse a customer.
    try {
      const { data: limit, error: limitErr } = await db.rpc("check_signup_limit", {
        p_ip_hash: ipHash, p_max: 3,
      });
      if (!limitErr && limit && (limit as any).ok === false) {
        return NextResponse.json({ ok: false, reason: "too_many" }, { status: 429 });
      }
    } catch {
      console.warn("signup rate limit unavailable — allowing");
    }

    // The look is applied after the business exists, not passed to
    // create_tenant: it is a presentation setting, and a photo would bloat a
    // payload the database function has no use for.
    const look = cleanLook(payload.look);
    delete payload.look;

    const { data, error } = await db.rpc("create_tenant", { p_payload: payload });
    if (error) {
      // Return the database's own words. Guessing at the cause and showing a
      // friendlier message hid the real error last time.
      console.error("create_tenant failed:", error.message, error);
      return NextResponse.json({
        ok: false,
        reason: "create_failed",
        detail: error.message?.slice(0, 300) ?? "unknown database error",
      }, { status: 500 });
    }

    // A function can return ok:false without raising — pass that through too.
    if (data && (data as any).ok === false) {
      return NextResponse.json({
        ok: false,
        reason: (data as any).reason ?? "create_failed",
        detail: JSON.stringify(data).slice(0, 300),
      }, { status: 400 });
    }

    if ((data as any)?.ok && (data as any).slug) {
      try {
        const { data: t } = await db.from("tenants").select("id").eq("slug", (data as any).slug).maybeSingle();
        if (t) {
          const { data: a } = await db.from("ai_employees").select("id, config")
            .eq("tenant_id", (t as any).id).eq("is_primary", true).limit(1).maybeSingle();
          if (a) await db.from("ai_employees")
            .update({ config: { ...((a as any).config ?? {}), look } }).eq("id", (a as any).id);
        }
      } catch (e: any) {
        // The business is made; a missing face falls back to the drawn figure.
        console.warn("signup look not saved:", e?.message ?? e);
      }
    }

    // Send them their key. Losing it is the worst first experience there is,
    // so this matters more than it looks. A failure never blocks the signup.
    const r = data as any;
    if (r?.ok && payload.email) {
      const mail = welcomeEmail({
        business: String(payload.name).trim(),
        agent: r.agent,
        slug: r.slug,
        code: r.access_code,
        color: payload.color ?? "#1D6A8C",
        origin: req.nextUrl.origin,
      });
      // Awaited on purpose. Left unawaited, the response returns, Vercel freezes
      // the function, and the HTTP call to Resend never finishes — its 10s abort
      // fires on wall-clock time and the send is logged as a timeout. Three
      // welcome emails died that way before anyone noticed. The catch keeps the
      // original promise that a mail failure never blocks a signup.
      await sendEmail({ to: payload.email, kind: "welcome", ...mail }).catch(() => {});
    }

    return NextResponse.json(data);
  } catch (e: any) {
    console.error("signup failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}

export async function GET() {
  // The sector list, so the form can offer real options.
  try {
    const db = supabaseAdmin();
    // Public business types only. The internal agent types (HR, payroll,
    // finance, owner insights) are not businesses a customer signs up as.
    const { data, error } = await db.rpc("signup_sectors");
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, sectors: data ?? [] });
  } catch {
    return NextResponse.json({
      ok: true,
      sectors: [
        { sector_id: "clinic", label: "Clinic or medical practice", agent_default: "Nadia" },
        { sector_id: "salon", label: "Salon, spa or barber", agent_default: "Aisha" },
        { sector_id: "restaurant", label: "Restaurant or cafe", agent_default: "Sofia" },
        { sector_id: "fitness", label: "Gym or studio", agent_default: "Alex" },
        { sector_id: "support", label: "Customer support", agent_default: "Kai" },
        { sector_id: "general", label: "Something else", agent_default: "Sam" },
      ],
    });
  }
}
