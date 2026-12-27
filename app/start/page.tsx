"use client";

/**
 * Self-serve onboarding. Four steps, one screen each, nothing optional that
 * isn't genuinely optional.
 *
 * The bet: a business owner will not fill in a long form for something they
 * haven't seen work. So the live preview sits beside the form the whole way —
 * their colour, their name, their agent, updating as they type. They watch the
 * thing being built before they commit to it.
 */

import { useState, useEffect } from "react";
import { Logo } from "@/components/Logo";
import { brand } from "@/lib/brand";
import { brandVars } from "@/lib/colour";
import { CopyButton } from "@/components/CopyButton";
import { BrandGround } from "@/components/BrandGround";
import { BrushMan } from "@/components/BrushMan";
import { supabaseBrowser } from "@/lib/supabase";
import { AgentFace } from "@/components/AgentFace";
import { LookPicker } from "@/components/LookPicker";
import { DEFAULT_LOOK, tradeFor, type Look } from "@/lib/looks";

// The consent policy version. Bump this whenever the wording of what the owner
// agrees to changes, so an old opt-in is never silently treated as agreement to
// new terms. Stored with the consent on the tenant.
const CONSENT_VERSION = "v1";

type Sector = { sector_id: string; label: string; agent_default: string };
type Service = { name: string; price: string; minutes: string; description: string };
type Hours = Record<string, [string, string] | null>;

const DAYS: [string, string][] = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
];

// The first swatch is the default. Strong, distinct hues: a business picks one
// and it has to hold up as a header, a button and a chat bubble.
const COLORS = brand.swatches;

// The Google mark, in its brand colours. Defined here rather than imported: the
// landing page carries its own copy, and a shared icon component is more
// coupling than one small SVG is worth.
function GoogleG() {
  return (
    <span className="g" aria-hidden>
      <svg viewBox="0 0 24 24" width="18" height="18">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
      </svg>
    </span>
  );
}

