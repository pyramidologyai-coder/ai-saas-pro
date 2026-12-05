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

type Biz = { slug: string; name: string; role: string; color?: string };

export default function AuthCallback() {
  const [msg, setMsg] = useState("Signing you in…");
  const [choices, setChoices] = useState<Biz[] | null>(null);
  const [token, setToken] = useState("");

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
          setMsg("Sign-in didn't complete. Please go back and try again.");
          return;
        }
        setToken(session.access_token);

        const r = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ access_token: session.access_token }),
        });
        const j = await r.json();

        if (!j.ok) { setMsg("We couldn't sign you in. Please try again."); return; }
        if (j.next) { window.location.href = j.next; return; }
        if (Array.isArray(j.businesses) && j.businesses.length) {
          setChoices(j.businesses);
          setMsg("");
          return;
        }
        window.location.href = "/start";
      } catch {
        setMsg("Something went wrong. Please try again.");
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
                  <span className="cb-dot" style={{ background: b.color || "#0B0B14" }}>
                    {b.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="cb-name">{b.name}<small>{b.role}</small></span>
                  <span aria-hidden className="cb-go">→</span>
                </button>
              ))}
            </div>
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
  min-height: 100vh; display: grid; place-items: center; padding: 24px; color: #0B0B14;
  font-family: "Bricolage Grotesque", system-ui, sans-serif;
  background: radial-gradient(circle at 1px 1px, rgba(11,11,20,.12) 1px, transparent 1.5px) 0 0/20px 20px, #F5F5F9;
}
.cb-in { width: 100%; max-width: 420px; text-align: center; animation: cbIn .6s cubic-bezier(.22,1,.36,1) both; }
.cb-mark { display: block; margin: 0 auto 22px; animation: cbBreathe 2.4s ease-in-out infinite; }
.cb h1 { margin: 0; font-size: 40px; font-weight: 780; letter-spacing: -.05em; line-height: 1; }
.cb p { font-size: 16px; color: #55556A; margin: 12px 0 0; }
.cb-msg { display: inline-flex; align-items: center; gap: 10px; }
.cb-msg i { width: 16px; height: 16px; border-radius: 50%; border: 2px solid #E6E6EE; border-top-color: #3A2EFF; animation: cbSpin .8s linear infinite; }
.cb-list { display: grid; gap: 8px; margin-top: 26px; text-align: left; }
.cb-list button {
  display: flex; align-items: center; gap: 14px; width: 100%; padding: 12px 16px 12px 12px; border-radius: 16px;
  border: 0; background: #fff; cursor: pointer; font-family: inherit; color: inherit;
  box-shadow: 0 0 0 1px #E6E6EE, 0 10px 20px -16px rgba(11,11,20,.4);
  transition: transform .45s cubic-bezier(.34,1.35,.64,1), box-shadow .2s;
}
.cb-list button:hover { transform: translateY(-2px); box-shadow: 0 0 0 1px #0B0B14, 0 14px 24px -16px rgba(11,11,20,.5); }
.cb-dot { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; color: #fff; font-weight: 760; font-size: 17px; flex: none; }
.cb-name { flex: 1; font-size: 16px; font-weight: 650; letter-spacing: -.02em; display: grid; gap: 2px; }
.cb-name small { font-size: 13px; font-weight: 450; color: #55556A; text-transform: capitalize; letter-spacing: 0; }
.cb-go { font-size: 18px; color: #9C9CB0; transition: transform .3s, color .3s; }
.cb-list button:hover .cb-go { color: #3A2EFF; transform: translateX(3px); }
@keyframes cbIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes cbSpin { to { transform: rotate(360deg); } }
@keyframes cbBreathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.06); } }
`;
