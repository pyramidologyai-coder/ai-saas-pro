"use client";

/**
 * Automology's own page. Not a tenant's page — this is the product.
 *
 * Direction: the receptionist is a person, so the page is built around a face
 * and a conversation. Nadia's portrait sits beside a live exchange and changes
 * expression with it: listening while the customer writes, thinking while she
 * replies, pleased when the booking lands. Heavy, tight Bricolage Grotesque in
 * black on white, one Ultramarine accent, thin rules dividing the sections.
 *
 * The expression sheets in /public/agents hold three faces side by side
 * (listening, thinking, pleased), so one image serves all three moods: the
 * frame shows a third of it by background position.
 */

import { useState, useEffect, useRef } from "react";
import { photoToDataUrl, type Figure, type Trade } from "@/lib/looks";
import { Guide, PerchButton, StepWalker, GUIDE_CSS, type GuidePose } from "@/components/Guide";
import { supabaseBrowser } from "@/lib/supabase";

type Line = { role: "c" | "a" | "bk"; text: string };

const SCRIPT: Line[] = [
  { role: "c", text: "hi, how much for a full health screening?" },
  { role: "a", text: "The full screening is RM 380, about an hour. You'll need to fast for 10 hours beforehand. Shall I find you a slot?" },
  { role: "c", text: "tuesday afternoon if you have it" },
  { role: "a", text: "Tuesday 3pm is free. Can I take your name?" },
  { role: "c", text: "Ahmad" },
  { role: "bk", text: "" },
];

type Mood = "listen" | "think" | "pleased";
// Panel order in the expression sheet, left to right. The sheet is drawn at
// 312% rather than 300% so the white rules between panels fall outside the frame.
const MOOD_X: Record<Mood, string> = { listen: "1%", think: "50%", pleased: "99%" };

// figure and trade are how each one appears in the Simple look: dressed for
// the business, the same as a customer's own receptionist would be.
const CAST: { k: string; name: string; role: string; mkt: string; tint: string;
  figure: Figure; trade: Trade; say: string; desc: string; chips: string[] }[] = [
  { k: "nadia", name: "Nadia", role: "Receptionist", mkt: "Clinic", tint: "#0F5FA8", figure: "woman", trade: "clinic",
    say: "Your screening is Tuesday at 3pm. Please fast for 10 hours before.",
    desc: "Calm and exact. Quotes the price list, never gives medical advice, and sends chest pain straight to emergency services.",
    chips: ["Screenings", "Dental", "Physio"] },
  { k: "layla", name: "Layla", role: "Stylist", mkt: "Salon", tint: "#BE185D", figure: "woman", trade: "salon",
    say: "Saturday at 11 is free with me. Add a treatment with the cut?",
    desc: "Warm and confident. Suggests a treatment with the cut, and knows which stylist has Saturday free.",
    chips: ["Hair", "Nails", "Brows"] },
  { k: "marcus", name: "Marcus", role: "Coach", mkt: "Gym", tint: "#C2410C", figure: "man", trade: "fitness",
    say: "Trial class is free. Tomorrow 7am or 6pm?",
    desc: "Upbeat and direct. Books trial sessions, explains memberships, and follows up with members who stopped coming.",
    chips: ["Trials", "Memberships", "PT"] },
  { k: "luca", name: "Luca", role: "Host", mkt: "Restaurant", tint: "#0E7C66", figure: "man", trade: "kitchen",
    say: "A table for four at 8 tonight? Inside or on the terrace?",
    desc: "Welcoming and quick. Takes table bookings, answers menu questions, and always finds you a table.",
    chips: ["Tables", "Menus", "Events"] },
];

const LANGS: [string, string, string, "ltr" | "rtl"][] = [
  ["English", "How much for a full screening?", "It's RM 380 and takes about an hour.", "ltr"],
  ["Bahasa", "Berapa harga saringan penuh?", "RM 380, lebih kurang sejam.", "ltr"],
  ["中文", "全面体检多少钱？", "RM 380，大约一小时。", "ltr"],
  ["العربية", "كم سعر الفحص الشامل؟", "RM 380، حوالي ساعة.", "rtl"],
];

const PLANS = [
  { n: "Trial", p: "Free", d: "Everything, for 14 days.",
    f: ["Your own branded page", "Unlimited conversations", "Bookings and dashboard", "No card needed"], cta: "Start free", best: false },
  { n: "Standard", p: "RM 149", u: "/month", d: "For one location.",
    f: ["Everything in Trial", "Your own domain", "Priority replies", "Email support"], cta: "Start free", best: true },
  { n: "Multi", p: "RM 399", u: "/month", d: "For three or more locations.",
    f: ["Everything in Standard", "Up to 5 businesses", "One dashboard for all", "Onboarding call"], cta: "Talk to us", best: false },
];

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(m.matches);
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

function GoogleG() {
  return (
    <span className="g" aria-hidden>
      <svg viewBox="0 0 24 24">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
      </svg>
    </span>
  );
}

async function continueWithGoogle() {
  // The single Google entry point for the whole product. It is sign-up and
  // sign-in at once: /api/auth/google routes a brand-new account to /start and
  // an existing one straight to its dashboard. Starting it here means the
  // landing-page button no longer dumps a new visitor on the key-login screen.
  // The href="/login" stays as a no-JS fallback.
  try {
    const sb = supabaseBrowser();
    await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  } catch {
    window.location.href = "/login";
  }
}

