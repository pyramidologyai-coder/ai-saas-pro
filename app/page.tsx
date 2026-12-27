"use client";

/**
 * Automology's own page. Not a tenant's page — this is the product.
 *
 * Direction: Automology itself is black and white, because every business that
 * uses it brings its own colour. So the colour on this page belongs to the
 * four businesses it shows: a clinic, a salon, a gym and a restaurant. The top
 * of the page plays a short conversation with each in turn, and the whole
 * stage takes that business's colour.
 *
 * Behind the chat stands the Simple man, cut large and one shade off the
 * colour he stands on (see BrushMan). He is never animated there.
 */

import { useState, useEffect, useRef } from "react";
import { photoToDataUrl, type Figure, type Trade } from "@/lib/looks";
import { Guide, PerchButton, StepWalker, GUIDE_CSS, type GuidePose } from "@/components/Guide";
import { BrushMan } from "@/components/BrushMan";
import { LiveFace, LIVE_FACE_CSS } from "@/components/LiveFace";
import { supabaseBrowser } from "@/lib/supabase";

type Line = { role: "c" | "a" | "bk"; text: string };
type Mood = "listen" | "think" | "pleased";
const FACE = { listen: "listening", think: "thinking", pleased: "booked" } as const;

/**
 * The four businesses the page is shown through. field is the business's
 * colour, deep is the same colour a shade darker (the big figure is cut from
 * it) and on is what sits on them; the pairs all read at 4.5:1 or better.
 * figure and trade dress the Simple look for the business, the same as a
 * customer's own receptionist would be.
 */
const CAST: { k: string; name: string; role: string; mkt: string; place: string; field: string; deep: string; on: string;
  figure: Figure; trade: Trade; say: string; desc: string; chips: string[];
  talk: string[]; slip: [string, string][]; done: string }[] = [
  { k: "nadia", name: "Nadia", role: "Receptionist", mkt: "Clinic", place: "Damai Family Clinic",
    field: "#0E6B50", deep: "#0A5740", on: "#FFFFFF", figure: "woman", trade: "clinic",
    say: "Your screening is Tuesday at 3pm. Please fast for 10 hours before.",
    desc: "Calm and exact. Quotes the price list, never gives medical advice, and sends chest pain straight to emergency services.",
    chips: ["Screenings", "Dental", "Physio"],
    talk: ["hi, how much for a full health screening?",
      "The full screening is RM 380, about an hour. You'll need to fast for 10 hours beforehand. Shall I find you a slot?",
      "tuesday afternoon if you have it", "Tuesday 3pm is free. Can I take your name?", "Ahmad"],
    slip: [["Full health screening", "RM 380"], ["Tuesday", "3:00 pm"], ["Name", "Ahmad"]], done: "Booked. See you then, Ahmad." },
  { k: "layla", name: "Layla", role: "Stylist", mkt: "Salon", place: "Hair salon",
    field: "#F5A8C7", deep: "#EE8DB4", on: "#4A0A26", figure: "woman", trade: "salon",
    say: "Saturday at 11 is free with me. Add a treatment with the cut?",
    desc: "Warm and confident. Suggests a treatment with the cut, and knows which stylist has Saturday free.",
    chips: ["Hair", "Nails", "Brows"],
    talk: ["anything free on saturday?", "Saturday at 11 is free with me. Just a cut, or a treatment with it?",
      "both please", "Lovely. That's RM 160, about an hour and a half. What name shall I put down?", "Mei Ling"],
    slip: [["Cut and treatment", "RM 160"], ["Saturday", "11:00 am"], ["Name", "Mei Ling"]], done: "Booked. See you Saturday, Mei Ling." },
  { k: "marcus", name: "Marcus", role: "Coach", mkt: "Gym", place: "Gym",
    field: "#FFC629", deep: "#F3AE00", on: "#1F1600", figure: "man", trade: "fitness",
    say: "Trial class is free. Tomorrow 7am or 6pm?",
    desc: "Upbeat and direct. Books trial sessions, explains memberships, and follows up with members who stopped coming.",
    chips: ["Trials", "Memberships", "PT"],
    talk: ["can i try a class before i join?", "Of course, the first one is free. Tomorrow at 7am or 6pm?",
      "6pm", "6pm it is. What's your name?", "Daniel"],
    slip: [["Trial class", "Free"], ["Tomorrow", "6:00 pm"], ["Name", "Daniel"]], done: "You're in. See you at 6, Daniel." },
  { k: "luca", name: "Luca", role: "Host", mkt: "Restaurant", place: "Restaurant",
    field: "#CF3519", deep: "#B32A11", on: "#FFFFFF", figure: "man", trade: "kitchen",
    say: "A table for four at 8 tonight? Inside or on the terrace?",
    desc: "Welcoming and quick. Takes table bookings, answers menu questions, and always finds you a table.",
    chips: ["Tables", "Menus", "Events"],
    talk: ["table for 4 tonight?", "There's one at 8. Inside, or out on the terrace?",
      "terrace pls", "Good choice. What name is it under?", "Sofia"],
    slip: [["Table for 4", "Terrace"], ["Tonight", "8:00 pm"], ["Name", "Sofia"]], done: "Your table is held, Sofia." },
];
const paint = (c: { field: string; deep: string; on: string }) =>
  ({ "--field": c.field, "--deep": c.deep, "--on": c.on }) as React.CSSProperties;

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

/**
 * The stage and the list that drives it. Each business gets its conversation,
 * then the next one takes over, until the visitor picks one: from then on it
 * stays with their choice.
 */