export default function Start() {
  const [step, setStep] = useState(0);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ slug: string; access_code: string; agent: string } | null>(null);

  const [name, setName] = useState("");
  const [sector, setSector] = useState("clinic");
  const [agent, setAgent] = useState("");
  const [color, setColor] = useState(COLORS[0][0]);
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [tagline, setTagline] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  // When the owner arrives already signed in with Google, we link the business
  // to that account directly. The token proves who they are; the server
  // verifies it and never trusts the browser's word. The email then comes from
  // Google and is locked, so the business can always be found by the account it
  // was created with.
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [emailLocked, setEmailLocked] = useState(false);
  // Opt-in for non-essential email (tips, product news). Essentials — the
  // dashboard key, booking alerts — are transactional and always sent, so they
  // are not gated by this. British law and Malaysia's PDPA both want a positive
  // act for marketing, so this is a real choice and starts unticked. A box that
  // arrives ticked is not a positive act; it shipped that way once.
  const [marketing, setMarketing] = useState(false);
  const [services, setServices] = useState<Service[]>([
    { name: "", price: "", minutes: "", description: "" },
  ]);
  const [hours, setHours] = useState<Hours>({
    mon: ["09:00", "18:00"], tue: ["09:00", "18:00"], wed: ["09:00", "18:00"],
    thu: ["09:00", "18:00"], fri: ["09:00", "18:00"], sat: ["09:00", "13:00"], sun: null,
  });

  useEffect(() => {
    fetch("/api/signup").then(r => r.json()).then(d => setSectors(d.sectors ?? [])).catch(() => {});
  }, []);

  // If the owner is already signed in with Google (they came here from the
  // landing "Continue with Google", or chose it below), pick up the session so
  // we can link the business and prefill their email. A missing session is the
  // normal case — an ordinary key-based signup — so it fails quietly.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabaseBrowser().auth.getSession();
        const s = data.session;
        if (active && s?.access_token) {
          setGoogleToken(s.access_token);
          if (s.user?.email) { setEmail(s.user.email); setEmailLocked(true); }
        }
      } catch { /* no session — ordinary signup */ }
    })();
    return () => { active = false; };
  }, []);

  function continueWithGoogle() {
    // Comes back to /auth/callback; a brand-new account with no business is
    // routed back here, now with a session, so the flow continues seamlessly.
    supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    }).catch(() => {});
  }

  const chosen = sectors.find(s => s.sector_id === sector);
  const agentName = agent.trim() || chosen?.agent_default || "your assistant";

  function setService(i: number, patch: Partial<Service>) {
    setServices(list => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }

  async function submit() {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(), sector, agent: agent.trim() || null, color,
          tagline: tagline.trim() || null, phone: phone.trim() || null,
          address: address.trim() || null, email: email.trim() || null,
          hours: JSON.stringify(hours),
          services: services.filter(s => s.name.trim()),
          // Verified server-side; a null/invalid token just makes an unlinked
          // signup. Consent is recorded with its policy version.
          access_token: googleToken,
          consent: marketing,
          consent_version: CONSENT_VERSION,
          // Pressing "Create my receptionist" is the acceptance; this records
          // which wording of the terms and privacy policy it was.
          terms_version: CONSENT_VERSION,
          // Saved onto the new primary agent after the business is created.
          look,
        }),
      });
      const r = await res.json();
      if (r.ok) setDone(r);
      // Already signed in with Google and already have a business — this signup
      // was a mistake, so sign them in instead of making a duplicate. The Google
      // session is still in the browser, so /auth/callback logs them straight in.
      else if (r.reason === "already_registered") { window.location.href = r.next ?? "/auth/callback"; return; }
      else if (r.reason === "name_required") setErr("Please give your business a name.");
      else if (r.reason === "too_many") setErr("That's a few businesses from one place today. Try again tomorrow.");
      else setErr(r.detail ?? r.reason ?? "Something went wrong. Try again in a moment.");
    } catch {
      setErr("Couldn't reach the server. Check your connection.");
    } finally { setBusy(false); }
  }

  // The owner has just been shown their key, so asking them to type it into
  // /login a second later is friction at the one moment they are keenest. Sign
  // them in with it instead. If that fails for any reason, fall back to /login,
  // which is where the link pointed before.
  async function openDashboard(e: React.MouseEvent) {
    if (!done) return;
    e.preventDefault();
    try {
      const res = await fetch("/api/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: done.access_code }),
      });
      const r = await res.json().catch(() => ({}));
      window.location.href = r.ok && r.next ? r.next : "/login";
    } catch {
      window.location.href = "/login";
    }
  }

  // ── success ──────────────────────────────────────────────────────────────
  if (done) {
    const url = typeof window !== "undefined"
      ? `${window.location.origin}/demo/${done.slug}` : `/demo/${done.slug}`;
    return (
      <div className="st" style={brandVars(color) as React.CSSProperties}>
        {/* The one moment worth celebrating, so it is in their colour, whole. */}
        <BrandGround />
        <div className="st-done">
          <h1>{agentName} is live.</h1>
          <p className="st-donelede">
            Your receptionist is answering now. Put this link on your website,
            your Instagram bio, or send it to a customer.
          </p>

          <div className="st-donecard">

          <div className="st-linkbox">
            <code>{url}</code>
            <CopyButton text={url} />
          </div>

          <div className="st-keys">
            <div>
              <span>Your dashboard key</span>
              <code>{done.access_code}</code>
            </div>
            <p>Keep this. It's how you sign in to see conversations and change prices.</p>
          </div>

          <div className="st-doneacts">
            <a className="st-btn" href={`/demo/${done.slug}`}>Open your page →</a>
            <a className="st-btn ghost" href="/login" onClick={openDashboard}>Go to your dashboard</a>
          </div>
          </div>
        </div>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </div>
    );
  }

  const steps = ["Business", "Brand", "Services", "Hours"];
  const canNext =
    step === 0 ? name.trim().length >= 2 :
    step === 2 ? services.some(s => s.name.trim()) : true;

  return (
    <div className="st" style={brandVars(color) as React.CSSProperties}>
      <header className="st-head">
        <a href="/" className="st-logo" aria-label="Automology"><Logo size={18} /></a>
        <ol className="st-prog" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s} className={i < step ? "done" : i === step ? "on" : ""}
                aria-current={i === step ? "step" : undefined}>
              <b>{i < step ? "✓" : i + 1}</b><span>{s}</span>
            </li>
          ))}
        </ol>
        <a href="/login" className="st-signin">Sign in</a>
        <i className="st-bar" style={{ width: `${((step + 1) / steps.length) * 100}%` }} aria-hidden />
      </header>

      <div className="st-body">
        {/* ── form ─────────────────────────────────────────── */}
        <div className="st-form">
          {step === 0 && (
            <>
              <span className="st-kick">Step 1 of 4</span>
              <h1>Tell us <span>about your business.</span></h1>
              <p className="st-lede">This is what your customers will see.</p>

              {emailLocked ? (
                <div className="st-signed" role="status">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>
                  <span>Signed in as <b>{email}</b>. Your business will be linked to this account.</span>
                </div>
              ) : (
                <div className="st-google-wrap">
                  <button type="button" className="st-google" onClick={continueWithGoogle}>
                    <GoogleG /> Continue with Google
                  </button>
                  <div className="st-or"><span>or fill it in yourself</span></div>
                </div>
              )}

              <label>Business name
                <input value={name} onChange={e => setName(e.target.value)}
                       placeholder="Damai Family Clinic" autoFocus />
              </label>

              <label>What kind of business?
                <div className="st-sectors">
                  {sectors.map(s => (
                    <button key={s.sector_id} type="button"
                            className={s.sector_id === sector ? "on" : ""}
                            onClick={() => setSector(s.sector_id)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              </label>

              <div className="st-two">
                <label>Phone <span>optional</span>
                  <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+60 3 1234 5678" />
                </label>
                <label>Your email <span>{emailLocked ? "from Google" : "optional"}</span>
                  <input value={email} onChange={e => setEmail(e.target.value)}
                         placeholder="you@business.com"
                         readOnly={emailLocked}
                         className={emailLocked ? "locked" : ""} />
                </label>
              </div>

              <label>Address <span>optional</span>
                <input value={address} onChange={e => setAddress(e.target.value)}
                       placeholder="Jalan SS15/4B, Subang Jaya" />
              </label>
            </>
          )}

          {step === 1 && (
            <>
              <span className="st-kick">Step 2 of 4</span>
              <h1>Make it <span>yours.</span></h1>
              <p className="st-lede">
                Your customers should never see our name. Only yours.
              </p>

              <label>What should your receptionist be called?
                <input value={agent} onChange={e => setAgent(e.target.value)}
                       placeholder={chosen?.agent_default ?? "Nadia"} autoFocus />
              </label>

              {/* A div, not a label: a label forwards clicks on its text to the
                  first button inside, which here would pick a look by accident. */}
              <div className="st-field">
                <span className="st-flabel">How should {agentName} look?</span>
                <LookPicker value={look} onChange={setLook} name={agentName} color={color} trade={tradeFor(sector)} />
              </div>

              <label>Your brand colour
                <div className="st-colors">
                  {COLORS.map(([c, colour]) => (
                    <button key={c} type="button" style={{ background: c }}
                            className={c === color ? "on" : ""}
                            onClick={() => setColor(c)} aria-label={colour} title={colour} />
                  ))}
                  <input type="color" value={color} onChange={e => setColor(e.target.value)}
                         aria-label="Custom colour" />
                </div>
              </label>

              <label>One line about you <span>optional</span>
                <input value={tagline} onChange={e => setTagline(e.target.value)}
                       placeholder="A family clinic. Walk in, or book ahead." />
              </label>
            </>
          )}

          {step === 2 && (
            <>
              <span className="st-kick">Step 3 of 4</span>
              <h1>What do <span>you offer?</span></h1>
              <p className="st-lede">
                {agentName} quotes these exactly. It will never invent a price
                or a service that isn&apos;t on this list.
              </p>

              {services.map((s, i) => (
                <div key={i} className="st-svc">
                  <div className="st-svc-row">
                    <input value={s.name} onChange={e => setService(i, { name: e.target.value })}
                           placeholder="Service name" autoFocus={i === 0} />
                    <input value={s.price} onChange={e => setService(i, { price: e.target.value })}
                           placeholder="Price" inputMode="decimal" className="sm" />
                    <input value={s.minutes} onChange={e => setService(i, { minutes: e.target.value })}
                           placeholder="Mins" inputMode="numeric" className="xs" />
                    {services.length > 1 && (
                      <button type="button" className="st-x"
                              onClick={() => setServices(l => l.filter((_, j) => j !== i))}>×</button>
                    )}
                  </div>
                  <input value={s.description} onChange={e => setService(i, { description: e.target.value })}
                         placeholder="A short description — optional" />
                </div>
              ))}

              <button type="button" className="st-add"
                onClick={() => setServices(l => [...l, { name: "", price: "", minutes: "", description: "" }])}>
                + Add another
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <span className="st-kick">Step 4 of 4</span>
              <h1>When are <span>you open?</span></h1>
              <p className="st-lede">
                {agentName} refuses bookings outside these hours, and tells
                customers when you&apos;ll next be open.
              </p>

              {DAYS.map(([k, label]) => {
                const h = hours[k];
                return (
                  <div key={k} className="st-day">
                    <label className="st-toggle">
                      <input type="checkbox" checked={!!h}
                        onChange={e => setHours(x => ({ ...x, [k]: e.target.checked ? ["09:00", "18:00"] : null }))} />
                      <span>{label}</span>
                    </label>
                    {h ? (
                      <div className="st-times">
                        <input type="time" value={h[0]}
                               onChange={e => setHours(x => ({ ...x, [k]: [e.target.value, h[1]] }))} />
                        <em>to</em>
                        <input type="time" value={h[1]}
                               onChange={e => setHours(x => ({ ...x, [k]: [h[0], e.target.value] }))} />
                      </div>
                    ) : <span className="st-closed">Closed</span>}
                  </div>
                );
              })}

              <label className="st-consent">
                <input type="checkbox" checked={marketing}
                       onChange={e => setMarketing(e.target.checked)} />
                <span>
                  Email me occasional tips and product updates. We&apos;ll always
                  send essentials — your dashboard key and booking alerts —
                  whether or not this is ticked.
                </span>
              </label>
              <p className="st-legal">
                By creating your receptionist you agree to our{" "}
                <a href="/terms" target="_blank" rel="noopener">Terms</a> and{" "}
                <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
              </p>
            </>
          )}

          {err && <p className="st-err">{err}</p>}

          <div className="st-nav">
            {step > 0 && (
              <button type="button" className="st-btn ghost" onClick={() => setStep(s => s - 1)}>
                Back
              </button>
            )}
            {step < 3 ? (
              <button type="button" className="st-btn" disabled={!canNext}
                      onClick={() => setStep(s => s + 1)}>
                Continue <span aria-hidden>→</span>
              </button>
            ) : (
              <button type="button" className="st-btn" disabled={busy} onClick={submit}>
                {busy ? "Building…" : "Create my receptionist"}
              </button>
            )}
          </div>
        </div>

        {/* ── live preview ─────────────────────────────────── */}
        <aside className="st-preview">
          <BrushMan className="st-pv-man" />
          <div className="st-pv-wrap">
          <div className="st-pv-label"><i />Live preview</div>
          <div className="st-pv">
            <div className="st-pv-top">
              <AgentFace look={look} name={agentName} color={color} size={44} radius={13} trade={tradeFor(sector)} />
              <div>
                <div className="st-pv-name">{name || "Your business"}</div>
                <div className="st-pv-sub"><i /> {agentName} · answering now</div>
              </div>
            </div>
            <div className="st-pv-log">
              <div className="st-pv-b a">
                Hello! I&apos;m {agentName}
                {name ? `, the receptionist at ${name}` : ""}. How can I help?
              </div>
              {services.filter(s => s.name.trim()).slice(0, 1).map(s => (
                <div key="first" className="st-pv-pair">
                  <div className="st-pv-b c">how much is {s.name.toLowerCase()}?</div>
                  <div className="st-pv-b a">
                    {s.name} is {s.price ? `RM ${s.price}` : "—"}
                    {s.minutes ? `, about ${s.minutes} minutes` : ""}. Shall I find you a slot?
                  </div>
                </div>
              ))}
            </div>
          </div>
          <p className="st-pv-note">
            This is your page, not ours. Your name, your colour, your prices.
          </p>
          </div>
        </aside>
      </div>

      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}


const CSS = `
/*
 * Automology's own chrome is black and white. Only the preview on
 * the right wears the business's colour (--c), so the owner can see exactly
 * what will be theirs and what is ours.
 */
.st {
  --ink: #0B0B0B; --mut: #575757; --fade: #8A8A8A; --line: #E8E8E8; --wash: #F5F5F5;
  --b: #0B0B0B; --tint: #EFEFEF;
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  min-height: 100vh; background: #fff; color: var(--ink);
  font-family: "Outfit", "Alexandria", system-ui, sans-serif;
}

/* header */
.st-head {
  position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 24px;
  padding: 14px clamp(18px, 4vw, 40px); border-bottom: 1px solid var(--line);
  background: rgba(255,255,255,.85); backdrop-filter: blur(16px) saturate(170%);
  -webkit-backdrop-filter: blur(16px) saturate(170%);
}
.st-logo { text-decoration: none; color: var(--ink); flex: none; }
.st-prog { list-style: none; margin: 0 auto; padding: 0; display: flex; gap: 6px; }
.st-prog li {
  display: flex; align-items: center; gap: 8px; padding: 5px 12px 5px 5px; border-radius: 99px;
  font-size: 15.5px; font-weight: 550; color: var(--fade); transition: color .3s, background .3s;
}
.st-prog li b {
  width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
  font: 600 11px "Geist Mono", ui-monospace, monospace; background: var(--wash); color: var(--fade);
  transition: background .3s, color .3s;
}
.st-prog li.on { color: var(--ink); background: var(--wash); }
.st-prog li.on b { background: var(--b); color: #fff; }
.st-prog li.done { color: var(--mut); }
.st-prog li.done b { background: var(--ink); color: #fff; }
.st-signin { font-size: 16px; font-weight: 550; color: var(--mut); text-decoration: none; flex: none; }
.st-signin:hover { color: var(--ink); }
.st-bar { position: absolute; left: 0; bottom: -1px; height: 2px; background: var(--b); transition: width .6s var(--ease); }

/* body: form on the left, the business's own page on the right */
.st-body { display: grid; grid-template-columns: 1fr; min-height: calc(100vh - 63px); }
@media (min-width: 960px) { .st-body { grid-template-columns: 1.1fr 1fr; } }

.st-form { padding: clamp(36px, 6vw, 72px) clamp(18px, 5vw, 64px) 64px; max-width: 640px; width: 100%; justify-self: end; animation: stIn .6s var(--ease) both; }
.st-kick { display: block; font-size: 16px; font-weight: 600; letter-spacing: -.01em; color: var(--b); margin-bottom: 16px; }
.st-form h1 { font-weight: 620; font-size: clamp(52px, 6vw, 84px); line-height: .9; letter-spacing: -.04em; margin: 0 0 0 -.04em; text-wrap: balance; }
.st-form h1 span { color: var(--fade); }
.st-lede { font-size: 19px; letter-spacing: -.01em; color: var(--mut); line-height: 1.45; margin: 22px 0 34px; max-width: 46ch; }

.st-form label { display: block; font-size: 16px; font-weight: 600; margin-bottom: 22px; color: var(--ink); letter-spacing: -.005em; }
.st-form label span { color: var(--fade); font-weight: 450; margin-inline-start: 6px; }
.st-form input:not([type]), .st-form input[type=text], .st-form input[type=time] {
  width: 100%; margin-top: 8px; height: 48px; border: 1px solid var(--line); border-radius: 12px;
  padding: 0 14px; font-weight: 400; font-size: 16px; font-family: inherit; background: #fff; color: var(--ink);
  transition: border-color .2s, box-shadow .2s;
}
.st-form input::placeholder { color: #8F8F8F; }
.st-form input:hover { border-color: #CCCCCC; }
.st-form input:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.st-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 560px) { .st-two { grid-template-columns: 1fr; } }

.st-sectors { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.st-sectors button {
  background: #fff; border: 1px solid var(--line); border-radius: 99px; padding: 11px 16px;
  font-weight: 550; font-size: 16px; font-family: inherit; color: var(--mut); cursor: pointer;
  transition: transform .4s var(--spring), border-color .2s, background .2s, color .2s;
}
.st-sectors button:hover { border-color: var(--ink); color: var(--ink); transform: translateY(-1px); }
.st-sectors button.on { background: var(--ink); border-color: var(--ink); color: #fff; }

.st-colors { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; align-items: center; }
.st-colors button {
  width: 42px; height: 42px; border-radius: 50%; border: 0; cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); transition: transform .4s var(--spring), box-shadow .2s;
}
.st-colors button:hover { transform: translateY(-2px); }
.st-colors button.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--ink); transform: scale(1.05); }
/* Any other colour: a wheel, so it does not read as one more swatch. */
.st-colors input[type=color] { width: 42px; height: 42px; padding: 0; border: 0; border-radius: 50%; cursor: pointer; appearance: none; -webkit-appearance: none; background: conic-gradient(#F5554A, #FFC629, #35B56A, #2F9BD6, #8A55E0, #F06FA8, #F5554A); }
.st-colors input[type=color]::-webkit-color-swatch-wrapper { padding: 0; } .st-colors input[type=color]::-webkit-color-swatch { opacity: 0; } .st-colors input[type=color]::-moz-color-swatch { opacity: 0; }

.st-svc { margin-bottom: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 16px; background: var(--wash); }
.st-svc-row { display: flex; gap: 8px; margin-bottom: 8px; }
.st-svc input { margin-top: 0 !important; }
.st-svc input.sm { width: 96px; flex: none; }
.st-svc input.xs { width: 78px; flex: none; }
.st-x {
  background: #fff; border: 1px solid var(--line); border-radius: 12px; width: 48px; flex: none;
  font-size: 20px; color: var(--fade); cursor: pointer; font-family: inherit; transition: color .2s, border-color .2s;
}
.st-x:hover { border-color: #D93A2B; color: #D93A2B; }
.st-add {
  background: none; border: 1px dashed #CCCCCC; border-radius: 14px; width: 100%; padding: 14px;
  font-weight: 600; font-size: 16px; font-family: inherit; color: var(--mut); cursor: pointer; transition: color .2s, border-color .2s, background .2s;
}
.st-add:hover { border-color: var(--b); color: var(--b); background: var(--tint); }

.st-day { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.st-day:first-of-type { border-top: 1px solid var(--line); }
.st-toggle { display: flex !important; align-items: center; gap: 12px; margin: 0 !important; cursor: pointer; font-weight: 600 !important; }
.st-toggle span { color: var(--ink) !important; margin: 0 !important; font-weight: 600 !important; }
.st-toggle input {
  appearance: none; -webkit-appearance: none; width: 36px; height: 22px; border-radius: 99px; background: #D4D4D4;
  position: relative; cursor: pointer; margin: 0 !important; transition: background .25s; flex: none;
}
.st-toggle input::after {
  content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .4s var(--spring);
}
.st-toggle input:checked { background: var(--ink); }
.st-toggle input:checked::after { transform: translateX(14px); }
.st-times { display: flex; align-items: center; gap: 8px; }
.st-times input { width: 112px !important; margin: 0 !important; height: 40px !important; padding: 0 10px !important; font-size: 16px !important; font-variant-numeric: tabular-nums; }
.st-times em { font-style: normal; color: var(--fade); font-size: 15px; }
@media (max-width: 480px) { .st-day { gap: 8px; } .st-times { gap: 5px; } .st-times input { width: 90px !important; padding: 0 5px !important; font-size: 15px !important; } .st-toggle { font-size: 15.5px; letter-spacing: -.02em; } }
.st-closed { font-size: 16px; color: var(--fade); }

.st-err { color: #D93A2B; background: #FDECEA; font-size: 16px; margin-top: 18px; padding: 10px 14px; border-radius: 12px; }

/* Google sign-in option on step 1, and the signed-in banner it becomes */
.st-google-wrap { margin-bottom: 26px; }
.st-google {
  width: 100%; height: 50px; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  background: #fff; border: 1px solid var(--line); border-radius: 99px; cursor: pointer;
  font-weight: 600; font-size: 15px; font-family: inherit; color: var(--ink); letter-spacing: -.01em;
  transition: transform .45s var(--spring), border-color .2s, box-shadow .2s;
}
.st-google:hover { transform: translateY(-1px); border-color: #CCCCCC; box-shadow: 0 8px 20px -12px rgba(0,0,0,.4); }
.st-google .g svg { display: block; }
.st-or { position: relative; text-align: center; margin: 20px 0 2px; }
.st-or::before { content: ""; position: absolute; top: 50%; left: 0; right: 0; height: 1px; background: var(--line); }
.st-or span { position: relative; background: #fff; padding: 0 12px; font-size: 15px; color: var(--fade); }
.st-signed {
  display: flex; align-items: center; gap: 10px; margin-bottom: 26px; padding: 12px 14px;
  background: var(--tint); border: 1px solid color-mix(in oklab, var(--b) 25%, #fff); border-radius: 12px;
  font-size: 16px; color: var(--ink); line-height: 1.45;
}
.st-signed svg { color: var(--b); flex: none; }
.st-signed b { font-weight: 650; }
.st-form input.locked { background: var(--wash); color: var(--mut); cursor: default; }

/* consent + terms on the final step */
.st-consent { display: flex !important; align-items: flex-start; gap: 11px; margin: 28px 0 14px !important; font-weight: 450 !important; cursor: pointer; }
.st-consent input { appearance: none; -webkit-appearance: none; width: 20px; height: 20px; flex: none; margin: 1px 0 0 !important; border: 1px solid #CCCCCC; border-radius: 6px; background: #fff; cursor: pointer; transition: background .2s, border-color .2s; }
.st-consent input:checked { background: var(--b); border-color: var(--b); }
.st-consent input:checked::after { content: "✓"; display: grid; place-items: center; color: #fff; font-size: 15px; height: 100%; }
.st-consent span { font-size: 16px; color: var(--mut); line-height: 1.5; }
.st-legal { font-size: 15px; color: var(--fade); line-height: 1.5; margin: 0 0 2px; }
.st-legal a { color: var(--mut); text-decoration: underline; }
.st-legal a:hover { color: var(--ink); }
.st-nav { display: flex; gap: 10px; margin-top: 36px; padding-top: 24px; border-top: 1px solid var(--line); }
.st-btn {
  height: 50px; padding: 0 26px; border-radius: 99px; border: 1px solid transparent;
  background: var(--ink); color: #fff; font-weight: 600; font-size: 15.5px; font-family: inherit; letter-spacing: -.01em;
  cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -12px rgba(0,0,0,.7);
  transition: transform .45s var(--spring), background .3s, opacity .2s;
}
.st-btn:hover:not(:disabled) { transform: translateY(-2px); background: #2A2A2A; }
.st-btn:active:not(:disabled) { transform: scale(.97); transition-duration: .1s; }
.st-btn:disabled { opacity: .3; cursor: default; box-shadow: none; }
.st-btn.ghost { background: #fff; color: var(--ink); border-color: var(--line); box-shadow: none; }
.st-btn.ghost:hover:not(:disabled) { background: #fff; border-color: var(--ink); }

/* preview stage */
.st-preview {
  /* The whole half is the colour they picked, so choosing one is felt. */
  position: relative; overflow: clip; border-left: 1px solid var(--line); padding: clamp(28px, 4vw, 64px) clamp(20px, 4vw, 48px);
  background: var(--c); color: var(--on); transition: background .5s var(--ease), color .3s;
}
.st-pv-man { position: absolute; height: 900px; width: auto; top: 200px; right: -90px; color: var(--deep); transition: color .5s var(--ease); }
.st-pv-wrap { position: sticky; top: 100px; max-width: 440px; }
.st-pv-label { display: flex; align-items: center; gap: 9px; font-size: 17px; font-weight: 500; margin-bottom: 16px; }
.st-pv-label i { width: 9px; height: 9px; border-radius: 50%; background: currentColor; animation: stPulse 2s infinite; }
.st-pv { background: #fff; color: var(--ink); border-radius: 26px; overflow: hidden; box-shadow: 0 30px 60px -28px rgba(0,0,0,.5); }
.st-pv-top { display: flex; align-items: center; gap: 12px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.st-field { margin-bottom: 26px; }
.st-flabel { display: block; font-size: 16px; font-weight: 600; margin-bottom: 10px; letter-spacing: -.005em; }
.st-pv-top .af-simple { box-shadow: 0 0 0 2px rgba(255,255,255,.35); }
.st-pv-mark { width: 40px; height: 40px; border-radius: 12px; background: rgba(255,255,255,.2); display: grid; place-items: center; font-size: 18px; font-weight: 650; flex: none; }
.st-pv-name { font-weight: 600; font-size: 19px; letter-spacing: -.02em; }
.st-pv-sub { font-size: 15px; color: var(--mut); display: flex; align-items: center; gap: 6px; margin-top: 2px; }
.st-pv-sub i { width: 7px; height: 7px; border-radius: 50%; background: #1DB45A; display: inline-block; }
.st-pv-log { padding: 18px; display: flex; flex-direction: column; gap: 8px; min-height: 260px; }
.st-pv-pair { display: flex; flex-direction: column; gap: 8px; }
.st-pv-b { max-width: 86%; padding: 10px 14px; font-size: 16.5px; line-height: 1.42; border-radius: 18px; animation: stPop .55s var(--spring) both; }
.st-pv-b.a { align-self: flex-start; background: var(--wash); border-bottom-left-radius: 5px; }
.st-pv-b.c { align-self: flex-end; background: var(--c); color: var(--on); border-bottom-right-radius: 5px; margin-top: 6px; transform-origin: bottom right; transition: background .4s var(--ease); }
.st-pv-pair .st-pv-b.a { animation-delay: .35s; }
.st-pv-note { font-size: 17px; margin: 20px 0 0; line-height: 1.45; }

/* done */
.st-done { position: relative; z-index: 1; max-width: 640px; margin: 0 auto; padding: clamp(56px, 10vh, 110px) 20px 40px; color: var(--on); animation: stIn .7s var(--ease) both; }
.st-donelede { font-size: 20px; line-height: 1.45; margin: 20px 0 30px; max-width: 34ch; }
.st-donecard { background: #fff; color: var(--ink); border-radius: 28px; padding: clamp(18px, 4vw, 28px); box-shadow: 0 30px 60px -28px rgba(0,0,0,.5); }
.st-done h1 { font-weight: 600; font-size: clamp(64px, 13vw, 128px); line-height: .86; letter-spacing: -.05em; margin: 0 0 0 -.04em; }
.st-linkbox { display: flex; gap: 8px; align-items: center; background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 6px 6px 6px 16px; margin: 0 0 14px; }
.st-linkbox code { flex: 1; font: 13px "Geist Mono", ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mut); }
.st-linkbox button { height: 38px; background: var(--ink); color: #fff; border: 0; border-radius: 99px; padding: 0 16px; font-weight: 600; font-size: 16px; font-family: inherit; cursor: pointer; transition: background .2s; }
.st-linkbox button:hover { background: #2A2A2A; }
.st-keys { background: var(--wash); border-radius: 16px; padding: 18px 18px 16px; }
.st-keys > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.st-keys span { font-size:15.5px;font-weight:550; color: var(--mut); }
.st-keys code { font: 600 17px "Geist Mono", ui-monospace, monospace; background: #fff; padding: 8px 14px; border-radius: 10px; letter-spacing: .06em; box-shadow: 0 0 0 1px var(--line); }
.st-keys p { font-size: 15.5px; color: var(--mut); margin: 12px 0 0; line-height: 1.5; }
.st-doneacts { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }

@keyframes stIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes stPop { from { opacity: 0; transform: translateY(10px) scale(.94); } to { opacity: 1; transform: none; } }
@keyframes stPulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }

@media (max-width: 760px) {
  .st-head { gap: 12px; flex-wrap: wrap; }
  .st-prog { order: 3; width: 100%; margin: 0; overflow-x: auto; }
  .st-prog li span { display: none; }
  .st-prog li.on span { display: inline; }
  .st-signin { margin-left: auto; }
}
@media (max-width: 959px) {
  .st-form { justify-self: stretch; max-width: none; }
  .st-preview { border-left: 0; border-top: 1px solid var(--line); }
}
`;
