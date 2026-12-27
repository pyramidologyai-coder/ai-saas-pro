import { createClient } from "@supabase/supabase-js";

/**
 * Server-side client. Uses the service role key, so RLS does not apply —
 * which is exactly why tenant_id must be resolved from the slug lookup and
 * never taken from the request body.
 *
 * Every request says no-store. Next 14 patches fetch and keeps the response in
 * its data cache, and `dynamic = "force-dynamic"` alone does not stop that in a
 * route handler: /api/health reported 58 conversations while the database held
 * 60. Set here, once, so that a new
 * route cannot forget it.
 *
 * Never import this into a client component.
 */
export function supabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false },
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          fetch(input, { ...init, cache: "no-store" }),
      },
    },
  );
}

/** Browser client. RLS applies. Use this everywhere in the dashboard. */
export function supabaseBrowser() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
