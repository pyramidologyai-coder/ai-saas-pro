"use client";

/**
 * /auth/callback — where Google sends the user back.
 *
 * The Supabase browser client finishes the sign-in from the URL on its own, so
 * we wait for the session, hand its access token to /api/auth/google, and then
 * go where that route says: a dashboard, a chooser, or /start for a brand-new
 * account with no business yet.
 */
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase";
import { isPale } from "@/lib/colour";

type Biz = { slug: string; name: string; role: string; color?: string };

// The route hands back a reason on every failure; a blanket "please try again"
// threw that away and left no way to tell a misconfigured redirect URL from a
// genuine server fault. Each message names the actual cause and what to do.
function reasonMessage(reason: string | undefined): string {
  switch (reason) {
    case "unverified_email":
      return "Your Google account's email isn't verified, so we can't sign you in with it. Verify it with Google, or sign in with your dashboard key instead.";
    case "bad_token":
    case "no_token":
      return "Google sent you back, but the sign-in couldn't be verified. Please try again.";
    case "unavailable":
      return "Something went wrong on our side. Please try again in a moment.";
    default:
      return "We couldn't sign you in. Please try again.";
  }
}

export default function AuthCallback() {
  const [msg, setMsg] = useState("Signing you in…");
  const [failed, setFailed] = useState(false);
  const [choices, setChoices] = useState<Biz[] | null>(null);
  const [token, setToken] = useState("");

  function fail(message: string) { setMsg(message); setFailed(true); }

  useEffect(() => {
    (async () => {
      try {
        const sb = supabaseBrowser();
        // detectSessionInUrl completes the code exchange in the background, so
        // the session may not be ready on the first read. Poll briefly.
        let session = (await sb.auth.getSession()).data.session;
        for (let i = 0; i < 6 && !session?.access_token; i++) {
          await new Promise(r => setTimeout(r, 400));
          session = (await sb.auth.getSession()).data.session;
        }
        if (!session?.access_token) {
          // Google returned but no Supabase session formed. The usual cause is
          // that this exact site address isn't in Supabase's allowed redirect
          // URLs, so say so — it is the one failure the owner can fix themselves.
          fail("Sign-in didn't complete — Google sent you back but no session arrived. If this is a new deployment, its address may not be in Supabase's allowed redirect URLs yet.");
          return;
        }
        setToken(session.access_token);

        const r = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ access_token: session.access_token }),
        });
        const j = await r.json();

        if (!j.ok) { fail(reasonMessage(j.reason)); return; }
        if (j.next) { window.location.href = j.next; return; }
        if (Array.isArray(j.businesses) && j.businesses.length) {
          setChoices(j.businesses);
          setMsg("");
          return;
        }
        window.location.href = "/start";
      } catch {
        fail("Something went wrong. Please try again.");
      }
    })();
  }, []);

  async function choose(slug: string) {
    setMsg("Opening…");
    setChoices(null);
    try {
      const r = await fetch("/api/auth/choose", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ access_token: token, slug }),
      });
      const j = await r.json();
      if (j.ok && j.next) window.location.href = j.next;
      else setMsg("Couldn't open that business. Please try again.");
    } catch {
      setMsg("Something went wrong. Please try again.");
    }
  }

  return (
    <main className="cb">
      <div className="cb-in">
        <img src="/brand/mark.svg" alt="" width={44} height={44} className="cb-mark" />
        {choices ? (
          <>
            <h1>Choose a business.</h1>
            <p>Your account has access to more than one.</p>
            <div className="cb-list">
              {choices.map(b => (
                <button key={b.slug} onClick={() => choose(b.slug)}>
                  <span className="cb-dot" style={{ background: b.color || "#0B0B0B", color: isPale(b.color || "#0B0B0B") ? "#0B0B0B" : "#fff" }}>
                    {b.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="cb-name">{b.name}<small>{b.role}</small></span>
                  <span aria-hidden className="cb-go">→</span>
                </button>
              ))}
            </div>
          </>
        ) : failed ? (
          <>
            <h1>Not signed in.</h1>
            <p className="cb-fail" role="alert">{msg}</p>
            <a className="cb-back" href="/login">Back to sign in</a>
          </>
        ) : (
          <p className="cb-msg" role="status"><i aria-hidden />{msg}</p>
        )}
      </div>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </main>
  );
}

const CSS = `
.cb {
  min-height: 100vh; display: grid; place-items: center; padding: 24px; color: #0B0B0B;
  font-family: "Outfit", "Alexandria", system-ui, sans-serif;
  background: #F5F5F5;
}
.cb-in { width: 100%; max-width: 420px; text-align: center; animation: cbIn .6s cubic-bezier(.22,1,.36,1) both; }
.cb-mark { display: block; margin: 0 auto 22px; animation: cbBreathe 2.4s ease-in-out infinite; }
.cb h1 { margin: 0; font-size: clamp(48px, 12vw, 64px); font-weight: 600; letter-spacing: -.04em; line-height: 1; }
.cb p { font-size: 18px; color: #575757; margin: 16px auto 0; }
.cb-msg { display: inline-flex; align-items: center; gap: 10px; }
.cb-msg i { width: 16px; height: 16px; border-radius: 50%; border: 2px solid #E8E8E8; border-top-color: #0B0B0B; animation: cbSpin .8s linear infinite; }
.cb-fail { display: block; color: #575757; line-height: 1.5; max-width: 380px; }
.cb-back { display: inline-flex; align-items: center; height: 54px; padding: 0 26px; margin-top: 28px; border-radius: 99px; font-size: 17px; font-weight: 600; color: #fff; background: #0B0B0B; text-decoration: none; transition: background .2s; }
.cb-back:hover { background: #2A2A2A; }
.cb-list { display: grid; gap: 8px; margin-top: 26px; text-align: left; }
.cb-list button {
  display: flex; align-items: center; gap: 14px; width: 100%; padding: 12px 16px 12px 12px; border-radius: 16px;
  border: 0; background: #fff; cursor: pointer; font-family: inherit; color: inherit;
  box-shadow: 0 0 0 1px #E8E8E8, 0 10px 20px -16px rgba(0,0,0,.4);
  transition: transform .45s cubic-bezier(.34,1.35,.64,1), box-shadow .2s;
}
.cb-list button:hover { transform: translateY(-2px); box-shadow: 0 0 0 1px #0B0B0B, 0 14px 24px -16px rgba(0,0,0,.5); }
.cb-dot { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; color: #fff; font-weight: 650; font-size: 17px; flex: none; }
.cb-name { flex: 1; font-size: 16px; font-weight: 650; letter-spacing: -.02em; display: grid; gap: 2px; }
.cb-name small { font-size: 13px; font-weight: 450; color: #575757; text-transform: capitalize; letter-spacing: 0; }
.cb-go { font-size: 18px; color: #767676; transition: transform .3s, color .3s; }
.cb-list button:hover .cb-go { color: #0B0B0B; transform: translateX(3px); }
@keyframes cbIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes cbSpin { to { transform: rotate(360deg); } }
@keyframes cbBreathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
`;
