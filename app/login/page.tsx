"use client";

import { useState, Suspense } from "react";
import { Logo } from "@/components/Logo";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";

function LoginForm() {
  const params = useSearchParams();
  const setup = params.get("setup") === "1";
  const next = params.get("next") ?? "";

  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Lost-key recovery. Kept inline rather than on its own page: it belongs
  // right where the key is asked for. The server answers the same whether or
  // not the email matches, so this UI deliberately shows one confirmation for
  // every outcome — it must never hint at whether an account was found.
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState("");
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverDone, setRecoverDone] = useState("");

  async function recoverKey() {
    const addr = recoverEmail.trim();
    if (!addr || recoverBusy) return;
    setRecoverBusy(true);
    try {
      const res = await fetch("/api/recover-key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: addr }),
      });
      const r = await res.json();
      setRecoverDone(r.message ?? "If that email is on an account, we've sent the key to it.");
    } catch {
      // Even a network error gives the same reassuring line — the point is not
      // to confirm anything about the address.
      setRecoverDone("If that email is on an account, we've sent the key to it.");
    } finally {
      setRecoverBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError("");
    try {
      const sb = supabaseBrowser();
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) setError("Couldn't start Google sign-in. Try again.");
    } catch {
      setError("Couldn't start Google sign-in. Try again.");
    }
  }

  async function submit() {
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const r = await res.json();
      if (r.ok) {
        const dest = next && (next.startsWith("/dashboard") || next === "/project") ? next : (r.next ?? "/dashboard");
        // A hard navigation, not router.push. The login response has just set
        // the session cookie, but the App Router may have prefetched this
        // destination *before* the cookie existed — and a client-side push can
        // replay that cached result, which was the unauthenticated redirect.
        // That is the "bounced to the login page the first time, worked the
        // second" bug. A full browser navigation makes a fresh request that
        // carries the new cookie and skips the router cache entirely.
        window.location.assign(dest);
      } else if (r.reason === "not_configured") {
        setError("No password is set on this deployment yet.");
      } else if (r.reason === "too_many") {
        setError("Too many tries. Wait 15 minutes, then try again.");
      } else {
        setError("That key doesn't match any business.");
        setPassword("");
      }
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (setup) {
    return (
      <>
        <span className="lg-kick">Setup</span>
        <h1 className="lg-h1">Set a password first.</h1>
        <p className="lg-body">
          The dashboard is locked until a password exists. In Vercel, add an
          environment variable named <code>DASHBOARD_PASSWORD</code>, give it any
          value you like, then redeploy.
        </p>
        <p className="lg-foot">
          The chat widget is unaffected. Customers never see this screen.
        </p>
      </>
    );
  }

  // Google comes first: it is how new owners sign up, and most returning ones
  // will have used it. The key stays for staff and for the master login.
  return (
    <>
      <span className="lg-kick">Sign in</span>
      <h1 className="lg-h1">Welcome <span>back.</span></h1>
      <p className="lg-body">See conversations, bookings and prices.</p>

      <button onClick={signInWithGoogle} type="button" className="lg-google">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
        </svg>
        Continue with Google
      </button>

      <div className="lg-or"><span>or use your dashboard key</span></div>

      <div className="lg-row">
        <input
          type="password"
          value={password}
          onChange={e => { setPassword(e.target.value); setError(""); }}
          onKeyDown={e => { if (e.key === "Enter") submit(); }}
          placeholder="Dashboard key"
          aria-label="Dashboard key"
          aria-invalid={!!error}
          className={`lg-input ${error ? "bad" : ""}`}
        />
        <button onClick={submit} disabled={busy || !password} className="lg-btn">
          {busy ? "Checking…" : "Open"}
        </button>
      </div>

      {error && <p className="lg-err" role="alert">{error}</p>}

      {!recoverOpen && !recoverDone && (
        <button type="button" className="lg-link" onClick={() => setRecoverOpen(true)}>
          Lost your key?
        </button>
      )}

      {recoverOpen && !recoverDone && (
        <div className="lg-recover">
          <label htmlFor="recover-email">Email it to me</label>
          <p className="lg-recover-note">
            Enter the email your business is registered with and we&apos;ll send
            your key there.
          </p>
          <div className="lg-row">
            <input
              id="recover-email"
              type="email"
              value={recoverEmail}
              onChange={e => setRecoverEmail(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") recoverKey(); }}
              placeholder="you@business.com"
              className="lg-input"
              autoFocus
            />
            <button onClick={recoverKey} disabled={recoverBusy || !recoverEmail.trim()} className="lg-btn">
              {recoverBusy ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      )}

      {recoverDone && (
        <p className="lg-recover-ok" role="status">{recoverDone}</p>
      )}

      <p className="lg-foot">
        New here? <a href="/start">Set up your receptionist</a>. It takes about two minutes.
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <main className="lg">
      <div className="lg-panel">
        <a href="/" className="lg-logo" aria-label="Automology home"><Logo size={18} /></a>
        <div className="lg-form">
          <Suspense fallback={<p className="lg-body">Loading…</p>}>
            <LoginForm />
          </Suspense>
        </div>
        <p className="lg-legal">Customers never see this page. It is only for the business.</p>
      </div>

      <aside className="lg-side" aria-hidden>
        <div className="lg-card">
          <div>
            <b>Nadia booked 3 appointments overnight.</b>
            <span>Damai Family Clinic · while you were asleep</span>
          </div>
        </div>
        <div className="lg-feed">
          <div><i />Tue 3:00pm · Ahmad · Full health screening<em>RM 380</em></div>
          <div><i />Wed 10:30am · Mei Ling · Dental check<em>RM 120</em></div>
          <div><i />Thu 9:00am · Sara · Physio session<em>RM 150</em></div>
        </div>
      </aside>

      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </main>
  );
}

const CSS = `
.lg {
  --ink: #0B0B0B; --mut: #575757; --fade: #8A8A8A; --line: #E8E8E8; --wash: #F5F5F5; --b: #0B0B0B; --tint: #EFEFEF;
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  min-height: 100vh; display: grid; grid-template-columns: 1fr 1fr; background: #fff; color: var(--ink);
  font-family: "Outfit", "Alexandria", system-ui, sans-serif;
}
.lg-panel { display: flex; flex-direction: column; padding: 28px clamp(20px, 5vw, 56px); min-height: 100vh; }
.lg-logo { color: var(--ink); text-decoration: none; align-self: flex-start; }
.lg-form { margin: auto 0; width: 100%; max-width: 440px; align-self: center; padding: 48px 0; animation: lgIn .6s var(--ease) both; }
.lg-kick { display: block; font-size: 16px; font-weight: 600; letter-spacing: -.01em; color: var(--b); margin-bottom: 18px; }
.lg-h1 { margin: 0 0 0 -.04em; font-size: clamp(76px, 8vw, 118px); font-weight: 620; letter-spacing: -.04em; line-height: .86; }
.lg-h1 span { color: var(--fade); }
.lg-body { font-size: 19px; letter-spacing: -.01em; color: var(--mut); line-height: 1.45; margin: 24px 0 30px; }
.lg-body code { font: 13px "Geist Mono", ui-monospace, monospace; background: var(--wash); padding: 2px 6px; border-radius: 6px; color: var(--ink); }
.lg-google {
  width: 100%; height: 58px; display: flex; align-items: center; justify-content: center; gap: 12px;
  background: var(--ink); color: #fff; border: 0; border-radius: 99px; font-size: 16.5px; font-weight: 600; font-family: inherit; cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -12px rgba(0,0,0,.7);
  transition: transform .45s var(--spring), background .3s;
}
.lg-google svg { background: #fff; border-radius: 50%; padding: 3px; width: 24px; height: 24px; }
.lg-google:hover { transform: translateY(-2px); background: #2A2A2A; }
.lg-google:active { transform: scale(.97); transition-duration: .1s; }
.lg-or { display: flex; align-items: center; gap: 12px; margin: 26px 0 18px; color: var(--mut); font-size: 14.5px; }
.lg-or::before, .lg-or::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.lg-row { display: flex; gap: 8px; }
.lg-input {
  flex: 1; min-width: 0; height: 54px; border: 1px solid var(--line); border-radius: 14px; padding: 0 16px;
  font-weight: 400; font-size: 16px; font-family: inherit; color: var(--ink); background: #fff; transition: border-color .2s, box-shadow .2s;
}
.lg-input:hover { border-color: #CCCCCC; }
.lg-input:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.lg-input.bad { border-color: #D93A2B; animation: lgShake .4s; }
.lg-btn {
  height: 54px; padding: 0 20px; border-radius: 99px; border: 1px solid var(--line); background: #fff; color: var(--ink);
  font-weight: 600; font-size: 15px; font-family: inherit; cursor: pointer; transition: border-color .2s, transform .45s var(--spring);
}
.lg-btn:hover:not(:disabled) { border-color: var(--ink); transform: translateY(-1px); }
.lg-btn:disabled { opacity: .4; cursor: default; }
.lg-err { font-size: 14px; color: #D93A2B; background: #FDECEA; padding: 10px 14px; border-radius: 12px; margin: 12px 0 0; }
.lg-link {
  background: none; border: 0; padding: 0; margin: 16px 0 0; cursor: pointer;
  font-weight: 550; font-size: 14px; font-family: inherit; color: var(--mut);
  text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--line);
  transition: color .2s, text-decoration-color .2s;
}
.lg-link:hover { color: var(--ink); text-decoration-color: var(--b); }
.lg-recover { margin-top: 18px; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--wash); animation: lgIn .4s var(--ease) both; }
.lg-recover label { display: block; font-size: 14px; font-weight: 600; color: var(--ink); margin-bottom: 4px; }
.lg-recover-note { font-size: 13px; color: var(--mut); line-height: 1.5; margin: 0 0 12px; }
.lg-recover-ok { font-size: 14px; color: #0E7C66; background: #E7F6F0; padding: 12px 14px; border-radius: 12px; margin: 18px 0 0; line-height: 1.5; }
.lg-foot { font-size: 15.5px; color: var(--mut); margin-top: 28px; line-height: 1.5; }
.lg-foot a { color: var(--ink); font-weight: 600; text-decoration: underline; text-decoration-color: var(--b); text-underline-offset: 3px; text-decoration-thickness: 2px; }
.lg-legal { font-size: 14px; color: var(--mut); margin: 0; }

.lg-side {
  /* The receptionist fills the half; what she did overnight sits over her. */
  position: relative; display: flex; flex-direction: column; justify-content: flex-end; gap: 10px; padding: clamp(24px, 3vw, 44px);
  background: url(/agents/nadia-portrait.jpg) center 20%/cover, var(--wash);
  color: #fff; overflow: hidden;
}
.lg-card {
  max-width: 520px; padding: 24px 24px 22px; border-radius: 24px;
  background: #0E6B50; animation: lgIn .8s var(--ease) .15s both;
}
.lg-card b { display: block; font-size: clamp(28px, 2.7vw, 40px); font-weight: 620; letter-spacing: -.04em; line-height: .98; text-wrap: balance; }
.lg-card span { display: block; font-size: 15px; color: rgba(255,255,255,.8); margin-top: 12px; }
.lg-feed { display: grid; gap: 8px; max-width: 520px; }
.lg-feed div {
  display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-radius: 14px; background: #fff; color: var(--ink);
  font-size: 15px; animation: lgPop .6s var(--spring) both;
}
.lg-feed div:nth-child(1) { animation-delay: .4s; } .lg-feed div:nth-child(2) { animation-delay: .55s; } .lg-feed div:nth-child(3) { animation-delay: .7s; }
.lg-feed i { width: 9px; height: 9px; border-radius: 50%; background: #0E6B50; flex: none; }
.lg-feed em { margin-left: auto; font-style: normal; font-weight: 650; font-variant-numeric: tabular-nums; }

@keyframes lgIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes lgPop { from { opacity: 0; transform: translateY(10px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes lgShake { 0%, 100% { transform: none; } 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
@media (max-width: 860px) { .lg { grid-template-columns: 1fr; } 
  /* On a phone she comes first, as a strip across the top. */
  .lg-side { order: -1; min-height: 34vh; background-position: center 18%; }
  .lg-card, .lg-feed { display: none; } .lg-panel { min-height: 0; padding-block: 22px 28px; } .lg-form { padding: 32px 0 40px; }
}
`;