function HeroDemo({ reduce }: { reduce: boolean }) {
  const [who, setWho] = useState(0);
  const [held, setHeld] = useState(false);
  const [shown, setShown] = useState(2);
  const [typing, setTyping] = useState(false);
  const [mood, setMood] = useState<Mood>("listen");
  const logRef = useRef<HTMLDivElement>(null);
  const c = CAST[who];
  const script: Line[] = [
    ...c.talk.map((text, i): Line => ({ role: i % 2 ? "a" : "c", text })), { role: "bk", text: "" },
  ];

  useEffect(() => {
    if (reduce) { setShown(script.length); setMood("pleased"); return; }
    if (shown >= script.length) {
      setMood("pleased");
      const t = setTimeout(() => {
        if (!held) setWho(w => (w + 1) % CAST.length);
        setShown(1); setMood("listen");
      }, 4600);
      return () => clearTimeout(t);
    }
    if (script[shown].role === "c") {
      setMood("listen");
      const t = setTimeout(() => setShown(n => n + 1), 1100);
      return () => clearTimeout(t);
    }
    setMood("think"); setTyping(true);
    const t = setTimeout(() => { setTyping(false); setShown(n => n + 1); }, 1400);
    return () => clearTimeout(t);
  // The script is rebuilt on every render from who, which is listed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, reduce, who, held]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown, typing]);

  function pick(i: number) {
    setHeld(true); setWho(i); setTyping(false); setMood("listen");
    setShown(reduce ? CAST[i].talk.length + 1 : 1);
  }

  return (
    <>
      <div className="stage" style={paint(c)}>
        <BrushMan className="stamp" />
        <div className="face" aria-hidden>
          {CAST.map((x, i) => (
            <span key={x.k} className={`face-l ${i === who ? "on" : ""}`}>
              {i === who
                ? <LiveFace look={{ style: "portrait", src: x.k }} mood={FACE[mood]} name={x.name} />
                : <img src={`/agents/${x.k}-portrait.jpg`} alt="" />}
            </span>
          ))}
          <span className="face-tag"><i className="live" />{mood === "think" ? "Typing…" : mood === "pleased" ? "Booked" : "Listening"}</span>
        </div>
        <div className="win" aria-label={`Example conversation with ${c.name}`}>
          <div className="win-top">
            <img className="av" src={`/agents/${c.k}-portrait.jpg`} alt="" />
            <div className="who"><b>{c.name}</b><small>{c.role} · {c.place}</small></div>
          </div>
          <div className="msgs" ref={logRef} key={who}>
            {script.slice(0, shown).map((m, i) => m.role === "bk" ? (
              <div key={i} className="m bk">
                {c.slip.map(([k, v]) => <div key={k} className="r"><span>{k}</span><b>{v}</b></div>)}
                <div className="ok"><i>✓</i>{c.done}</div>
              </div>
            ) : (
              <div key={i} className={`m ${m.role}`}>{m.text}</div>
            ))}
            {typing && <div className="typing"><i /><i /><i /></div>}
          </div>
          <div className="compose" aria-hidden><div>Message {c.name}…</div><b><svg viewBox="0 0 24 24"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg></b></div>
        </div>
      </div>
      <div className="pick" role="group" aria-label="See it for another business">
        {CAST.map((x, i) => (
          <button key={x.k} type="button" aria-pressed={i === who} onClick={() => pick(i)} style={paint(x)}>
            <i aria-hidden /><b>{x.mkt}</b><span>{x.name}</span>
          </button>
        ))}
      </div>
    </>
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
        <div className="look-pic"><img src="/agents/layla-portrait.jpg" alt="Layla, a realistic portrait" loading="lazy" /></div>
        <h3>Realistic</h3>
        <p>A professional portrait from our cast. Calm, friendly, never uncanny.</p>
      </div>
      <div className="look-card">
        <div className="look-pic simple" style={paint(CAST[1])}>
          <span role="img" aria-label="Layla as a simple drawn figure, with scissors">
            <Guide pose="wave" color={CAST[1].on} accent="#fff" figure="woman" trade="salon" height={150} />
          </span>
        </div>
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
        <h3>Your own photo</h3>
        <p>Your real front-desk person, so the face online is the face at the counter.</p>
      </div>
    </div>
  );
}

const STEPS = [
  { h: "Tell us about your business", p: "Name, services, prices, opening hours. Two minutes, one form.",
    pic: <div className="sp-form">
      <div><span>Business name</span><b>Damai Family Clinic</b></div>
      <div><span>Full health screening</span><b>RM 380</b></div>
      <div><span>Monday to Friday</span><b>9am to 6pm</b></div>
    </div> },
  { h: "We build your receptionist", p: "Your brand colour, your receptionist's name and face, your rules. Nothing says Automology.",
    pic: <div className="sp-build">
      <img src="/agents/nadia-portrait.jpg" alt="" loading="lazy" />
      <div>{CAST.map((c, i) => <i key={c.k} className={i ? "" : "on"} style={{ background: c.field }} />)}</div>
    </div> },
  { h: "Share your link", p: "Put it on your website, your Instagram bio, your WhatsApp. It starts answering.",
    pic: <div className="sp-share">{["Your website", "Instagram bio", "WhatsApp"].map(x =>
      <div key={x}><b>{x}</b><i>✓</i></div>)}</div> },
];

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
        <div className="demo" style={paint(CAST[0])}><BrushMan className="stamp" /><div className="price">
          <div className="card"><span>Full health screening</span><b className={`pv ${price ? "flip" : ""}`}>{p}</b></div>
          <div className="m a">The full screening is <b className={price ? "hi" : ""}>{p}</b>, about an hour. Shall I find you a slot?</div>
        </div></div>
        <h3>Quotes your real prices. <span>Never makes one up.</span></h3>
        <p>It reads from your price list. Change a price in your dashboard and it quotes the new one on the next message.</p>
      </div>
      <div className="feat">
        <div className="demo" style={paint(CAST[2])}><BrushMan className="stamp" /><div className="diary card">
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
        <div className="demo" style={paint(CAST[3])}><BrushMan className="stamp" /><div className="hand">
          <div className="m c">I was charged twice, I want a refund</div>
          <div className="m a">I&apos;m sorry about that. I&apos;ve passed this to the clinic manager, who will message you today.</div>
          <div className={`chip ${handed ? "" : "off"}`}><i />Handed to you · refund request</div>
        </div></div>
        <h3>Knows when to stop. <span>Hands over, never guesses.</span></h3>
        <p>Complaints, refunds, anything it isn&apos;t allowed to decide. It passes them to you instead of guessing.</p>
      </div>
      <div className="feat">
        <div className="demo" style={paint(CAST[1])}><BrushMan className="stamp" /><div className="langs">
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
          <div className="hero-head">
            <span className="eyebrow"><b>AI receptionist</b>Live in about two minutes</span>
            <h1>
              <span className="w ink">Nobody should lose a customer</span>{" "}
              <span className="w" style={{ animationDelay: ".12s" }}>to an unanswered message.</span>
            </h1>
          </div>
          <div className="hero-copy">
            <p>Your receptionist answers every message on your website, Instagram and WhatsApp, quotes your real prices and books straight into your diary. At 2am, on Sundays, in four languages.</p>
            <div className="ctas">
              <PerchButton className="btn pri" href="/login" onGo={continueWithGoogle} say="Start here"><GoogleG />Continue with Google</PerchButton>
              <a className="btn sec" href="/demo/damai-clinic">Try a live one →</a>
            </div>
            <span className="fine">No card. Live in about two minutes.</span>
          </div>
          <HeroDemo reduce={reduce} />
          <div className="facts">
            <div><b>24/7</b><span>always answering</span></div>
            <div><b>4</b><span>languages, incl. Arabic</span></div>
            <div><b>RM 0</b><span>for the first 14 days</span></div>
          </div>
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
                <div className="frame" style={paint(c)}>
                  <span className="tag">{c.mkt}</span>
                  <div className="say">{c.say}</div>
                  <img className="photo" src={`/agents/${c.k}-portrait.jpg`} alt={`${c.name}, ${c.role.toLowerCase()}`} loading="lazy" />
                  <CastFigure tint={c.on} i={CAST.indexOf(c)} on={look === "line"} figure={c.figure} trade={c.trade} />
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
            {STEPS.map(({ h, p, pic }, i) => (
              <div key={h} className="step">
                <div className="step-pic" aria-hidden>{pic}</div>
                <span className="n">Step {i + 1}</span><h3>{h}</h3><p>{p}</p>
              </div>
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
          <div className="foot-cols">
            <div><b>Product</b><a href="#cast">Receptionists</a><a href="#how">How it works</a><a href="#does">What it does</a><a href="#pricing">Pricing</a></div>
            <div><b>Try it</b><a href="/demo/damai-clinic">Live demo</a><a href="/start">Start free</a><a href="/login">Log in</a></div>
            <div><b>Legal</b><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div>
          </div>
          {/* The page signs off with the name, as wide as the page. */}
          <div className="bye" aria-hidden><span>Automology</span></div>
        </footer>
      </div>

      {/* Injected raw rather than as a text child: React escapes the quotes and
          ">" in a text child on the server but not on the client, so the two
          disagree and hydration throws away the server HTML. */}
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS }} />
    </div>
  );
}

const CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; }
html { scroll-behavior: smooth; }