function Mark() {
  return (
    <span className="mark" aria-hidden>
      <svg viewBox="0 0 16 16">
        <circle cx="8" cy="4" r="2.6" fill="#fff" />
        <path d="M8 7.5v4.5M8 12l-2.6 3M8 12l2.6 3M8 8.6l-3 2M8 8.6l3 2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/** The hero: Nadia's face beside the conversation she is having. */
function HeroDemo({ reduce }: { reduce: boolean }) {
  const [shown, setShown] = useState(2);
  const [typing, setTyping] = useState(false);
  const [mood, setMood] = useState<Mood>("listen");
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduce) { setShown(SCRIPT.length); setMood("pleased"); return; }
    if (shown >= SCRIPT.length) {
      setMood("pleased");
      const r = setTimeout(() => { setShown(0); setMood("listen"); }, 5200);
      return () => clearTimeout(r);
    }
    const next = SCRIPT[shown];
    if (next.role === "c") {
      setMood("listen");
      const t = setTimeout(() => setShown(s => s + 1), shown === 0 ? 900 : 1100);
      return () => clearTimeout(t);
    }
    setMood("think");
    setTyping(true);
    const t = setTimeout(() => { setTyping(false); setShown(s => s + 1); }, next.role === "bk" ? 1500 : 1300);
    return () => clearTimeout(t);
  }, [shown, reduce]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown, typing]);

  const visible = SCRIPT.slice(0, shown);
  return (
    <div className="stage">
      <div className="toast" aria-hidden>
        <i>✓</i>
        <div><b>New booking</b><span>Tue 3:00pm · Ahmad</span></div>
      </div>
      <div className="stage-in">
        <div className="face" aria-hidden>
          {(Object.keys(MOOD_X) as Mood[]).map(m => (
            <span key={m} className={`face-l ${mood === m ? "on" : ""}`}
              style={{ backgroundPosition: `${MOOD_X[m]} 44%` }} />
          ))}
          <span className="face-tag"><i className="live" />{mood === "think" ? "Typing…" : mood === "pleased" ? "Booked" : "Listening"}</span>
        </div>
        <div className="win" aria-label="Example conversation with Nadia">
          <div className="win-top">
            <span className="av" />
            <div className="who"><b>Nadia</b><small><i className="live" />Receptionist · Damai Family Clinic</small></div>
            <div className="lang" aria-hidden><span className="on">EN</span><span>BM</span><span>中</span><span>ع</span></div>
          </div>
          <div className="msgs" ref={logRef}>
            {visible.map((m, i) => m.role === "bk" ? (
              <div key={i} className="m bk">
                <div className="r"><span>Full health screening</span><b>RM 380</b></div>
                <div className="r"><span>Tuesday</span><b>3:00 pm</b></div>
                <div className="r"><span>Name</span><b>Ahmad</b></div>
                <div className="ok"><i>✓</i>Booked. See you then, Ahmad.</div>
              </div>
            ) : (
              <div key={i} className={`m ${m.role}`}>{m.text}</div>
            ))}
            {typing && <div className="typing"><i /><i /><i /></div>}
          </div>
          <div className="compose"><div>Message Nadia…</div><b aria-hidden>↑</b></div>
        </div>
      </div>
    </div>
  );
}

/**
 * The three looks side by side, for one receptionist, so nobody has to find a
 * switch to learn the choice exists. The third card lets a visitor try their
 * own photo: it is resized and shown in the browser only, never uploaded.
 */
function ThreeLooks() {
  const [mine, setMine] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="looks">
      <div className="look-card">
        <div className="look-pic"><img src="/agents/nadia-portrait.jpg" alt="Nadia, a realistic portrait" loading="lazy" /></div>
        <span className="n">1</span>
        <h3>Realistic</h3>
        <p>A professional portrait from our cast. Calm, friendly, never uncanny.</p>
      </div>
      <div className="look-card">
        <div className="look-pic simple" style={{ "--tint": "#0F5FA8" } as React.CSSProperties}>
          <span role="img" aria-label="Nadia as a simple drawn figure, with a stethoscope">
            <Guide pose="wave" color="#0F5FA8" figure="woman" trade="clinic" height={150} />
          </span>
        </div>
        <span className="n">2</span>
        <h3>Simple</h3>
        <p>A circle and five lines in your brand colour, man or woman, dressed for your trade. It reacts as your customer talks.</p>
      </div>
      <div className="look-card">
        <button type="button" className={`look-pic mine ${mine ? "has" : ""}`} onClick={() => fileRef.current?.click()}
                aria-label="Try it with your own photo">
          {mine
            ? <img src={mine} alt="Your photo as the receptionist" />
            : <span className="try">
                <svg viewBox="0 0 24 24" aria-hidden><path d="M12 16V5M7 10l5-5 5 5M5 19h14" /></svg>
                <b>Try it with your photo</b>
                <small>Stays on this screen. Nothing is uploaded.</small>
              </span>}
          {mine && <span className="bubble">Hi! I&apos;m on the front desk today. How can I help?</span>}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden
               onChange={async e => {
                 const f = e.target.files?.[0]; e.target.value = "";
                 if (f) { try { setMine(await photoToDataUrl(f, 480)); } catch { /* not an image */ } }
               }} />
        <span className="n">3</span>
        <h3>Your own photo</h3>
        <p>Your real front-desk person, so the face online is the face at the counter.</p>
      </div>
    </div>
  );
}

