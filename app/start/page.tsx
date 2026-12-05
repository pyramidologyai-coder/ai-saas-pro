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

type Sector = { sector_id: string; label: string; agent_default: string };
type Service = { name: string; price: string; minutes: string; description: string };
type Hours = Record<string, [string, string] | null>;

const DAYS: [string, string][] = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
];

// The first swatch is the default. Strong, distinct hues: a business picks one
// and it has to hold up as a header, a button and a chat bubble.
const COLORS = ["#3A2EFF", "#0B0B14", "#0E7C66", "#C2410C", "#BE185D", "#7C3AED", "#0F5FA8", "#A16207"];

export default function Start() {
  const [step, setStep] = useState(0);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ slug: string; access_code: string; agent: string } | null>(null);

  const [name, setName] = useState("");
  const [sector, setSector] = useState("clinic");
  const [agent, setAgent] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [tagline, setTagline] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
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
        }),
      });
      const r = await res.json();
      if (r.ok) setDone(r);
      else if (r.reason === "name_required") setErr("Please give your business a name.");
      else if (r.reason === "too_many") setErr("That's a few businesses from one place today. Try again tomorrow.");
      else setErr(r.detail ?? r.reason ?? "Something went wrong. Try again in a moment.");
    } catch {
      setErr("Couldn't reach the server. Check your connection.");
    } finally { setBusy(false); }
  }

  // ── success ──────────────────────────────────────────────────────────────
  if (done) {
    const url = typeof window !== "undefined"
      ? `${window.location.origin}/demo/${done.slug}` : `/demo/${done.slug}`;
    return (
      <div className="st" style={{ "--c": color } as React.CSSProperties}>
        <div className="st-done">
          <div className="st-tick" aria-hidden>✓</div>
          <span className="st-kick">You&apos;re live</span>
          <h1>{agentName} is live.</h1>
          <p className="st-lede">
            Your receptionist is answering now. Put this link on your website,
            your Instagram bio, or send it to a customer.
          </p>

          <div className="st-linkbox">
            <code>{url}</code>
            <button onClick={() => navigator.clipboard?.writeText(url)}>Copy</button>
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
            <a className="st-btn ghost" href="/login">Go to your dashboard</a>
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
    <div className="st" style={{ "--c": color } as React.CSSProperties}>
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
              <h1>Tell us about your business.</h1>
              <p className="st-lede">This is what your customers will see.</p>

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
                <label>Your email <span>optional</span>
                  <input value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" />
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
              <h1>Make it yours.</h1>
              <p className="st-lede">
                Your customers should never see our name. Only yours.
              </p>

              <label>What should your receptionist be called?
                <input value={agent} onChange={e => setAgent(e.target.value)}
                       placeholder={chosen?.agent_default ?? "Nadia"} autoFocus />
              </label>

              <label>Your brand colour
                <div className="st-colors">
                  {COLORS.map(c => (
                    <button key={c} type="button" style={{ background: c }}
                            className={c === color ? "on" : ""}
                            onClick={() => setColor(c)} aria-label={c} />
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
              <h1>What do you offer?</h1>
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
              <h1>When are you open?</h1>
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
          <div className="st-pv-wrap">
          <div className="st-pv-label"><i />Live preview</div>
          <div className="st-pv">
            <div className="st-pv-top">
              <span className="st-pv-mark">{(name || "?").charAt(0).toUpperCase()}</span>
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
 * Automology's own chrome is black, white and Ultramarine. Only the preview on
 * the right wears the business's colour (--c), so the owner can see exactly
 * what will be theirs and what is ours.
 */
.st {
  --ink: #0B0B14; --mut: #55556A; --fade: #9C9CB0; --line: #E6E6EE; --wash: #F5F5F9;
  --b: #3A2EFF; --tint: #ECEBFF;
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  min-height: 100vh; background: #fff; color: var(--ink);
  font-family: "Bricolage Grotesque", system-ui, sans-serif;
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
  font-size: 13.5px; font-weight: 550; color: var(--fade); transition: color .3s, background .3s;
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
.st-signin { font-size: 14px; font-weight: 550; color: var(--mut); text-decoration: none; flex: none; }
.st-signin:hover { color: var(--ink); }
.st-bar { position: absolute; left: 0; bottom: -1px; height: 2px; background: var(--b); transition: width .6s var(--ease); }

/* body: form on the left, the business's own page on the right */
.st-body { display: grid; grid-template-columns: 1fr; min-height: calc(100vh - 63px); }
@media (min-width: 960px) { .st-body { grid-template-columns: 1.1fr 1fr; } }

.st-form { padding: clamp(36px, 6vw, 72px) clamp(18px, 5vw, 64px) 64px; max-width: 640px; width: 100%; justify-self: end; animation: stIn .6s var(--ease) both; }
.st-kick { display: block; font: 500 11px "Geist Mono", ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--b); margin-bottom: 14px; }
.st-form h1 { font-weight: 780; font-size: clamp(34px, 4.4vw, 52px); line-height: .98; letter-spacing: -.045em; margin: 0; text-wrap: balance; }
.st-lede { font-size: 16.5px; color: var(--mut); line-height: 1.55; margin: 14px 0 34px; max-width: 46ch; }

.st-form label { display: block; font-size: 14px; font-weight: 600; margin-bottom: 22px; color: var(--ink); letter-spacing: -.005em; }
.st-form label span { color: var(--fade); font-weight: 450; margin-inline-start: 6px; }
.st-form input:not([type]), .st-form input[type=text], .st-form input[type=time] {
  width: 100%; margin-top: 8px; height: 48px; border: 1px solid var(--line); border-radius: 12px;
  padding: 0 14px; font: 400 16px inherit; font-family: inherit; background: #fff; color: var(--ink);
  transition: border-color .2s, box-shadow .2s;
}
.st-form input::placeholder { color: #B4B4C4; }
.st-form input:hover { border-color: #CFCFDB; }
.st-form input:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.st-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 560px) { .st-two { grid-template-columns: 1fr; } }

.st-sectors { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.st-sectors button {
  background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 11px 16px;
  font: 550 14px inherit; font-family: inherit; color: var(--mut); cursor: pointer;
  transition: transform .4s var(--spring), border-color .2s, background .2s, color .2s;
}
.st-sectors button:hover { border-color: var(--ink); color: var(--ink); transform: translateY(-1px); }
.st-sectors button.on { background: var(--ink); border-color: var(--ink); color: #fff; }

.st-colors { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; align-items: center; }
.st-colors button {
  width: 38px; height: 38px; border-radius: 12px; border: 0; cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); transition: transform .4s var(--spring), box-shadow .2s;
}
.st-colors button:hover { transform: translateY(-2px); }
.st-colors button.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--ink); transform: scale(1.05); }
.st-colors input[type=color] { width: 50px; height: 38px; padding: 3px; border: 1px solid var(--line); border-radius: 12px; background: #fff; cursor: pointer; }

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
  background: none; border: 1px dashed #CFCFDB; border-radius: 14px; width: 100%; padding: 14px;
  font: 600 14px inherit; font-family: inherit; color: var(--mut); cursor: pointer; transition: color .2s, border-color .2s, background .2s;
}
.st-add:hover { border-color: var(--b); color: var(--b); background: var(--tint); }

.st-day { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.st-day:first-of-type { border-top: 1px solid var(--line); }
.st-toggle { display: flex !important; align-items: center; gap: 12px; margin: 0 !important; cursor: pointer; font-weight: 600 !important; }
.st-toggle span { color: var(--ink) !important; margin: 0 !important; font-weight: 600 !important; }
.st-toggle input {
  appearance: none; -webkit-appearance: none; width: 36px; height: 22px; border-radius: 99px; background: #DCDCE6;
  position: relative; cursor: pointer; margin: 0 !important; transition: background .25s; flex: none;
}
.st-toggle input::after {
  content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .4s var(--spring);
}
.st-toggle input:checked { background: var(--ink); }
.st-toggle input:checked::after { transform: translateX(14px); }
.st-times { display: flex; align-items: center; gap: 8px; }
.st-times input { width: 112px !important; margin: 0 !important; height: 40px !important; padding: 0 10px !important; font-size: 14px !important; font-variant-numeric: tabular-nums; }
.st-times em { font-style: normal; color: var(--fade); font-size: 13px; }
.st-closed { font-size: 14px; color: var(--fade); }

.st-err { color: #D93A2B; background: #FDECEA; font-size: 14px; margin-top: 18px; padding: 10px 14px; border-radius: 12px; }
.st-nav { display: flex; gap: 10px; margin-top: 36px; padding-top: 24px; border-top: 1px solid var(--line); }
.st-btn {
  height: 50px; padding: 0 26px; border-radius: 12px; border: 1px solid transparent;
  background: var(--ink); color: #fff; font: 600 15.5px inherit; font-family: inherit; letter-spacing: -.01em;
  cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -12px rgba(11,11,20,.7);
  transition: transform .45s var(--spring), background .3s, opacity .2s;
}
.st-btn:hover:not(:disabled) { transform: translateY(-2px); background: var(--b); }
.st-btn:active:not(:disabled) { transform: scale(.97); transition-duration: .1s; }
.st-btn:disabled { opacity: .3; cursor: default; box-shadow: none; }
.st-btn.ghost { background: #fff; color: var(--ink); border-color: var(--line); box-shadow: none; }
.st-btn.ghost:hover:not(:disabled) { background: #fff; border-color: var(--ink); }

/* preview stage */
.st-preview {
  position: relative; padding: clamp(28px, 5vw, 72px) clamp(18px, 4vw, 56px);
  background: radial-gradient(circle at 1px 1px, rgba(11,11,20,.12) 1px, transparent 1.5px) 0 0/20px 20px, var(--wash);
  border-left: 1px solid var(--line);
}
.st-pv-wrap { position: sticky; top: 100px; max-width: 440px; }
.st-pv-label { display: flex; align-items: center; gap: 8px; font: 500 11px "Geist Mono", ui-monospace, monospace; text-transform: uppercase; letter-spacing: .08em; color: var(--mut); margin-bottom: 14px; }
.st-pv-label i { width: 7px; height: 7px; border-radius: 50%; background: #1DB45A; animation: stPulse 2s infinite; }
.st-pv {
  background: #fff; border-radius: 22px; overflow: hidden;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 40px 70px -30px rgba(11,11,20,.4), 0 14px 28px -14px rgba(11,11,20,.18);
}
.st-pv-top { display: flex; align-items: center; gap: 12px; padding: 16px 18px; background: var(--c); color: #fff; transition: background .4s var(--ease); }
.st-pv-mark { width: 40px; height: 40px; border-radius: 12px; background: rgba(255,255,255,.2); display: grid; place-items: center; font-size: 18px; font-weight: 760; flex: none; }
.st-pv-name { font-weight: 700; font-size: 16px; letter-spacing: -.02em; }
.st-pv-sub { font-size: 12px; opacity: .85; display: flex; align-items: center; gap: 6px; margin-top: 2px; }
.st-pv-sub i { width: 7px; height: 7px; border-radius: 50%; background: #6FF0A8; display: inline-block; }
.st-pv-log { padding: 18px; display: flex; flex-direction: column; gap: 8px; min-height: 260px; }
.st-pv-pair { display: flex; flex-direction: column; gap: 8px; }
.st-pv-b { max-width: 86%; padding: 10px 14px; font-size: 14.5px; line-height: 1.42; border-radius: 18px; animation: stPop .55s var(--spring) both; }
.st-pv-b.a { align-self: flex-start; background: var(--wash); border-bottom-left-radius: 5px; }
.st-pv-b.c { align-self: flex-end; background: var(--c); color: #fff; border-bottom-right-radius: 5px; margin-top: 6px; transform-origin: bottom right; transition: background .4s var(--ease); }
.st-pv-pair .st-pv-b.a { animation-delay: .35s; }
.st-pv-note { font-size: 13.5px; color: var(--mut); margin-top: 18px; line-height: 1.55; }

/* done */
.st-done { max-width: 600px; margin: 0 auto; padding: clamp(56px, 10vw, 110px) 24px; animation: stIn .7s var(--ease) both; }
.st-tick {
  width: 64px; height: 64px; border-radius: 20px; background: var(--c); color: #fff;
  display: grid; place-items: center; font-size: 28px; margin-bottom: 28px; animation: stPop .7s var(--spring) both;
  box-shadow: 0 18px 40px -14px color-mix(in oklab, var(--c) 70%, transparent);
}
.st-done h1 { font-weight: 780; font-size: clamp(40px, 6vw, 64px); line-height: .95; letter-spacing: -.05em; margin: 0; }
.st-linkbox { display: flex; gap: 8px; align-items: center; background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 6px 6px 6px 16px; margin: 0 0 14px; }
.st-linkbox code { flex: 1; font: 13px "Geist Mono", ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mut); }
.st-linkbox button { height: 38px; background: var(--ink); color: #fff; border: 0; border-radius: 10px; padding: 0 16px; font: 600 14px inherit; font-family: inherit; cursor: pointer; transition: background .2s; }
.st-linkbox button:hover { background: var(--b); }
.st-keys { background: var(--wash); border-radius: 16px; padding: 18px 18px 16px; }
.st-keys > div { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.st-keys span { font: 500 11px "Geist Mono", ui-monospace, monospace; color: var(--mut); text-transform: uppercase; letter-spacing: .08em; }
.st-keys code { font: 600 17px "Geist Mono", ui-monospace, monospace; background: #fff; padding: 8px 14px; border-radius: 10px; letter-spacing: .06em; box-shadow: 0 0 0 1px var(--line); }
.st-keys p { font-size: 13.5px; color: var(--mut); margin: 12px 0 0; line-height: 1.5; }
.st-doneacts { display: flex; gap: 10px; margin-top: 28px; flex-wrap: wrap; }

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