.al {
  --ink: #0B0B0B; --ink-2: #575757; --ink-3: #8A8A8A; --line: #E8E8E8;
  --ground: #FFFFFF; --wash: #F5F5F5; --b: #0B0B0B; --tint: #EFEFEF; --spark: #FFB547;
  --f: "Outfit", "Alexandria", system-ui, -apple-system, "Segoe UI", sans-serif;
  --ease: cubic-bezier(.22,1,.36,1);
  --spring: cubic-bezier(.34,1.35,.64,1);
  background: var(--ground); color: var(--ink); font-family: var(--f);
  -webkit-font-smoothing: antialiased;
  padding-inline: clamp(16px, 3vw, 40px); padding-bottom: 40px; overflow-x: hidden;
}
.al a { color: inherit; text-decoration: none; }
.wrap { max-width: 1400px; margin-inline: auto; border-inline: 1px solid var(--line); }
.lbl { font-size: 17px; font-weight: 500; color: var(--ink-2); }

/* nav */
.top {
  position: sticky; top: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 20px;
  padding: 14px 24px; background: rgba(255,255,255,.8);
  backdrop-filter: blur(18px) saturate(170%); -webkit-backdrop-filter: blur(18px) saturate(170%);
  border-bottom: 1px solid var(--line);
}
.logo { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 21px; letter-spacing: -.03em; }
.mark { width: 26px; height: 26px; border-radius: 8px; background: var(--ink); display: grid; place-items: center; }
.mark svg { width: 16px; height: 16px; }
.links { display: flex; gap: 28px; font-size: 14.5px; color: var(--ink-2); font-weight: 500; }
.links a:hover { color: var(--ink); }
.nav-cta { display: flex; gap: 8px; align-items: center; }

/* buttons */
.btn { height: 54px; padding: 0 22px; border-radius: 99px; font: 600 16px var(--f); letter-spacing: -.015em;
  border: 1px solid transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  white-space: nowrap; transition: transform .45s var(--spring), box-shadow .3s, background .3s; }