/** Four small loops that show the product doing its job. */
function FeatureDemos({ reduce }: { reduce: boolean }) {
  const [price, setPrice] = useState(0);
  const [handed, setHanded] = useState(true);
  const [lang, setLang] = useState(0);
  const [booked, setBooked] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const a = setInterval(() => setPrice(p => 1 - p), 3600);
    const b = setInterval(() => { setHanded(false); setTimeout(() => setHanded(true), 700); }, 4000);
    const c = setInterval(() => setLang(l => (l + 1) % LANGS.length), 3000);
    const d = setInterval(() => setBooked(n => n + 1), 4200);
    return () => { clearInterval(a); clearInterval(b); clearInterval(c); clearInterval(d); };
  }, [reduce]);

  const p = price ? "RM 350" : "RM 380";
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const times = ["10am", "12pm", "3pm", "5pm"];
  const taken = new Set(["0-0", "2-1", "3-2", "4-0", "1-3", "0-2"]);
  const [, q, a, dir] = LANGS[lang];

  return (
    <div className="feats">
      <div className="feat">
        <div className="demo"><div className="price">
          <div className="card"><span>Full health screening</span><b className={`pv ${price ? "flip" : ""}`}>{p}</b></div>
          <div className="m a">The full screening is <b className={price ? "hi" : ""}>{p}</b>, about an hour. Shall I find you a slot?</div>
        </div></div>
        <h3>Quotes your real prices. <span>Never makes one up.</span></h3>
        <p>It reads from your price list. Change a price in your dashboard and it quotes the new one on the next message.</p>
      </div>
      <div className="feat">
        <div className="demo"><div className="diary card">
          <span />
          {days.map(d => <span key={d} className="h">{d}</span>)}
          {times.map((t, r) => [
            <span key={t} className="t">{t}</span>,
            ...days.map((_, c) => {
              const k = `${c}-${r}`;
              if (k === "1-2") return <span key={`${k}-${booked}`} className="s new">Ahmad</span>;
              return <span key={k} className={`s ${taken.has(k) ? "x" : ""}`} />;
            }),
          ])}
        </div></div>
        <h3>Books into your diary. <span>Refuses double bookings.</span></h3>
        <p>It checks your opening hours, refuses double bookings, and writes the appointment down. You confirm or cancel with one tap.</p>
      </div>
      <div className="feat">
        <div className="demo"><div className="hand">
          <div className="m c">I was charged twice, I want a refund</div>
          <div className="m a">I&apos;m sorry about that. I&apos;ve passed this to the clinic manager, who will message you today.</div>
          <div className={`chip ${handed ? "" : "off"}`}><i />Handed to you · refund request</div>
        </div></div>
        <h3>Knows when to stop. <span>Hands over, never guesses.</span></h3>
        <p>Complaints, refunds, anything it isn&apos;t allowed to decide. It passes them to you instead of guessing.</p>
      </div>
      <div className="feat">
        <div className="demo"><div className="langs">
          <div className="row">{LANGS.map(([n], i) => <span key={n} className={i === lang ? "on" : ""}>{n}</span>)}</div>
          <div key={`q${lang}`} className="m c fade-in" dir={dir}>{q}</div>
          <div key={`a${lang}`} className="m a fade-in" dir={dir}>{a}</div>
        </div></div>
        <h3>Speaks your customers&apos; language. <span>Replies in theirs.</span></h3>
        <p>English, Bahasa Melayu, Chinese and Arabic. It replies in whatever the customer writes in.</p>
      </div>
    </div>
  );
}

/**
 * One of the cast as a simple figure. Each has its own gesture rather than all
 * four waving in unison, which read as a loop rather than four people. They
 * greet when Simple is chosen, then stay mostly still, with one of them doing
 * something small every few seconds so the row never looks frozen or busy.
 */
const CAST_MOVES: GuidePose[] = ["wave", "hop", "point", "cheer"];

function CastFigure({ tint, i, on, figure, trade }: { tint: string; i: number; on: boolean; figure: Figure; trade: Trade }) {
  const [pose, setPose] = useState<GuidePose>("idle");
  useEffect(() => {
    if (!on) { setPose("idle"); return; }
    const t: number[] = [];
    const move = CAST_MOVES[i % CAST_MOVES.length];
    const act = (at: number) => {
      t.push(window.setTimeout(() => setPose(move), at));
      t.push(window.setTimeout(() => setPose("idle"), at + 1700));
    };
    act(150 + i * 260);
    // Turns come round once every four ticks, so only one moves at a time.
    const id = window.setInterval(() => act(i * 2300), 9200);
    return () => { t.forEach(clearTimeout); clearInterval(id); };
  }, [on, i]);
  return <Guide pose={pose} color={tint} figure={figure} trade={trade} className="fig" />;
}