.btn:hover { transform: translateY(-2px); }
.btn:active { transform: scale(.97); transition-duration: .1s; }
.btn:focus-visible, .seg button:focus-visible, .who-card:focus-visible { outline: 2px solid var(--b); outline-offset: 2px; }
.btn.pri { background: var(--ink); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -10px rgba(0,0,0,.7); }
.btn.pri:hover { background: #2A2A2A; }
.btn.sec { background: var(--ground); border-color: var(--line); color: var(--ink); }
.btn.ghost { background: transparent; color: var(--ink); }
.btn.sm { height: 42px; padding: 0 16px; font-size: 15px; border-radius: 99px; }
.g { width: 20px; height: 20px; border-radius: 50%; background: #fff; display: grid; place-items: center; flex: none; }
.g svg { width: 13px; height: 13px; }

/* hero */
.hero { display: grid; grid-template-columns: minmax(0, .58fr) minmax(0, 1fr); grid-template-rows: auto 1fr auto auto; }
/* The sentence is the page: it runs the full width, and everything else sits
   under it. */
.hero-head { grid-column: 1 / -1; padding: clamp(26px, 2.6vw, 38px) 32px clamp(30px, 3vw, 42px); display: grid; gap: clamp(18px, 1.8vw, 26px); border-bottom: 1px solid var(--line); }
.hero-copy { padding: 36px 32px 28px; display: flex; flex-direction: column; gap: 22px; }
.eyebrow {
  justify-self: start; display: inline-flex; align-items: center; gap: 10px; padding: 5px 14px 5px 5px;
  border: 1px solid var(--line); border-radius: 99px; font-size: 13.5px; font-weight: 500; color: var(--ink-2);
}
.eyebrow b { background: var(--ink); color: #fff; font-size: 13px; font-weight: 600; padding: 4px 11px; border-radius: 99px; }
.hero h1 { margin: 0 0 0 -.04em; font-size: min(8.3vw, 120px); line-height: .9; letter-spacing: -.045em; font-weight: 600; color: var(--ink-3); }
.hero h1 .ink { color: var(--ink); }
.hero h1 .w { display: inline; animation: rise .9s var(--ease) both; }
.hero-copy > p { margin: 0; font-size: 20px; line-height: 1.45; letter-spacing: -.01em; color: var(--ink-2); max-width: 36ch; }
.ctas { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.fine { font-size: 14.5px; color: var(--ink-2); }
.facts { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); }
.facts div { padding: 30px 32px 34px; display: grid; gap: 8px; }
.facts div + div { border-left: 1px solid var(--line); }
.facts b { font-size: clamp(52px, 7.4vw, 110px); font-weight: 500; letter-spacing: -.05em; line-height: .9; white-space: nowrap; }
.facts span { font-size: 17px; color: var(--ink-2); }
@keyframes rise { from { opacity: 0; transform: translateY(.3em); } to { opacity: 1; transform: none; } }

/* stage: the business's colour, its receptionist, and their conversation */
.stage {
  grid-column: 2; grid-row: 2 / span 2; position: relative; overflow: hidden; min-height: clamp(600px, 45vw, 660px);
  display: grid; align-items: end; justify-items: end; padding: 28px;
  background: var(--field); transition: background .6s var(--ease); border-left: 1px solid var(--line);
}
/* He stands behind the chat, so his head and raised hand show over the top. */
.stamp { position: absolute; height: 104%; width: auto; right: 1%; top: -3%; color: var(--deep); transition: color .6s var(--ease); }
/* In the four panels he is larger than the panel, which crops him at the hip.
   He changes sides from one to the next, so the four do not look stamped out. */
.demo .stamp { height: 178%; top: -10%; right: -3%; }
.feat:nth-child(2) .stamp, .feat:nth-child(3) .stamp { right: auto; left: -3%; transform: scaleX(-1); }
.demo > :not(.stamp) { position: relative; }
.face { position: absolute; z-index: 0; inset: 0 50% 0 0; overflow: hidden; background: #DDD; }
.face-l { position: absolute; inset: 0; opacity: 0; transition: opacity .5s var(--ease); }
.face-l.on { opacity: 1; z-index: 1; }
.face-l > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 22%; }
.face-tag {
  position: absolute; z-index: 2; left: 18px; bottom: 18px; display: inline-flex; align-items: center; gap: 8px;
  padding: 9px 15px; border-radius: 99px; background: #fff; font: 500 15px var(--f); color: var(--ink);
}
.win {
  position: relative; z-index: 1; width: min(380px, 46%); background: #fff; border-radius: 26px; overflow: hidden;
  box-shadow: 0 30px 60px -28px rgba(0,0,0,.5);
}
.win-top { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.av { width: 42px; height: 42px; border-radius: 50%; flex: none; object-fit: cover; object-position: center 18%; }
.who { display: grid; gap: 1px; min-width: 0; }
.who b { font-size: 17px; font-weight: 600; letter-spacing: -.02em; }
.who small { font-size: 14px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* the list of businesses: tap one and the stage is theirs */
.pick { grid-column: 1; grid-row: 3; display: grid; align-content: end; }
.pick button {
  display: flex; align-items: center; gap: 14px; padding: 15px 32px; border: 0; border-top: 1px solid var(--line); background: none;
  font-family: var(--f); color: var(--ink-3); cursor: pointer; text-align: start; transition: color .3s, background .3s;
}
.pick i { width: 14px; height: 14px; border-radius: 50%; background: var(--field); flex: none; transition: transform .5s var(--spring); }
.pick b { font-size: 27px; font-weight: 500; letter-spacing: -.035em; line-height: 1.1; }
.pick span { margin-left: auto; font-size: 16px; color: var(--ink-2); }
.pick button:hover, .pick button[aria-pressed="true"] { color: var(--ink); }
.pick button[aria-pressed="true"] i { transform: scale(1.7); }
.pick button:focus-visible { outline: 2px solid var(--ink); outline-offset: -4px; }
.live { width: 7px; height: 7px; border-radius: 50%; background: #1DB45A; flex: none; display: inline-block; animation: pulse 2s infinite; }
@keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }
.msgs { padding: 16px; display: flex; flex-direction: column; gap: 8px; height: 272px; overflow-y: auto; scrollbar-width: none; }
.msgs::-webkit-scrollbar { display: none; }
.m { max-width: 86%; padding: 10px 14px; border-radius: 19px; font-size: 16px; line-height: 1.38; animation: pop .55s var(--spring) both; transform-origin: bottom left; }
.m.c { align-self: flex-end; background: var(--field, var(--ink)); color: var(--on, #fff); border-bottom-right-radius: 5px; transform-origin: bottom right; }
.m.a { align-self: flex-start; background: var(--wash); border-bottom-left-radius: 5px; }
.m.bk { align-self: flex-start; background: #fff; border: 1px solid var(--line); width: 84%; display: grid; gap: 6px; padding: 12px 14px; }
.bk .r { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; }
.bk .r span { color: var(--ink-2); }
.bk .ok { display: flex; align-items: center; gap: 9px; margin-top: 5px; padding-top: 9px; border-top: 1px solid var(--line); font-size: 15px; font-weight: 500; color: var(--ink); }
.bk .ok i { width: 20px; height: 20px; border-radius: 50%; background: var(--field); color: var(--on); display: grid; place-items: center; font-style: normal; font-size: 12px; flex: none; }
.typing { align-self: flex-start; background: var(--wash); border-radius: 17px; border-bottom-left-radius: 5px; padding: 13px 14px; display: flex; gap: 4px; }
.typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-3); animation: bob 1.1s infinite; }
.typing i:nth-child(2) { animation-delay: .15s; } .typing i:nth-child(3) { animation-delay: .3s; }
@keyframes bob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
@keyframes pop { from { opacity: 0; transform: translateY(10px) scale(.94); } to { opacity: 1; transform: none; } }
.compose { display: flex; gap: 8px; padding: 12px; border-top: 1px solid var(--line); }
.compose div { flex: 1; height: 44px; border-radius: 99px; background: var(--wash); display: flex; align-items: center; padding: 0 16px; font-size: 15px; color: #767676; }
.compose b { width: 44px; height: 44px; border-radius: 50%; background: var(--field); color: var(--on); display: grid; place-items: center; transition: background .6s var(--ease); }
.compose svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }

/* sections */
.sec { border-top: 1px solid var(--line); }
.sec-head { padding: clamp(64px, 8vw, 120px) 32px clamp(36px, 4vw, 60px); display: grid; gap: 20px; max-width: 1240px; }
.sec-head h2 { margin: 0 0 0 -.03em; font-size: clamp(48px, 7.4vw, 108px); line-height: .92; letter-spacing: -.045em; font-weight: 600; text-wrap: balance; }
.sec-head h2 span, .feat h3 span, .who-card h3 span, .close h2 span { color: var(--ink-3); }
.sec-head p { margin: 0; font-size: 20px; line-height: 1.45; letter-spacing: -.01em; color: var(--ink-2); max-width: 52ch; }

/* cast */
.cast-bar { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; padding: 0 32px 28px; }
.seg { display: inline-flex; padding: 4px; background: var(--wash); border: 1px solid var(--line); border-radius: 99px; gap: 2px; }
.seg button { border: 0; background: transparent; font: 600 13.5px var(--f); color: var(--ink-2); padding: 8px 14px; border-radius: 99px; cursor: pointer; transition: background .3s, color .3s; }
.seg button[aria-pressed="true"] { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.12), 0 0 0 1px var(--line); }
.cast { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid var(--line); }
.who-card { padding: 0 0 30px; display: grid; gap: 12px; align-content: start; }
.who-card > :not(.frame) { margin-inline: 24px; }
.who-card + .who-card { border-left: 1px solid var(--line); }
.frame { aspect-ratio: 3/4; max-width: 100%; margin-bottom: 10px; position: relative; overflow: hidden; background: var(--wash); }
.frame .photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 25%; transition: transform .8s var(--ease); }
.who-card:hover .photo { transform: scale(1.04); }
.frame .fig { position: absolute; left: 50%; bottom: 8%; width: 46%; transform: translateX(-50%); display: none; }
.frame .fig .head { fill: var(--ink); }
.frame .fig .body { stroke: var(--ink); stroke-width: 7; stroke-linecap: round; fill: none; }
.cast.line .photo, .cast.own .photo { display: none; }
.cast.line .fig { display: block; }
.cast.line .frame { background: var(--field); }
.frame .fig.gd { height: auto; width: 44%; bottom: 13%; overflow: visible; z-index: 1; }
/* Something to stand on, so a hop leaves the ground rather than the frame. */
.cast.line .frame::after { content: ""; position: absolute; left: 50%; bottom: calc(13% - 5px); width: 34%; height: 10px; transform: translateX(-50%); border-radius: 50%; background: color-mix(in oklab, var(--field) 84%, #000); }
.ownph { position: absolute; inset: 10px; border: 1.5px dashed #CCCCCC; border-radius: 14px; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 16px; color: var(--ink-2); }
.ownph svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; margin-bottom: 4px; }
.ownph b { font-size: 15px; color: var(--ink); letter-spacing: -.02em; }
.ownph span { font-size: 13px; line-height: 1.35; }
.cast.own .ownph { display: flex; }
.cast.own .say { display: none; }
@keyframes wave { 0%, 100% { transform: rotate(0); } 30% { transform: rotate(-24deg); } 60% { transform: rotate(10deg); } }

/* three looks */
.looks { display: grid; grid-template-columns: repeat(3, 1fr); border-block: 1px solid var(--line); }
.look-card { padding: 0 0 40px; display: grid; gap: 10px; align-content: start; position: relative; }
.look-card > :not(.look-pic) { margin-inline: 32px; }
.look-card + .look-card { border-left: 1px solid var(--line); }
.look-pic { aspect-ratio: 1; width: 100%; overflow: hidden; background: var(--wash); position: relative; margin-bottom: 14px; display: grid; place-items: center; }
.look-pic img { width: 100%; height: 100%; object-fit: cover; object-position: center 25%; display: block; }
.look-pic.simple { background: var(--field); color: var(--on); }
.look-pic.simple > span { height: 100%; display: grid; place-items: end center; }
.look-pic.simple svg { width: auto; height: 86%; }
.look-pic.mine { width: 100%; border: 0; cursor: pointer; font-family: inherit; color: var(--ink-2); padding: 0; transition: border-color .2s, background .2s; }
.look-pic.mine:hover { background: var(--tint); }
.look-pic.mine.has { border: 0; }
.look-pic .try { display: grid; justify-items: center; gap: 6px; padding: 18px; text-align: center; }
.look-pic .try svg { width: 30px; height: 30px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; margin-bottom: 4px; }
.look-pic .try b { font-size: 20px; color: var(--ink); letter-spacing: -.02em; }
.look-pic .try small { font-size: 14px; }
.look-pic .bubble { position: absolute; left: 10px; right: 10px; bottom: 10px; background: rgba(255,255,255,.94); backdrop-filter: blur(10px); border-radius: 14px; border-bottom-left-radius: 4px; padding: 10px 12px; font-size: 13px; line-height: 1.35; text-align: left; color: var(--ink); animation: pop .55s var(--spring) both; }
.look-card h3 { margin-block: 0; font-size: 40px; font-weight: 600; letter-spacing: -.04em; line-height: 1; }
.look-card p { margin-block: 0; font-size: 17px; line-height: 1.45; color: var(--ink-2); }
.frame .tag { position: absolute; left: 12px; top: 12px; z-index: 2; background: rgba(255,255,255,.9); backdrop-filter: blur(8px); border-radius: 99px; padding: 5px 10px; font: 600 13px var(--f); color: var(--ink); }
.frame .say {
  position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 2; background: rgba(255,255,255,.94); backdrop-filter: blur(10px);
  border-radius: 14px; border-bottom-left-radius: 4px; padding: 10px 12px; font-size: 13px; line-height: 1.35;
  box-shadow: 0 10px 24px -14px rgba(0,0,0,.4); opacity: 0; transform: translateY(8px) scale(.97);
  transition: opacity .35s var(--ease), transform .5s var(--spring);
}
.who-card:hover .say, .who-card:focus-within .say, .who-card:focus .say { opacity: 1; transform: none; }
.who-card h3 { margin-block: 0; font-size: 36px; font-weight: 600; letter-spacing: -.04em; line-height: 1; }
.who-card h3 span { font-weight: 500; }
.who-card p { margin-block: 0; font-size: 16px; line-height: 1.45; color: var(--ink-2); }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chips span { font-size: 13px; font-weight: 550; padding: 5px 10px; border-radius: 99px; background: var(--wash); border: 1px solid var(--line); color: var(--ink-2); }

/* steps */
.steps { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); position: relative; }
.step { padding: 0 0 38px; display: grid; gap: 12px; align-content: start; }
.step > :not(.step-pic) { margin-inline: 32px; }
.step-pic { height: 270px; background: var(--wash); border-bottom: 1px solid var(--line); margin-bottom: 18px; display: grid; place-items: center; padding: 24px; }
.sp-form { width: 100%; max-width: 300px; display: grid; gap: 8px; }
.sp-form div { background: #fff; border-radius: 16px; padding: 12px 16px; display: grid; gap: 1px; box-shadow: 0 0 0 1px var(--line); }
.sp-form span { font-size: 14px; color: var(--ink-2); } .sp-form b { font-size: 17px; font-weight: 500; letter-spacing: -.01em; }
.sp-build { display: grid; justify-items: center; gap: 20px; }
.sp-build img { width: 148px; height: 148px; border-radius: 50%; object-fit: cover; object-position: center 16%; box-shadow: 0 0 0 5px #fff, 0 0 0 10px #0E6B50; }
.sp-build div { display: flex; gap: 14px; }
.sp-build i { width: 26px; height: 26px; border-radius: 50%; } .sp-build i.on { box-shadow: 0 0 0 3px var(--wash), 0 0 0 5px var(--ink); }
.sp-share { width: 100%; max-width: 280px; display: grid; gap: 8px; }
.sp-share div { display: flex; align-items: center; justify-content: space-between; background: #fff; border-radius: 99px; padding: 12px 12px 12px 20px; box-shadow: 0 0 0 1px var(--line); }
.sp-share b { font-size: 17px; font-weight: 500; } .sp-share i { width: 26px; height: 26px; border-radius: 50%; background: var(--ink); color: #fff; display: grid; place-items: center; font-style: normal; font-size: 14px; }
.step + .step { border-left: 1px solid var(--line); }
.step .n { font: 500 17px var(--f); color: var(--ink-2); }
.step h3 { margin: 0; font-size: clamp(28px, 2.8vw, 38px); letter-spacing: -.035em; font-weight: 600; line-height: 1.02; }
.step p { margin: 0; font-size: 17px; line-height: 1.5; color: var(--ink-2); }

/* features */
.feats { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
.feat { padding: 32px; display: grid; gap: 22px; align-content: start; border-bottom: 1px solid var(--line); }
.feat:nth-child(odd) { border-right: 1px solid var(--line); }
.feat:nth-last-child(-n+2) { border-bottom: 0; }
.feat h3 { margin: 0; font-size: clamp(32px, 3.3vw, 46px); letter-spacing: -.04em; font-weight: 600; line-height: 1; }
.feat p { margin: 0; font-size: 17px; line-height: 1.5; color: var(--ink-2); max-width: 46ch; }
.demo { height: 320px; border-radius: 0; background: var(--field); margin: -32px -32px 6px; position: relative; overflow: hidden; display: grid; place-items: center; padding: 20px; }
.card { background: #fff; border-radius: 14px; box-shadow: 0 0 0 1px rgba(0,0,0,.07), 0 14px 26px -16px rgba(0,0,0,.35); }
.demo .m { animation: none; }
.demo .m.a, .demo .m.c { background: #fff; color: var(--ink); }
.demo .m.c { background: var(--ink); color: #fff; }
.price { width: 100%; max-width: 340px; display: grid; gap: 10px; }
.price .card { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; font-size: 14px; }
.price .card span { color: var(--ink-2); }
.price .m { max-width: 100%; font-size: 16px; }
.pv { font-variant-numeric: tabular-nums; display: inline-block; transition: transform .5s var(--spring), color .3s; }
.pv.flip, .price .hi { color: var(--field); }
.pv.flip { transform: translateY(-2px) scale(1.06); }
.diary { width: 100%; max-width: 430px; padding: 16px; display: grid; grid-template-columns: 44px repeat(5, 1fr); gap: 5px; font-size: 13px; color: var(--ink-2); }
.diary .h { text-align: center; padding-bottom: 2px; }
.diary .t { text-align: right; padding-right: 6px; line-height: 30px; white-space: nowrap; }
.diary .s { height: 30px; border-radius: 8px; background: var(--wash); }
.diary .s.x { background: rgba(0,0,0,.1); }
.diary .s.new { background: var(--field); color: var(--on); font: 600 13px var(--f); display: grid; place-items: center; animation: pop .6s var(--spring) both; }
.hand { width: 100%; max-width: 340px; display: grid; gap: 8px; }
.hand .m { font-size: 16px; }
.hand .chip { justify-self: start; display: flex; gap: 8px; align-items: center; background: #fff; border-radius: 12px; padding: 8px 12px; font-size: 13px; font-weight: 600; box-shadow: 0 0 0 1px var(--line); transition: opacity .4s, transform .5s var(--spring); }
.hand .chip i { width: 8px; height: 8px; border-radius: 50%; background: var(--spark); }
.hand .chip.off { opacity: 0; transform: translateY(6px); }
.langs { width: 100%; max-width: 340px; display: grid; gap: 8px; }
.langs .m { font-size: 16px; }
.langs .fade-in { animation: fadeIn .35s var(--ease) both; }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
.langs .row { display: flex; gap: 6px; flex-wrap: wrap; }
.langs .row span { font-size: 13px; font-weight: 600; padding: 4px 9px; border-radius: 99px; background: #fff; box-shadow: 0 0 0 1px var(--line); color: var(--ink-2); transition: background .3s, color .3s; }
.langs .row span.on { background: var(--ink); color: #fff; box-shadow: none; }

/* pricing */
.plans { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--line); }
.plan { padding: 32px; display: grid; gap: 18px; align-content: start; }
.plan + .plan { border-left: 1px solid var(--line); }
.plan.best { background: var(--ink); color: #fff; }
.plan.best .pn, .plan.best li, .plan.best .pd { color: rgba(255,255,255,.72); }
.pn { font-size: 20px; font-weight: 600; letter-spacing: -.02em; color: var(--ink-2); display: flex; justify-content: space-between; align-items: center; }
.badge { font-size: 14px; font-weight: 500; letter-spacing: 0; padding: 5px 12px; border-radius: 99px; background: #fff; color: var(--ink); }
.pp { font-size: clamp(64px, 6.6vw, 94px); font-weight: 500; letter-spacing: -.055em; line-height: .9; }
.pp small { display: block; font-size: 17px; font-weight: 500; letter-spacing: 0; line-height: 1.4; opacity: .7; margin-top: 6px; min-height: 1.4em; }
.pd { font-size: 17px; color: var(--ink-2); margin: 0; }
.plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.plan li { font-size: 16px; display: flex; gap: 10px; align-items: baseline; color: var(--ink-2); }
.plan li::before { content: ""; width: 10px; height: 6px; border-left: 2px solid var(--b); border-bottom: 2px solid var(--b); transform: rotate(-45deg) translateY(-3px); flex: none; }
.plan.best li::before { border-color: #fff; }
.plan .btn { width: 100%; }
.plan.best .btn.pri { background: #fff; color: var(--ink); }
.plans-note { padding: 18px 32px; border-top: 1px solid var(--line); font-size: 15px; color: var(--ink-2); }

/* close */
.close { background: var(--ink); color: #fff; display: grid; gap: 56px; padding: clamp(64px, 8vw, 120px) 32px 0; }
.close h2 { margin: 0 0 0 -.03em; font-size: clamp(52px, 8.8vw, 130px); line-height: .9; letter-spacing: -.045em; font-weight: 600; text-wrap: balance; }
.close h2 span { color: rgba(255,255,255,.55); }
.close .ctas { margin-top: 26px; }
.close .btn.pri { background: #fff; color: var(--ink); }
.close .btn.sec { background: transparent; color: #fff; border-color: rgba(255,255,255,.25); }
.close-faces { display: grid; grid-template-columns: repeat(4, 1fr); margin-inline: -32px; }
.close-faces img { width: 100%; aspect-ratio: 4/5; object-fit: cover; object-position: center 25%; display: block; }
.foot { border-top: 1px solid var(--line); }
.foot-cols { display: grid; grid-template-columns: repeat(3, 1fr); }
.foot-cols div { padding: 34px 32px 44px; display: grid; gap: 4px; justify-items: start; align-content: start; }
.foot-cols div + div { border-left: 1px solid var(--line); }
.foot-cols b { font-size: 17px; font-weight: 500; color: var(--ink-3); margin-bottom: 8px; }
.foot-cols a { font-size: 19px; letter-spacing: -.01em; padding: 5px 0; }
.foot-cols a:hover { text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 1px; }
.bye { container-type: inline-size; overflow: hidden; border-top: 1px solid var(--line); }
.bye span { display: block; text-align: center; white-space: nowrap; font-size: 19.6cqw; font-weight: 600; letter-spacing: -.055em; line-height: .8; padding: .12em .05em .2em 0; }

@media (max-width: 1060px) {
  .cast { grid-template-columns: 1fr 1fr; }
  .who-card:nth-child(3) { border-left: 0; }
  .who-card:nth-child(n+3) { border-top: 1px solid var(--line); }
}
@media (max-width: 900px) {
  .looks { grid-template-columns: 1fr; }
  .look-card + .look-card { border-left: 0; border-top: 1px solid var(--line); }
  .links { display: none; }
  /* One column: the sentence, the stage, the list of businesses, then the rest. */
  .hero { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .hero > * { grid-column: 1 !important; grid-row: auto !important; }
  .stage { order: 1; border-left: 0; } .pick { order: 2; grid-template-columns: repeat(4, 1fr); border-bottom: 1px solid var(--line); }
  .pick button { justify-content: center; padding: 18px 8px; border-top: 0; }
  .pick button + button { border-left: 1px solid var(--line); }
  .pick b { font-size: 19px; } .pick span { display: none; }
  .hero-copy { order: 3; } .facts { order: 4; }
  .hero-copy { border-right: 0; border-bottom: 1px solid var(--line); padding-block: 26px 30px; }
  .steps, .plans { grid-template-columns: 1fr; }
  /* Stacked steps have no row to walk along. */
  .steps .gd-track { display: none; }
  .step + .step, .plan + .plan { border-left: 0; border-top: 1px solid var(--line); }
  .feats { grid-template-columns: 1fr; }
  .feat:nth-child(odd) { border-right: 0; }
  .feat:nth-last-child(2) { border-bottom: 1px solid var(--line); }
}
@media (max-width: 560px) {
  /* Owners come back on their phones, so Log in stays in the bar. */
  .top { padding: 11px 14px; gap: 8px; } .top .logo { font-size: 19px; gap: 8px; }
  .nav-cta { gap: 0; } .top .btn.sm { padding: 0 13px; }
  .foot-cols { grid-template-columns: 1fr 1fr; } .foot-cols div { padding: 26px 18px 30px; } .foot-cols div:nth-child(3) { border-left: 0; border-top: 1px solid var(--line); grid-column: 1 / -1; }
  .step > :not(.step-pic) { margin-inline: 18px; } .step-pic { height: 240px; }
  .hero-head, .hero-copy, .sec-head, .feat, .plan, .close, .facts div { padding-inline: 18px; }
  .hero h1 { font-size: 15.6vw; }
  .hero-copy > p { font-size: 18px; }
  .hero-copy .ctas .btn { width: 100%; }
  .who-card > :not(.frame), .look-card > :not(.look-pic) { margin-inline: 18px; }
  .cast-bar { padding-inline: 18px; }
  /* She used to be hidden here, on the screen most people see. Now she comes
     straight after the headline; the bar above keeps Start free in reach. */
  .hero-copy { border-bottom: 0; }
  .stage { min-height: 0; padding: 88vw 12px 12px; }
  .face { inset: 0 0 auto; height: 106vw; }
  .stage .stamp { display: none; }
  .hero-copy .gd-perch, .hero-copy .gd-perch > a { width: 100%; }
  .pick button { flex-direction: column; gap: 9px; padding: 15px 2px 13px; } .pick b { font-size: 15.5px; letter-spacing: -.02em; }
  .face-tag { left: 14px; top: 14px; bottom: auto; }
  .win { width: 100%; }
  .msgs { height: 300px; }
  .demo { margin-inline: -18px; height: 270px; }
  .close-faces { grid-template-columns: 1fr 1fr; margin-inline: -18px; }
  .cast { grid-template-columns: 1fr; }
  .who-card + .who-card { border-left: 0; border-top: 1px solid var(--line); }
  .facts { grid-template-columns: 1fr; }
  .facts div + div { border-left: 0; border-top: 1px solid var(--line); }
  .facts div { padding-block: 22px; }
  .facts b { font-size: 72px; }
}
@media (prefers-reduced-motion: reduce) {
  .al *, .al *::before, .al *::after { animation: none !important; transition-duration: .01s !important; }
  html { scroll-behavior: auto; }
}
`;