export default function Landing() {
  const reduce = usePrefersReducedMotion();
  const [look, setLook] = useState<"real" | "line" | "own">("real");

  return (
    <div className="al">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />

      <div className="wrap">
        <nav className="top">
          <a className="logo" href="/"><Mark />Automology</a>
          <div className="links">
            <a href="#cast">Receptionists</a>
            <a href="#how">How it works</a>
            <a href="#does">What it does</a>
            <a href="#pricing">Pricing</a>
          </div>
          <div className="nav-cta">
            <a className="btn ghost sm" href="/login">Log in</a>
            <a className="btn pri sm" href="/start">Start free</a>
          </div>
        </nav>

        <header className="hero">
          <div className="hero-copy">
            <span className="eyebrow"><b>AI receptionist</b>Live in about two minutes</span>
            <h1>
              <span className="w ink">Nobody should lose a customer</span>{" "}
              <span className="w" style={{ animationDelay: ".12s" }}>to an unanswered message.</span>
            </h1>
            <p>Your receptionist answers every message on your website, Instagram and WhatsApp, quotes your real prices and books straight into your diary. At 2am, on Sundays, in four languages.</p>
            <div className="ctas">
              <PerchButton className="btn pri" href="/login" onGo={continueWithGoogle} say="Start here"><GoogleG />Continue with Google</PerchButton>
              <a className="btn sec" href="/demo/damai-clinic">Try a live one →</a>
            </div>
            <span className="fine">No card. Live in about two minutes.</span>
            <div className="facts">
              <div><b>24/7</b><span>always answering</span></div>
              <div><b>4</b><span>languages, incl. Arabic</span></div>
              <div><b>RM 0</b><span>for the first 14 days</span></div>
            </div>
          </div>
          <HeroDemo reduce={reduce} />
        </header>

        <section className="sec" id="cast">
          <div className="sec-head">
            <span className="lbl">The receptionists</span>
            <h2>One receptionist, <span>dressed for your business.</span></h2>
            <p>Every business gets its own receptionist with a name, a face and a manner that fits. You choose the look: a realistic portrait, a simple figure in your colours, or a photo of your own front-desk person.</p>
          </div>
          <ThreeLooks />
          <div className="cast-bar">
            <span className="lbl">The whole cast, in each look</span>
            <div className="seg" role="group" aria-label="Receptionist look">
              <button type="button" aria-pressed={look === "real"} onClick={() => setLook("real")}>Realistic</button>
              <button type="button" aria-pressed={look === "line"} onClick={() => setLook("line")}>Simple</button>
              <button type="button" aria-pressed={look === "own"} onClick={() => setLook("own")}>Your photo</button>
            </div>
          </div>
          <div className={`cast ${look}`}>
            {CAST.map(c => (
              <article key={c.k} className="who-card" tabIndex={0}>
                <div className="frame" style={{ "--tint": c.tint } as React.CSSProperties}>
                  <span className="tag">{c.mkt}</span>
                  <div className="say">{c.say}</div>
                  <img className="photo" src={`/agents/${c.k}-portrait.jpg`} alt={`${c.name}, ${c.role.toLowerCase()}`} loading="lazy" />
                  <CastFigure tint={c.tint} i={CAST.indexOf(c)} on={look === "line"} figure={c.figure} trade={c.trade} />
                  <div className="ownph" aria-hidden>
                    <svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg>
                    <b>Your front-desk person</b>
                    <span>Upload a photo of someone who works there</span>
                  </div>
                </div>
                <h3>{c.name} <span>{c.role}</span></h3>
                <p>{c.desc}</p>
                <div className="chips">{c.chips.map(t => <span key={t}>{t}</span>)}</div>
              </article>
            ))}
          </div>
        </section>

        <section className="sec" id="how">
          <div className="sec-head">
            <span className="lbl">How it works</span>
            <h2>Three steps. <span>About two minutes.</span></h2>
          </div>
          <div className="steps">
            {[
              ["Tell us about your business", "Name, services, prices, opening hours. Two minutes, one form."],
              ["We build your receptionist", "Your brand colour, your receptionist's name and face, your rules. Nothing says Automology."],
              ["Share your link", "Put it on your website, your Instagram bio, your WhatsApp. It starts answering."],
            ].map(([h, p], i) => (
              <div key={h} className="step"><span className="n">Step {i + 1}</span><h3>{h}</h3><p>{p}</p></div>
            ))}
            <StepWalker stops={3} />
          </div>
        </section>

        <section className="sec" id="does">
          <div className="sec-head">
            <span className="lbl">What it actually does</span>
            <h2>A receptionist that knows <span>your prices, your diary and its limits.</span></h2>
          </div>
          <FeatureDemos reduce={reduce} />
        </section>

        <section className="sec" id="pricing">
          <div className="sec-head">
            <span className="lbl">Pricing</span>
            <h2>Simple pricing. <span>Less than a part-timer.</span></h2>
          </div>
          <div className="plans">
            {PLANS.map(pl => (
              <div key={pl.n} className={`plan ${pl.best ? "best" : ""}`}>
                <div className="pn">{pl.n}{pl.best && <span className="badge">Most popular</span>}</div>
                <div className="pp">{pl.p}{pl.u && <small>{pl.u}</small>}</div>
                <p className="pd">{pl.d}</p>
                <ul>{pl.f.map(f => <li key={f}>{f}</li>)}</ul>
                <a className={`btn ${pl.best ? "pri" : "sec"}`} href="/start">{pl.cta}</a>
              </div>
            ))}
          </div>
          <div className="plans-note">Prices in Malaysian ringgit. Cancel any time.</div>
        </section>

        <section className="close">
          <div>
            <h2>Your receptionist could be answering <span>in two minutes.</span></h2>
            <div className="ctas">
              <PerchButton className="btn pri" href="/login" onGo={continueWithGoogle} color="#fff" say="Ready when you are"><GoogleG />Continue with Google</PerchButton>
              <a className="btn sec" href="/demo/damai-clinic">See one live</a>
            </div>
          </div>
          <div className="close-faces" aria-hidden>
            {CAST.map(c => <img key={c.k} src={`/agents/${c.k}-portrait.jpg`} alt="" loading="lazy" />)}
          </div>
        </section>

        <footer className="foot">
          <span>Automology</span>
          <div><a href="/demo/damai-clinic">Live demo</a><a href="/start">Get started</a><a href="/login">Sign in</a></div>
        </footer>
      </div>

      {/* Injected raw rather than as a text child: React escapes the quotes and
          ">" in a text child on the server but not on the client, so the two
          disagree and hydration throws away the server HTML. */}
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS }} />
    </div>
  );
}

const CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; }
html { scroll-behavior: smooth; }

.al {
  --ink: #0B0B14; --ink-2: #55556A; --ink-3: #9C9CB0; --line: #E6E6EE;
  --ground: #FFFFFF; --wash: #F5F5F9; --b: #3A2EFF; --tint: #ECEBFF; --spark: #FFB547;
  --f: "Bricolage Grotesque", system-ui, -apple-system, "Segoe UI", sans-serif;
  --mono: "Geist Mono", ui-monospace, Menlo, monospace;
  --ease: cubic-bezier(.22,1,.36,1);
  --spring: cubic-bezier(.34,1.35,.64,1);
  background: var(--ground); color: var(--ink); font-family: var(--f);
  font-optical-sizing: auto; -webkit-font-smoothing: antialiased;
  padding-inline: clamp(16px, 3vw, 40px); padding-bottom: 40px; overflow-x: hidden;
}
.al a { color: inherit; text-decoration: none; }
.wrap { max-width: 1200px; margin-inline: auto; border-inline: 1px solid var(--line); }
.lbl { font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); }

/* nav */
.top {
  position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 20px;
  padding: 14px 24px; background: rgba(255,255,255,.8);
  backdrop-filter: blur(18px) saturate(170%); -webkit-backdrop-filter: blur(18px) saturate(170%);
  border-bottom: 1px solid var(--line);
}
.logo { display: flex; align-items: center; gap: 10px; font-weight: 760; font-size: 19px; letter-spacing: -.04em; }
.mark { width: 26px; height: 26px; border-radius: 8px; background: var(--ink); display: grid; place-items: center; }
.mark svg { width: 16px; height: 16px; }
.links { display: flex; gap: 28px; font-size: 14.5px; color: var(--ink-2); font-weight: 500; }
.links a:hover { color: var(--ink); }
.nav-cta { display: flex; gap: 8px; align-items: center; }

/* buttons */
.btn {
  height: 46px; padding: 0 20px; border-radius: 12px; font: 600 15px var(--f); letter-spacing: -.01em;
  border: 1px solid transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  white-space: nowrap; transition: transform .45s var(--spring), box-shadow .3s, background .3s;
}
.btn:hover { transform: translateY(-2px); }
.btn:active { transform: scale(.97); transition-duration: .1s; }
.btn:focus-visible, .seg button:focus-visible, .who-card:focus-visible { outline: 2px solid var(--b); outline-offset: 2px; }
.btn.pri { background: var(--ink); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -10px rgba(11,11,20,.7); }
.btn.pri:hover { background: var(--b); }
.btn.sec { background: var(--ground); border-color: var(--line); color: var(--ink); }
.btn.ghost { background: transparent; color: var(--ink); }
.btn.sm { height: 38px; padding: 0 14px; font-size: 14px; border-radius: 10px; }
.g { width: 20px; height: 20px; border-radius: 50%; background: #fff; display: grid; place-items: center; flex: none; }
.g svg { width: 13px; height: 13px; }

/* hero */
.hero { display: grid; grid-template-columns: 1.05fr 1fr; }
.hero-copy { padding: 80px 32px 64px; display: flex; flex-direction: column; gap: 26px; border-right: 1px solid var(--line); }
.eyebrow {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 10px; padding: 5px 14px 5px 5px;
  border: 1px solid var(--line); border-radius: 99px; font-size: 13.5px; font-weight: 500; color: var(--ink-2);
}
.eyebrow b { background: var(--b); color: #fff; font-size: 11.5px; font-weight: 650; padding: 3px 9px; border-radius: 99px; }
.hero h1 { margin: 0; font-size: clamp(46px, 6.4vw, 90px); line-height: .92; letter-spacing: -.05em; font-weight: 780; text-wrap: balance; color: var(--ink-3); }
.hero h1 .ink { color: var(--ink); }
.hero h1 .w { display: inline; animation: rise .9s var(--ease) both; }
.hero-copy > p { margin: 0; font-size: 18.5px; line-height: 1.5; color: var(--ink-2); max-width: 44ch; }
.ctas { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.fine { font-size: 13.5px; color: var(--ink-3); }
.facts { display: flex; margin-top: 14px; border-top: 1px solid var(--line); padding-top: 22px; }
.facts div { flex: 1; display: grid; gap: 4px; }
.facts div + div { border-left: 1px solid var(--line); padding-left: 20px; }
.facts b { font-size: 30px; font-weight: 740; letter-spacing: -.04em; line-height: 1; font-variant-numeric: tabular-nums; }
.facts span { font-size: 13px; color: var(--ink-2); }
@keyframes rise { from { opacity: 0; transform: translateY(.3em); } to { opacity: 1; transform: none; } }

/* stage */
.stage {
  position: relative; padding: 48px 28px; display: grid; place-items: center; overflow: hidden;
  background: radial-gradient(circle at 1px 1px, rgba(11,11,20,.13) 1px, transparent 1.5px) 0 0/20px 20px, var(--wash);
}
.stage-in { position: relative; width: 100%; max-width: 500px; display: grid; grid-template-columns: 150px 1fr; gap: 14px; align-items: end; }
.face {
  position: relative; aspect-ratio: 3/4; border-radius: 18px; overflow: hidden; background: #ddd; margin-bottom: 18px;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 24px 40px -20px rgba(11,11,20,.45);
}
.face-l {
  position: absolute; inset: 0; background-image: url(/agents/nadia-expressions.jpg); background-size: 312% auto;
  opacity: 0; transition: opacity .45s var(--ease);
}
.face-l.on { opacity: 1; }
.face-tag {
  position: absolute; left: 8px; bottom: 8px; display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 9px; border-radius: 99px; background: rgba(255,255,255,.88); backdrop-filter: blur(8px);
  font: 600 11px var(--f); color: var(--ink);
}
.win {
  min-width: 0; background: #fff; border-radius: 20px; overflow: hidden;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 40px 70px -30px rgba(11,11,20,.4), 0 14px 28px -14px rgba(11,11,20,.18);
}
.win-top { display: flex; align-items: center; gap: 11px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.av { width: 38px; height: 38px; border-radius: 12px; flex: none; background: url(/agents/nadia-square.jpg) center 30%/cover; }
.who { display: grid; gap: 2px; min-width: 0; }
.who b { font-size: 15px; font-weight: 680; letter-spacing: -.02em; }
.who small { font-size: 12px; color: var(--ink-2); display: flex; gap: 6px; align-items: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.live { width: 7px; height: 7px; border-radius: 50%; background: #1DB45A; flex: none; display: inline-block; animation: pulse 2s infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }
.lang { margin-left: auto; display: flex; gap: 2px; font-size: 11px; font-weight: 600; color: var(--ink-3); }
.lang span { padding: 3px 6px; border-radius: 6px; }
.lang span.on { background: var(--ink); color: #fff; }
.msgs { padding: 16px; display: flex; flex-direction: column; gap: 8px; height: 340px; overflow-y: auto; scrollbar-width: none; }
.msgs::-webkit-scrollbar { display: none; }
.m { max-width: 84%; padding: 10px 13px; border-radius: 17px; font-size: 14.5px; line-height: 1.42; animation: pop .55s var(--spring) both; transform-origin: bottom left; }
.m.c { align-self: flex-end; background: var(--ink); color: #fff; border-bottom-right-radius: 5px; transform-origin: bottom right; }
.m.a { align-self: flex-start; background: var(--wash); border-bottom-left-radius: 5px; }
.m.bk { align-self: flex-start; background: #fff; border: 1px solid var(--line); width: 84%; display: grid; gap: 6px; padding: 12px 14px; }
.bk .r { display: flex; justify-content: space-between; font-size: 13.5px; }
.bk .r span { color: var(--ink-2); }
.bk .ok { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 13px; font-weight: 600; color: var(--b); }
.bk .ok i { width: 18px; height: 18px; border-radius: 50%; background: var(--b); color: #fff; display: grid; place-items: center; font-style: normal; font-size: 10px; }
.typing { align-self: flex-start; background: var(--wash); border-radius: 17px; border-bottom-left-radius: 5px; padding: 13px 14px; display: flex; gap: 4px; }
.typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-3); animation: bob 1.1s infinite; }
.typing i:nth-child(2) { animation-delay: .15s; } .typing i:nth-child(3) { animation-delay: .3s; }
@keyframes bob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
@keyframes pop { from { opacity: 0; transform: translateY(10px) scale(.94); } to { opacity: 1; transform: none; } }
.compose { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--line); }
.compose div { flex: 1; height: 40px; border-radius: 12px; background: var(--wash); display: flex; align-items: center; padding: 0 14px; font-size: 14px; color: var(--ink-3); }
.compose b { width: 40px; height: 40px; border-radius: 12px; background: var(--ink); display: grid; place-items: center; color: #fff; }
.toast {
  position: absolute; right: 18px; top: 22px; z-index: 2; background: #fff; border-radius: 14px; padding: 10px 12px;
  display: flex; gap: 10px; align-items: center; font-size: 13px; animation: drift 1s var(--ease) 1.2s both;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 18px 30px -16px rgba(11,11,20,.35);
}
.toast i { width: 28px; height: 28px; border-radius: 9px; background: var(--tint); color: var(--b); display: grid; place-items: center; font-style: normal; font-weight: 700; }
.toast b { display: block; font-weight: 650; }
.toast span { color: var(--ink-2); font-size: 12px; }
@keyframes drift { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: none; } }

/* sections */
.sec { border-top: 1px solid var(--line); }
.sec-head { padding: 72px 32px 40px; display: grid; gap: 14px; max-width: 820px; }
.sec-head h2 { margin: 0; font-size: clamp(34px, 4.6vw, 58px); line-height: .98; letter-spacing: -.045em; font-weight: 760; text-wrap: balance; }
.sec-head h2 span, .feat h3 span, .who-card h3 span, .close h2 span { color: var(--ink-3); }
.sec-head p { margin: 0; font-size: 17px; line-height: 1.55; color: var(--ink-2); max-width: 58ch; }

/* cast */
.cast-bar { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; padding: 0 32px 28px; }
.seg { display: inline-flex; padding: 4px; background: var(--wash); border: 1px solid var(--line); border-radius: 12px; gap: 2px; }
.seg button { border: 0; background: transparent; font: 600 13.5px var(--f); color: var(--ink-2); padding: 8px 14px; border-radius: 9px; cursor: pointer; transition: background .3s, color .3s; }
.seg button[aria-pressed="true"] { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(11,11,20,.12), 0 0 0 1px var(--line); }
.cast { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid var(--line); }
.who-card { padding: 24px 24px 30px; display: grid; gap: 16px; align-content: start; }
.who-card + .who-card { border-left: 1px solid var(--line); }
.frame { aspect-ratio: 4/5; max-width: 100%; border-radius: 20px; position: relative; overflow: hidden; background: var(--wash); }
.frame .photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 25%; transition: transform .8s var(--ease); }
.who-card:hover .photo { transform: scale(1.04); }
.frame .fig { position: absolute; left: 50%; bottom: 8%; width: 46%; transform: translateX(-50%); display: none; }
.frame .fig .head { fill: var(--ink); }
.frame .fig .body { stroke: var(--ink); stroke-width: 7; stroke-linecap: round; fill: none; }
.cast.line .photo, .cast.own .photo { display: none; }
.cast.line .fig { display: block; }
.cast.line .frame { background: color-mix(in oklab, var(--tint) 12%, #fff); }
.frame .fig .head { fill: var(--tint, var(--ink)); }
.frame .fig .body { stroke: var(--tint, var(--ink)); }
.frame .fig.gd { height: auto; width: 44%; bottom: 13%; overflow: visible; z-index: 1; }
/* Something to stand on, so a hop leaves the ground rather than the frame. */
.cast.line .frame::after { content: ""; position: absolute; left: 50%; bottom: calc(13% - 5px); width: 34%; height: 10px; transform: translateX(-50%); border-radius: 50%; background: color-mix(in oklab, var(--tint) 20%, transparent); }
.ownph { position: absolute; inset: 10px; border: 1.5px dashed #CFCFDB; border-radius: 14px; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 16px; color: var(--ink-2); }
.ownph svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; margin-bottom: 4px; }
.ownph b { font-size: 15px; color: var(--ink); letter-spacing: -.02em; }
.ownph span { font-size: 12.5px; line-height: 1.35; }
.cast.own .ownph { display: flex; }
.cast.own .say { display: none; }
@keyframes wave { 0%, 100% { transform: rotate(0); } 30% { transform: rotate(-24deg); } 60% { transform: rotate(10deg); } }

/* three looks */
.looks { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); }
.look-card { padding: 28px 24px 32px; display: grid; gap: 10px; align-content: start; position: relative; }
.look-card + .look-card { border-left: 1px solid var(--line); }
.look-pic { aspect-ratio: 1; max-width: 280px; width: 100%; border-radius: 20px; overflow: hidden; background: var(--wash); position: relative; margin-bottom: 10px; display: grid; place-items: center; }
.look-pic img { width: 100%; height: 100%; object-fit: cover; object-position: center 25%; display: block; }
.look-pic.simple { background: color-mix(in oklab, var(--tint) 12%, #fff); }
.look-pic.simple svg { width: 34%; height: auto; }
.look-pic.mine { width: 100%; border: 1.5px dashed #CFCFDB; cursor: pointer; font-family: inherit; color: var(--ink-2); padding: 0; transition: border-color .2s, background .2s; }
.look-pic.mine:hover { border-color: var(--b); background: var(--tint); }
.look-pic.mine.has { border: 0; }
.look-pic .try { display: grid; justify-items: center; gap: 6px; padding: 18px; text-align: center; }
.look-pic .try svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-bottom: 4px; }
.look-pic .try b { font-size: 16px; color: var(--ink); letter-spacing: -.02em; }
.look-pic .try small { font-size: 12.5px; }
.look-pic .bubble { position: absolute; left: 10px; right: 10px; bottom: 10px; background: rgba(255,255,255,.94); backdrop-filter: blur(10px); border-radius: 14px; border-bottom-left-radius: 4px; padding: 10px 12px; font-size: 13px; line-height: 1.35; text-align: left; color: var(--ink); animation: pop .55s var(--spring) both; }
.look-card .n { font: 500 12px var(--mono); color: var(--b); }
.look-card h3 { margin: 0; font-size: 26px; font-weight: 760; letter-spacing: -.045em; line-height: 1; }
.look-card p { margin: 0; font-size: 15px; line-height: 1.5; color: var(--ink-2); }
.frame .tag { position: absolute; left: 12px; top: 12px; z-index: 2; background: rgba(255,255,255,.9); backdrop-filter: blur(8px); border-radius: 99px; padding: 5px 10px; font: 500 11px var(--mono); color: var(--ink); }
.frame .say {
  position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 2; background: rgba(255,255,255,.94); backdrop-filter: blur(10px);
  border-radius: 14px; border-bottom-left-radius: 4px; padding: 10px 12px; font-size: 13px; line-height: 1.35;
  box-shadow: 0 10px 24px -14px rgba(11,11,20,.4); opacity: 0; transform: translateY(8px) scale(.97);
  transition: opacity .35s var(--ease), transform .5s var(--spring);
}
.who-card:hover .say, .who-card:focus-within .say, .who-card:focus .say { opacity: 1; transform: none; }
.who-card h3 { margin: 0; font-size: 28px; font-weight: 760; letter-spacing: -.045em; line-height: 1; }
.who-card h3 span { font-weight: 620; }
.who-card p { margin: 0; font-size: 14.5px; line-height: 1.5; color: var(--ink-2); }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chips span { font-size: 12px; font-weight: 550; padding: 5px 10px; border-radius: 99px; background: var(--wash); border: 1px solid var(--line); color: var(--ink-2); }

/* steps */
.steps { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); position: relative; }
.step { padding: 30px 32px 38px; display: grid; gap: 12px; align-content: start; }
.step + .step { border-left: 1px solid var(--line); }
.step .n { font: 500 12px var(--mono); color: var(--b); }
.step h3 { margin: 0; font-size: 24px; letter-spacing: -.035em; font-weight: 720; line-height: 1.1; }
.step p { margin: 0; font-size: 15px; line-height: 1.55; color: var(--ink-2); }

/* features */
.feats { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
.feat { padding: 32px; display: grid; gap: 22px; align-content: start; border-bottom: 1px solid var(--line); }
.feat:nth-child(odd) { border-right: 1px solid var(--line); }
.feat:nth-last-child(-n+2) { border-bottom: 0; }
.feat h3 { margin: 0; font-size: 26px; letter-spacing: -.04em; font-weight: 730; line-height: 1.05; }
.feat p { margin: 0; font-size: 15px; line-height: 1.55; color: var(--ink-2); max-width: 48ch; }
.demo { height: 190px; border-radius: 18px; background: var(--wash); position: relative; overflow: hidden; display: grid; place-items: center; padding: 20px; }
.card { background: #fff; border-radius: 14px; box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 14px 26px -16px rgba(11,11,20,.35); }
.demo .m { animation: none; }
/* The demo panels sit on the same wash as an agent bubble, so the bubble needs its own ground. */
.demo .m.a { background: #fff; box-shadow: 0 0 0 1px var(--line); }
.price { width: 100%; max-width: 340px; display: grid; gap: 10px; }
.price .card { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; font-size: 14px; }
.price .card span { color: var(--ink-2); }
.price .m { max-width: 100%; font-size: 13.5px; }
.pv { font-variant-numeric: tabular-nums; display: inline-block; transition: transform .5s var(--spring), color .3s; }
.pv.flip, .price .hi { color: var(--b); }
.pv.flip { transform: translateY(-2px) scale(1.06); }
.diary { width: 100%; max-width: 360px; padding: 12px; display: grid; grid-template-columns: 34px repeat(5, 1fr); gap: 4px; font: 10.5px var(--mono); color: var(--ink-3); }
.diary .h { text-align: center; padding-bottom: 2px; }
.diary .t { text-align: right; padding-right: 4px; line-height: 22px; }
.diary .s { height: 22px; border-radius: 5px; background: var(--wash); }
.diary .s.x { background: rgba(11,11,20,.1); }
.diary .s.new { background: var(--b); color: #fff; font: 600 9.5px var(--f); display: grid; place-items: center; animation: pop .6s var(--spring) both; }
.hand { width: 100%; max-width: 340px; display: grid; gap: 8px; }
.hand .m { font-size: 13.5px; }
.hand .chip { justify-self: start; display: flex; gap: 8px; align-items: center; background: #fff; border-radius: 12px; padding: 8px 12px; font-size: 12.5px; font-weight: 600; box-shadow: 0 0 0 1px var(--line); transition: opacity .4s, transform .5s var(--spring); }
.hand .chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--spark); }
.hand .chip.off { opacity: 0; transform: translateY(6px); }
.langs { width: 100%; max-width: 340px; display: grid; gap: 8px; }
.langs .m { font-size: 14px; }
.langs .fade-in { animation: fadeIn .35s var(--ease) both; }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.langs .row { display: flex; gap: 6px; flex-wrap: wrap; }
.langs .row span { font-size: 11.5px; font-weight: 600; padding: 4px 9px; border-radius: 99px; background: #fff; box-shadow: 0 0 0 1px var(--line); color: var(--ink-2); transition: background .3s, color .3s; }
.langs .row span.on { background: var(--ink); color: #fff; box-shadow: none; }

/* pricing */
.plans { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); }
.plan { padding: 32px; display: grid; gap: 18px; align-content: start; }
.plan + .plan { border-left: 1px solid var(--line); }
.plan.best { background: var(--ink); color: #fff; }
.plan.best .pn, .plan.best li, .plan.best .pd { color: rgba(255,255,255,.72); }
.pn { font-size: 15px; font-weight: 600; color: var(--ink-2); display: flex; justify-content: space-between; align-items: center; }
.badge { font-size: 11.5px; font-weight: 650; padding: 4px 10px; border-radius: 99px; background: var(--b); color: #fff; }
.pp { font-size: 52px; font-weight: 780; letter-spacing: -.05em; line-height: 1; font-variant-numeric: tabular-nums; }
.pp small { font-size: 15px; font-weight: 500; letter-spacing: 0; opacity: .6; margin-left: 4px; }
.pd { font-size: 15px; color: var(--ink-2); margin: 0; }
.plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.plan li { font-size: 14.5px; display: flex; gap: 10px; align-items: baseline; color: var(--ink-2); }
.plan li::before { content: ""; width: 10px; height: 6px; border-left: 2px solid var(--b); border-bottom: 2px solid var(--b); transform: rotate(-45deg) translateY(-3px); flex: none; }
.plan.best li::before { border-color: #fff; }
.plan .btn { width: 100%; }
.plan.best .btn.pri { background: #fff; color: var(--ink); }
.plans-note { padding: 18px 32px; border-top: 1px solid var(--line); font-size: 13.5px; color: var(--ink-3); }

/* close */
.close { background: var(--ink); color: #fff; display: grid; grid-template-columns: 1.3fr 1fr; align-items: center; gap: 32px; padding: 72px 32px; }
.close h2 { margin: 0; font-size: clamp(38px, 5.4vw, 72px); line-height: .95; letter-spacing: -.05em; font-weight: 780; text-wrap: balance; }
.close h2 span { color: rgba(255,255,255,.45); }
.close .ctas { margin-top: 26px; }
.close .btn.pri { background: #fff; color: var(--ink); }
.close .btn.sec { background: transparent; color: #fff; border-color: rgba(255,255,255,.25); }
.close-faces { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.close-faces img { width: 100%; aspect-ratio: 3/4; object-fit: cover; object-position: center 25%; border-radius: 14px; display: block; }
.close-faces img:nth-child(even) { transform: translateY(18px); }
.foot { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 24px 32px; border-top: 1px solid var(--line); font-size: 13px; color: var(--ink-3); }
.foot div { display: flex; gap: 20px; }
.foot a:hover { color: var(--ink); }

@media (max-width: 1060px) {
  .cast { grid-template-columns: 1fr 1fr; }
  .who-card:nth-child(3) { border-left: 0; }
  .who-card:nth-child(n+3) { border-top: 1px solid var(--line); }
}
@media (max-width: 900px) {
  .looks { grid-template-columns: 1fr; }
  .look-card + .look-card { border-left: 0; border-top: 1px solid var(--line); }
  .look-pic { max-width: 300px; }
  .links { display: none; }
  .hero, .close { grid-template-columns: 1fr; }
  .hero-copy { border-right: 0; border-bottom: 1px solid var(--line); padding-block: 56px 44px; }
  .steps, .plans { grid-template-columns: 1fr; }
  /* Stacked steps have no row to walk along. */
  .steps .gd-track { display: none; }
  .step + .step, .plan + .plan { border-left: 0; border-top: 1px solid var(--line); }
  .feats { grid-template-columns: 1fr; }
  .feat:nth-child(odd) { border-right: 0; }
  .feat:nth-last-child(2) { border-bottom: 1px solid var(--line); }
}
@media (max-width: 560px) {
  .nav-cta .ghost { display: none; }
  .hero-copy, .sec-head, .feat, .step, .plan, .close { padding-inline: 18px; }
  .cast-bar { padding-inline: 18px; }
  .stage { padding: 28px 14px; }
  .stage-in { grid-template-columns: 1fr; }
  .face { display: none; }
  .cast { grid-template-columns: 1fr; }
  .who-card + .who-card { border-left: 0; border-top: 1px solid var(--line); }
  .facts b { font-size: 24px; }
  .toast { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .al *, .al *::before, .al *::after { animation: none !important; transition-duration: .01s !important; }
  html { scroll-behavior: auto; }
}
`;
