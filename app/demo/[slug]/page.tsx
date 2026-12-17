"use client";

/**
 * The page a patient lands on. This is also the page a prospect judges.
 *
 * Direction (December 2026): the same system as Automology's own pages, with
 * the business's colour in place of ours. Black ink on white, heavy tight type,
 * thin rules instead of floating cards, and the conversation set on a dotted
 * stage so it reads as the thing to use. The business's colour (--c) is the
 * only accent: their button, their customer's bubbles, their prices on hover.
 * The earlier version washed a blurred gradient from that colour across the
 * corner; the brief rules soft gradient washes out, so it is gone.
 *
 * Fully white-labelled from the database. Four languages; Arabic mirrors the
 * entire layout. All of the behaviour below is unchanged; only the
 * presentation is new.
 */

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  LANGUAGES, COPY, isRtl, fill, detectLang, type LangCode,
} from "@/lib/i18n";
import { BrushMan } from "@/components/BrushMan";
import { AgentFace } from "@/components/AgentFace";
import { LiveFigure, GUIDE_CSS, type Mood } from "@/components/Guide";
import { lookImage, tradeFor, type Look } from "@/lib/looks";
import { useVoice } from "@/lib/voice";

type Service = {
  name: string; description: string | null;
  price: number | null; currency: string; minutes: number | null;
};
type Config = {
  business_name: string; agent_name: string; color: string;
  logo_url: string | null; subtitle: string; tagline: string | null;
  address: string | null; map_url: string | null; phone: string | null;
  timezone: string; vertical: string;
  hours: Record<string, [string, string] | null> | null;
  greeting: string; suggestions: string[]; services: Service[];
  look?: Look;
};
type Msg = { role: "user" | "agent"; text: string };

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export default function PublicPage({ params }: { params: { slug: string } }) {
  const slug = params.slug;

  // A ?agent= in the link reaches a specific public agent — a business with
  // more than one receptionist hands out a direct link to each. Read once on
  // mount; the chat route refuses an internal slug, so a tampered link can only
  // ever reach a public agent, never a staff-only one.
  const [agentParam] = useState<string | null>(() => {
    try { return typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("agent") : null; }
    catch { return null; }
  });
  // The link names who you START with. We send it only on the first turn; after
  // that the conversation owns the agent, so a handover to a colleague sticks
  // instead of being overridden back to the one named in the URL.
  const pinnedAgent = useRef<string | null>(agentParam);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [lang, setLang] = useState<LangCode>("en");
  const [langOpen, setLangOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [heroInput, setHeroInput] = useState("");
  const [busy, setBusy] = useState(false);
  // A moment after a reply lands, for the Simple figure to react to it.
  const [flash, setFlash] = useState<null | "replied" | "booked">(null);
  const flashTimer = useRef<number>();
  const [session, setSession] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  // On a phone the conversation is a full-screen sheet, opened from a bar that
  // stays at the bottom of the screen. Scrolling past a chat card to find it,
  // then typing into a box squeezed under the price list, was the weakest
  // part of the page on the device most customers use.
  const [phone, setPhone] = useState(false);
  const [sheet, setSheet] = useState(false);
  // Whether the chat card is on screen; on a computer the bar only appears
  // once it has scrolled away.
  const [stageSeen, setStageSeen] = useState(true);

  const t = COPY[lang];
  const rtl = isRtl(lang);

  // Talk instead of type, and hear the reply. The customer's choice, kept on
  // their device; reading aloud starts off.
  const voice = useVoice(lang);
  const [sound, setSound] = useState(false);
  const soundRef = useRef(false);
  const speakRef = useRef(voice.speak);
  speakRef.current = voice.speak;
  useEffect(() => {
    try { const on = localStorage.getItem("automology-sound") === "1"; setSound(on); soundRef.current = on; } catch { /* private mode */ }
  }, []);
  function toggleSound() {
    const on = !sound;
    setSound(on); soundRef.current = on;
    try { localStorage.setItem("automology-sound", on ? "1" : "0"); } catch { /* private mode */ }
    if (on) voice.unlock(); else voice.hush();
  }

  useEffect(() => { setLang(detectLang()); }, []);

  useEffect(() => {
    let live = true;
    const q = `slug=${encodeURIComponent(slug)}`
      + (agentParam ? `&agent=${encodeURIComponent(agentParam)}` : "");
    fetch(`/api/widget-config?${q}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((c: Config) => {
        if (live) { setCfg(c); setMessages([{ role: "agent", text: c.greeting }]); }
      })
      .catch(() => { if (live) setCfg(null); });
    return () => { live = false; };
  }, [slug, agentParam]);

  useEffect(() => {
    const key = `automology-session-${slug}`;
    let s = "";
    try {
      s = localStorage.getItem(key) ?? "";
      if (!s) { s = `web-${Math.random().toString(36).slice(2)}-${Date.now()}`; localStorage.setItem(key, s); }
    } catch { s = `web-${Math.random().toString(36).slice(2)}`; }
    setSession(s);
  }, [slug]);

  useEffect(() => {
    if (chatOpen || sheet) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy, chatOpen, sheet]);

  useEffect(() => {
    const m = window.matchMedia("(max-width: 900px)");
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setStageSeen(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [cfg]);

  // The sheet is a history entry, so the phone's Back button closes it rather
  // than leaving the page, which is what people press to get out of a chat.
  useEffect(() => {
    const on = () => setSheet(false);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  // While the sheet is open the page behind it must not scroll, and the sheet
  // follows the visible viewport so the keyboard never covers the input.
  useEffect(() => {
    if (!sheet) return;
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const vv = window.visualViewport;
    const root = document.documentElement;
    const fit = () => {
      if (!vv) return;
      root.style.setProperty("--vvh", `${vv.height}px`);
      root.style.setProperty("--vvt", `${vv.offsetTop}px`);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      document.body.style.overflow = body;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvt");
    };
  }, [sheet]);

  function openChat() {
    if (phone) {
      if (!sheet) { history.pushState({ rxSheet: 1 }, ""); setSheet(true); }
      return;
    }
    // On a computer the chat is already on the page: bring it back and type.
    stageRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 450);
  }
  function talk() {
    voice.listen((text, final) => {
      setInput(text);
      if (final) send(text);
    });
  }
  function closeChat() {
    voice.hush();
    if (history.state?.rxSheet) history.back(); else setSheet(false);
  }

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }, [lang, rtl]);

  const status = useMemo(() => {
    if (!cfg?.hours) return null;
    const tz = cfg.timezone || "Asia/Kuala_Lumpur";
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date());
    const wd = parts.find(p => p.type === "weekday")?.value ?? "Mon";
    const nowMin = Number(parts.find(p => p.type === "hour")?.value ?? 0) * 60
                 + Number(parts.find(p => p.type === "minute")?.value ?? 0);
    const idx = Math.max(0, ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(wd));
    const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

    const today = cfg.hours[DAY_KEYS[idx]];
    if (today) {
      const [open, close] = today;
      if (nowMin >= toMin(open) && nowMin < toMin(close))
        return { open: true, text: fill(t.closesAt, { time: close }) };
      if (nowMin < toMin(open))
        return { open: false, text: fill(t.opensAt, { day: t.today.toLowerCase(), time: open }) };
    }
    for (let i = 1; i <= 7; i++) {
      const k = DAY_KEYS[(idx + i) % 7];
      const h = cfg.hours[k];
      if (h) return { open: false, text: fill(t.opensAt, { day: t.days[DAY_KEYS.indexOf(k)], time: h[0] }) };
    }
    return { open: false, text: t.closedNow };
  }, [cfg, t]);

  // Held in a ref because busy only changes on the next render: a tap on
  // Send and Enter in the same instant both saw busy as false and sent twice.
  const sending = useRef(false);
  const send = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean || busy || sending.current || !session) return;
    sending.current = true;
    setChatOpen(true);
    setMessages(m => [...m, { role: "user", text: clean }]);
    setInput(""); setHeroInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Only the first turn names the agent (see pinnedAgent above).
        body: JSON.stringify({ slug, session, message: clean, agent: pinnedAgent.current ?? undefined }),
      });
      const d = await res.json();
      // Spent the pin: the conversation owns the agent from here on.
      pinnedAgent.current = null;
      setMessages(m => [...m, { role: "agent", text: d.reply ?? fallbackText(d.error) }]);
      if (soundRef.current && d.reply) speakRef.current(d.reply);
      window.clearTimeout(flashTimer.current);
      setFlash(d.booked ? "booked" : "replied");
      flashTimer.current = window.setTimeout(() => setFlash(null), d.booked ? 3400 : 1600);
    } catch {
      setMessages(m => [...m, { role: "agent", text: fallbackText() }]);
    } finally { setBusy(false); sending.current = false; }
  }, [busy, session, slug, agentParam]);

  if (!cfg) return (
    <div className="rx-loading" role="status" aria-label="Loading">
      <i /><i /><i />
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS }} />
    </div>
  );

  const C = cfg.color || "#3A2EFF";
  // A business that chose the Simple look gets the figure that reacts to the
  // conversation; a portrait or photo stays a still image for now.
  const simple = !lookImage(cfg.look);
  const mood: Mood = busy ? "thinking"
    : voice.listening ? "listening"
    : voice.speaking ? "replied"
    : flash ?? ((input.trim() || heroInput.trim()) ? "listening" : "idle");
  void heroInput;

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="rx" data-look={simple ? "simple" : "face"}
         style={{ "--c": C } as React.CSSProperties}>
      {/* The calm theme's serif is loaded here, only when it is used, rather
          than in the root layout where every page would pay for it. */}
      {!simple && <link rel="stylesheet" href={CALM_FONT} />}
      <div className="rx-shell">
        {/* ── header ─────────────────────────────────────────── */}
        <header className="rx-head">
          <div className="rx-brand">
            {cfg.logo_url && <img src={cfg.logo_url} alt="" className="rx-logo" />}
            <span className="rx-word">{cfg.business_name}</span>
            {status && (
              <span className={`rx-hpill ${status.open ? "on" : ""}`}>
                <span className="rx-dot" />{status.open ? t.openNow : t.closedNow}
              </span>
            )}
          </div>

          <div className="rx-langwrap">
            <button className="rx-langbtn" onClick={() => setLangOpen(o => !o)} aria-expanded={langOpen}>
              {LANGUAGES.find(l => l.code === lang)?.label} <span className="rx-caret">▾</span>
            </button>
            {langOpen && (
              <div className="rx-langmenu">
                {LANGUAGES.map(l => (
                  <button key={l.code} className={l.code === lang ? "sel" : ""}
                          onClick={() => { setLang(l.code); setLangOpen(false); }}>
                    {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* ── hero: copy left, live chat right ───────────────── */}
        <section className="rx-hero">
          <div className="rx-copy">
            {cfg.tagline && <p className="rx-eyebrow">{cfg.tagline}</p>}
            <h1 className="rx-h1">{t.askUs}</h1>
            <p className="rx-lede">{fill(t.chatWith, { name: cfg.agent_name })} — {t.poweredNote}</p>
            <div className="rx-cta">
              <button className="rx-btn" onClick={openChat}>
                {fill(t.chatWith, { name: cfg.agent_name })}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>
            {cfg.suggestions.length > 0 && (
              <div className="rx-chips">
                {cfg.suggestions.slice(0, 3).map(q => (
                  <button key={q} className="rx-chip" onClick={() => { if (phone) openChat(); send(q); }}>{q}</button>
                ))}
              </div>
            )}
          </div>

          <div className="rx-stage" ref={stageRef}>
          <BrushMan className="rx-stage-man" />
          {/* The receptionist herself, beside the conversation she is having. */}
          <figure className="rx-face">
            {simple
              ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={150} height={188} radius={20}
                            figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                            trade={tradeFor(cfg.vertical)} />
              : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={176} tall radius={22} />}
            <figcaption>
              <i className={busy ? "busy" : ""} />{busy ? "Typing…" : cfg.agent_name}
            </figcaption>
          </figure>
          <div className={`rx-chat ${sheet ? "sheet" : ""}`} role={sheet ? "dialog" : undefined}
               aria-modal={sheet || undefined} aria-label={sheet ? cfg.agent_name : undefined}>
            {/* The business's own Simple man, stamped huge behind the
                conversation. Fixed to the card, so it stays put while the
                messages scroll over it. */}
            <div className="rx-bg"><BrushMan /></div>
            <div className="rx-chat-top">
              {simple
                ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={40} height={40} radius={12}
                              figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                              trade={tradeFor(cfg.vertical)} />
                : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={40} radius={12} />}
              <div>
                <div className="rx-who">{cfg.agent_name}</div>
                <div className="rx-csub"><span className="rx-dot on" /> {busy ? "…" : t.poweredNote}</div>
              </div>
              <div className="rx-tools">
                {voice.canSpeak && (
                  <button className={`rx-snd ${sound ? "on" : ""}`} onClick={toggleSound}
                          aria-pressed={sound} aria-label={t.soundOn} title={sound ? t.soundOn : t.soundOff}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                      {sound
                        ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        : <path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
                    </svg>
                  </button>
                )}
                <button className="rx-x" onClick={closeChat} aria-label={t.close}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
                </button>
              </div>
            </div>
            <div className="rx-log">
              {/* On a phone the sheet opens on a mostly empty screen, so the
                  receptionist greets the customer in person first. Hidden
                  once the conversation starts, and on the desktop card. */}
              {messages.length === 1 && (
                <div className="rx-hello" aria-hidden>
                  {simple
                    ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={112} height={136} radius={28}
                                  figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                                  trade={tradeFor(cfg.vertical)} />
                    : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={112} tall radius={28} />}
                  <b>{cfg.agent_name}</b>
                  <span>{cfg.business_name}</span>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={i} className={`rx-row ${m.role === "user" ? "u" : "a"}`}>
                  <div className={`rx-b ${m.role === "user" ? "u" : "a"}`}>{m.text}</div>
                </div>
              ))}
              {/* Until the customer has said anything, the common questions sit
                  right under the greeting: one tap, no typing. */}
              {messages.length === 1 && !busy && cfg.suggestions.length > 0 && (
                <div className="rx-qs">
                  {cfg.suggestions.slice(0, 3).map(q => (
                    <button key={q} onClick={() => send(q)}>{q}</button>
                  ))}
                </div>
              )}
              {busy && <div className="rx-row a"><div className="rx-b a rx-typing"><i /><i /><i /></div></div>}
              <div ref={endRef} />
            </div>
            <div className="rx-foot">
              <input ref={inputRef} value={input} disabled={busy}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
                placeholder={voice.listening ? t.listening : voice.blocked ? t.micBlocked : t.typeMessage} aria-label={t.typeMessage} />
              {/* With nothing typed, the button is a microphone, as in the
                  messaging apps customers already use. */}
              {voice.canListen && !input.trim() && !busy
                ? <button className={`rx-go mic ${voice.listening ? "on" : ""}`} onClick={talk}
                          aria-pressed={voice.listening} aria-label={voice.listening ? t.listening : t.speak}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  </button>
                : <button className="rx-go" onClick={() => send(input)} disabled={busy || !input.trim()} aria-label={t.send}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </button>}
            </div>
          </div>
          </div>
        </section>

        {/* ── info band ──────────────────────────────────────── */}
        {(cfg.services.length > 0 || cfg.hours || cfg.address || cfg.phone) && (
          <section className="rx-band">
            {cfg.services.length > 0 && (
              <div className="rx-svc">
                <p className="rx-lbl">{t.services}</p>
                {cfg.services.map(s => (
                  <button key={s.name} className="rx-item" onClick={() => send(s.name)}>
                    <span className="rx-item-l">
                      <span className="rx-item-n">{s.name}</span>
                      {s.description && <span className="rx-item-d">{s.description}</span>}
                    </span>
                    <span className="rx-item-r">
                      <span className="rx-item-p">
                        {s.price != null ? `${s.currency} ${Number(s.price).toFixed(0)}` : t.askAboutIt}
                      </span>
                      {s.minutes && <span className="rx-item-m">{fill(t.minutes, { n: s.minutes })}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {cfg.hours && (
              <div>
                <p className="rx-lbl">{t.hours}</p>
                <div className="rx-sched">
                  {DAY_KEYS.map((k, i) => {
                    const h = cfg.hours![k];
                    return (
                      <div key={k} className="rx-srow">
                        <span className="rx-k">{t.days[i]}</span>
                        <span className={`rx-v ${h ? "" : "off"}`}>{h ? `${h[0]} – ${h[1]}` : t.closedNow}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(cfg.address || cfg.phone) && (
              <div>
                <p className="rx-lbl">{t.findUs}</p>
                <p className="rx-addr">
                  {cfg.address}
                  {cfg.map_url && <>{cfg.address ? <br /> : null}<a href={cfg.map_url} target="_blank" rel="noreferrer">{t.findUs} ↗</a></>}
                  {cfg.phone && <><br /><a href={`tel:${cfg.phone.replace(/\s/g, "")}`}>{cfg.phone}</a></>}
                </p>
              </div>
            )}
          </section>
        )}
      </div>

      {/* The way back into the conversation from anywhere on the page. On a
          phone it is always there; on a computer only once the chat card has
          scrolled away. The figure on it gives a small jump as the page is
          scrolled down, at most every few seconds. */}
      {((phone && !sheet) || (!phone && !stageSeen)) && (
        <button className="rx-dock" onClick={openChat}>
          {simple
            ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={44} height={44} radius={14}
                          figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                          trade={tradeFor(cfg.vertical)} hopOnScroll />
            : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={44} radius={14} live />}
          <span className="rx-dock-t">
            <b>{fill(t.chatWith, { name: cfg.agent_name })}</b>
            <small>{t.typeMessage}</small>
          </span>
          <span className="rx-dock-go" aria-hidden>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </span>
        </button>
      )}

      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS }} />
    </div>
  );
}

function fallbackText(error?: string) {
  if (error === "origin_not_allowed") return "This chat isn't enabled for this site yet.";
  return "Give me a moment — I'll have someone get back to you.";
}

/**
 * Two atmospheres, chosen by the look rather than by a separate setting.
 *
 * Simple is the drawn figure, and its page is bold and lively to match: heavy
 * grotesque headings, springy motion, a dotted stage. A real face, whether one
 * of the portraits or the business's own photo, sits badly in that; it reads
 * like a person standing in a cartoon. So a face gets the calm theme: a light
 * serif for the headings, softer shapes, a wash of the business's colour
 * instead of the dot grid, quieter motion, and the face a little larger,
 * because it is the point of the page.
 *
 * Only presentation changes. Same layout, same words, same behaviour, so a
 * business switching looks never finds anything missing.
 */
const CALM_FONT = "https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap";

const CSS = `
.rx {
  --ink: #0B0B14; --ink-2: #55556A; --ink-3: #9C9CB0; --line: #E6E6EE; --wash: #F5F5F9; --ok: #1DB45A;
  /* --c is the business's colour, set inline */
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  min-height: 100vh; background: #fff; color: var(--ink);
  font-family: "Bricolage Grotesque", system-ui, -apple-system, "Segoe UI", sans-serif;
  line-height: 1.5; overflow-x: hidden;
}
.rx-loading { min-height: 100vh; display: flex; align-items: center; justify-content: center; gap: 6px; background: #fff; }
.rx-loading i { width: 8px; height: 8px; border-radius: 50%; background: #9C9CB0; animation: rxBob 1.1s infinite; }
.rx-loading i:nth-child(2) { animation-delay: .15s; } .rx-loading i:nth-child(3) { animation-delay: .3s; }

.rx-shell { max-width: 1200px; margin: 0 auto; border-inline: 1px solid var(--line); min-height: 100vh; }

/* header */
.rx-head {
  position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 16px;
  padding: 14px clamp(18px, 3vw, 28px); border-bottom: 1px solid var(--line);
  background: rgba(255,255,255,.85); backdrop-filter: blur(16px) saturate(170%); -webkit-backdrop-filter: blur(16px) saturate(170%);
}
.rx-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.rx-logo { width: 34px; height: 34px; border-radius: 10px; object-fit: cover; }
.rx-word { font-size: 19px; font-weight: 760; letter-spacing: -.04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rx-hpill {
  display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; font-size: 12.5px; font-weight: 600;
  color: var(--ink-2); border: 1px solid var(--line); border-radius: 99px; padding: 4px 11px;
}
.rx-dot { width: 7px; height: 7px; border-radius: 50%; background: #C9C9D6; flex: none; }
.rx-dot.on { background: var(--ok); animation: rxPulse 2s infinite; }
.rx-langwrap { position: relative; margin-inline-start: auto; }
.rx-langbtn {
  font: inherit; font-size: 14px; font-weight: 600; color: var(--ink); height: 38px; padding: 0 14px;
  background: #fff; border: 1px solid var(--line); border-radius: 10px; cursor: pointer; display: flex; align-items: center; gap: 8px;
  transition: border-color .2s;
}
.rx-langbtn:hover { border-color: var(--ink); }
.rx-caret { font-size: 9px; color: var(--ink-3); }
.rx-langmenu {
  position: absolute; top: calc(100% + 8px); inset-inline-end: 0; min-width: 180px; padding: 6px;
  background: #fff; border-radius: 14px; z-index: 40; animation: rxPop .3s var(--spring) both; transform-origin: top right;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 24px 40px -16px rgba(11,11,20,.35);
}
.rx-langmenu button {
  display: block; width: 100%; text-align: start; background: none; border: 0; border-radius: 9px;
  padding: 10px 12px; font: inherit; font-size: 14px; cursor: pointer; color: var(--ink);
}
.rx-langmenu button:hover { background: var(--wash); }
.rx-langmenu button.sel { background: var(--ink); color: #fff; font-weight: 650; }

/* hero: copy on the left, the conversation on a dotted stage on the right */
.rx-hero { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px solid var(--line); }
@media (max-width: 900px) { .rx-hero { grid-template-columns: 1fr; } }
.rx-copy { padding: clamp(40px, 7vw, 88px) clamp(20px, 3vw, 32px) clamp(36px, 5vw, 64px); display: flex; flex-direction: column; justify-content: center; animation: rxIn .7s var(--ease) both; }
.rx-eyebrow {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; margin: 0 0 22px;
  font-size: 13.5px; font-weight: 550; color: var(--ink-2); border: 1px solid var(--line); border-radius: 99px; padding: 5px 14px 5px 6px;
}
.rx-eyebrow::before { content: ""; width: 18px; height: 18px; border-radius: 50%; background: var(--c); }
.rx-h1 { font-size: clamp(44px, 6vw, 80px); font-weight: 780; letter-spacing: -.05em; line-height: .94; margin: 0; max-width: 12ch; text-wrap: balance; }
.rx-lede { font-size: clamp(16.5px, 1.6vw, 18.5px); color: var(--ink-2); margin: 22px 0 30px; max-width: 42ch; line-height: 1.5; }
.rx-cta { display: flex; flex-wrap: wrap; gap: 10px; }
.rx-btn {
  font: inherit; font-size: 15.5px; font-weight: 650; letter-spacing: -.01em; cursor: pointer; border: 0; border-radius: 12px;
  height: 50px; padding: 0 22px; display: inline-flex; align-items: center; gap: 10px; background: var(--c); color: #fff;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.22), 0 12px 26px -12px color-mix(in oklab, var(--c) 80%, transparent);
  transition: transform .45s var(--spring), filter .2s;
}
.rx-btn:hover { transform: translateY(-2px); filter: brightness(1.08); }
.rx-btn:active { transform: scale(.97); transition-duration: .1s; }
.rx-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 26px; }
.rx-chip {
  font: inherit; font-size: 14px; font-weight: 500; color: var(--ink); background: #fff; border: 1px solid var(--line);
  border-radius: 12px; padding: 9px 14px; cursor: pointer; text-align: start;
  transition: transform .45s var(--spring), border-color .2s;
}
.rx-chip:hover { border-color: var(--ink); transform: translateY(-1px); }
.rx-chip:active { transform: scale(.97); }

.rx-stage {
  padding: clamp(24px, 4vw, 48px) clamp(16px, 3vw, 36px); display: grid; place-items: center; border-inline-start: 1px solid var(--line);
  background: radial-gradient(circle at 1px 1px, rgba(11,11,20,.12) 1px, transparent 1.5px) 0 0/20px 20px, var(--wash);
}
@media (max-width: 900px) { .rx-stage { border-inline-start: 0; border-top: 1px solid var(--line); } }
.rx-stage { grid-template-columns: auto minmax(0, 480px); gap: 14px; align-items: end; justify-content: center; }
.rx-face { position: relative; margin: 0 0 18px; border-radius: 20px; animation: rxIn .8s var(--ease) both;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 24px 40px -20px rgba(11,11,20,.45); }
.rx-face figcaption {
  position: absolute; left: 8px; bottom: 8px; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
  border-radius: 99px; background: rgba(255,255,255,.9); backdrop-filter: blur(8px); font-size: 12px; font-weight: 650;
}
.rx-face figcaption i { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); animation: rxPulse 2s infinite; }
.rx-face figcaption i.busy { background: var(--c); }
@media (max-width: 1100px) { .rx-stage { grid-template-columns: minmax(0, 480px); } .rx-face { display: none; } }
.rx-chat {
  width: 100%; max-width: 480px; background: #fff; border-radius: 22px; overflow: hidden; display: flex; flex-direction: column;
  height: clamp(420px, 62vh, 540px); animation: rxIn .8s var(--ease) .1s both;
  box-shadow: 0 0 0 1px rgba(11,11,20,.07), 0 40px 70px -30px rgba(11,11,20,.4), 0 14px 28px -14px rgba(11,11,20,.18);
}
.rx-chat-top { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.rx-ava { width: 40px; height: 40px; border-radius: 12px; flex: none; color: #fff; font-weight: 760; font-size: 17px; display: grid; place-items: center; background: var(--c); }
.rx-who { font-weight: 700; font-size: 15.5px; letter-spacing: -.02em; }
.rx-csub { font-size: 12.5px; color: var(--ink-2); display: flex; align-items: center; gap: 6px; margin-top: 1px; }
.rx-log { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 8px; scrollbar-width: thin; }
.rx-row { display: flex; }
.rx-row.u { justify-content: flex-end; }
.rx-row.a { justify-content: flex-start; }
.rx-b { max-width: 84%; font-size: 15px; line-height: 1.45; padding: 10px 14px; border-radius: 18px; white-space: pre-wrap; animation: rxPop .5s var(--spring) both; }
.rx-b.a { background: var(--wash); color: var(--ink); border-end-start-radius: 5px; transform-origin: bottom left; }
.rx-b.u { background: var(--c); color: #fff; border-end-end-radius: 5px; transform-origin: bottom right; }
.rx-typing { display: flex; gap: 4px; align-items: center; padding: 14px; }
.rx-typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--ink-3); animation: rxBob 1.1s infinite; }
.rx-typing i:nth-child(2) { animation-delay: .15s; } .rx-typing i:nth-child(3) { animation-delay: .3s; }
.rx-foot { display: flex; align-items: center; gap: 8px; padding: 12px; border-top: 1px solid var(--line); }
.rx-foot input {
  flex: 1; min-width: 0; height: 44px; border: 1px solid transparent; border-radius: 12px; padding: 0 14px;
  font: inherit; font-size: 15px; background: var(--wash); color: var(--ink); transition: border-color .2s, background .2s;
}
.rx-foot input:focus { outline: none; background: #fff; border-color: var(--c); }
.rx-foot input::placeholder { color: var(--ink-3); }
.rx-go {
  width: 44px; height: 44px; flex: none; border: 0; border-radius: 12px; cursor: pointer; color: #fff; background: var(--ink);
  display: grid; place-items: center; transition: transform .4s var(--spring), background .2s;
}
.rx-go:hover:not(:disabled) { background: var(--c); }
.rx-go:active:not(:disabled) { transform: scale(.9); }
.rx-go:disabled { opacity: .3; cursor: default; }
[dir="rtl"] .rx-go svg, [dir="rtl"] .rx-btn svg { transform: scaleX(-1); }

/* info band: three columns divided by rules */
.rx-band { display: grid; grid-template-columns: 1.4fr .8fr .8fr; }
.rx-band > div { padding: clamp(28px, 4vw, 44px) clamp(20px, 3vw, 32px) 56px; }
.rx-band > div + div { border-inline-start: 1px solid var(--line); }
@media (max-width: 760px) { .rx-band { grid-template-columns: 1fr; } .rx-band > div + div { border-inline-start: 0; border-top: 1px solid var(--line); } }
.rx-lbl { font: 500 11px "Geist Mono", ui-monospace, monospace; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); margin: 0 0 16px; }
.rx-item {
  width: 100%; text-align: start; background: none; border: 0; cursor: pointer; font: inherit; color: inherit;
  display: flex; gap: 14px; align-items: baseline; padding: 14px 0; border-bottom: 1px solid var(--line);
}
.rx-item:first-of-type { border-top: 1px solid var(--line); }
.rx-item-l { min-width: 0; }
.rx-item-n { display: block; font-weight: 650; font-size: 16px; letter-spacing: -.015em; transition: color .2s; }
.rx-item:hover .rx-item-n { color: var(--c); }
.rx-item-d { display: block; font-size: 13.5px; color: var(--ink-2); margin-top: 3px; }
.rx-item-r { margin-inline-start: auto; text-align: end; white-space: nowrap; }
.rx-item-p { display: block; font-weight: 700; font-size: 16px; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.rx-item-m { display: block; font-size: 12.5px; color: var(--ink-3); margin-top: 2px; }
.rx-sched { display: flex; flex-direction: column; }
.rx-srow { display: flex; justify-content: space-between; gap: 12px; font-size: 14.5px; padding: 7px 0; border-bottom: 1px solid var(--line); }
.rx-k { color: var(--ink-2); }
.rx-v { font-variant-numeric: tabular-nums; font-weight: 550; text-align: end; }
.rx-v.off { color: var(--ink-3); font-weight: 400; }
.rx-addr { font-size: 15px; color: var(--ink-2); line-height: 1.7; margin: 0; }
.rx-addr a { color: var(--ink); font-weight: 650; text-decoration: underline; text-decoration-color: var(--c); text-decoration-thickness: 2px; text-underline-offset: 3px; }

.rx :focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }

/* quick questions inside the chat, before the first message */
.rx-qs { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 2px; animation: rxIn .5s var(--ease) .15s both; }
.rx-qs button {
  font: inherit; font-size: 14px; font-weight: 550; color: var(--c); background: #fff; cursor: pointer; text-align: start;
  border: 1.5px solid color-mix(in oklab, var(--c) 35%, #fff); border-radius: 99px; padding: 8px 14px;
  transition: background .2s, border-color .2s, transform .3s var(--spring);
}
.rx-qs button:hover { background: color-mix(in oklab, var(--c) 8%, #fff); border-color: var(--c); }
.rx-qs button:active { transform: scale(.96); }
.rx-hello { display: none; }
.rx-tools { margin-inline-start: auto; display: flex; gap: 6px; }
.rx-snd { width: 40px; height: 40px; border: 0; border-radius: 12px; background: var(--wash); color: var(--ink-2); cursor: pointer; display: grid; place-items: center; transition: background .2s, color .2s; }
.rx-snd.on { background: var(--c); color: #fff; }
.rx-go.mic { background: var(--ink); }
.rx-go.mic.on { background: #E5484D; animation: rxMic 1.3s ease-out infinite; }
@keyframes rxMic { 0% { box-shadow: 0 0 0 0 rgba(229,72,77,.55); } 100% { box-shadow: 0 0 0 14px rgba(229,72,77,0); } }
.rx-x { display: none; width: 40px; height: 40px; border: 0; border-radius: 12px; background: var(--wash); color: var(--ink); cursor: pointer; place-items: center; }

/* the bar that brings the chat back */
.rx-dock {
  position: fixed; z-index: 50; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom)); transform: translateX(-50%);
  width: min(440px, calc(100% - 24px)); display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 8px;
  background: rgba(255,255,255,.92); backdrop-filter: blur(18px) saturate(180%); -webkit-backdrop-filter: blur(18px) saturate(180%);
  border: 0; border-radius: 22px; cursor: pointer; font: inherit; color: var(--ink); text-align: start;
  box-shadow: 0 0 0 1px rgba(11,11,20,.08), 0 18px 40px -16px rgba(11,11,20,.45);
  animation: rxDock .6s var(--spring) both;
}
.rx-dock:active { transform: translateX(-50%) scale(.98); }
.rx-dock-t { display: grid; min-width: 0; flex: 1; }
.rx-dock-t b { font-size: 15.5px; font-weight: 700; letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rx-dock-t small { font-size: 13px; color: var(--ink-3); }
.rx-dock-go { width: 44px; height: 44px; flex: none; border-radius: 15px; background: var(--c); color: #fff; display: grid; place-items: center; }
[dir="rtl"] .rx-dock-go svg { transform: scaleX(-1); }
@keyframes rxDock { from { opacity: 0; transform: translate(-50%, 24px); } to { opacity: 1; transform: translateX(-50%); } }

/* phones: the chat is a full-screen sheet rather than a card on the page */
@media (max-width: 900px) {
  .rx-stage { padding: 0; border: 0; background: none; display: block; }
  .rx-chat:not(.sheet) { display: none; }
  .rx-chat.sheet {
    position: fixed; left: 0; right: 0; top: var(--vvt, 0); z-index: 60; max-width: none;
    height: var(--vvh, 100dvh); border-radius: 0; box-shadow: none; animation: rxSheet .42s var(--ease) both;
  }
  .rx-chat.sheet .rx-chat-top { padding: 12px 12px 12px 14px; padding-top: calc(12px + env(safe-area-inset-top)); }
  .rx-chat.sheet .rx-x { display: grid; }
  .rx-chat.sheet .rx-hello { display: grid; justify-items: center; gap: 2px; padding: 28px 0 22px; animation: rxIn .6s var(--ease) .1s both; }
  .rx-chat.sheet .rx-hello > :first-child { margin-bottom: 12px; box-shadow: 0 18px 34px -20px color-mix(in oklab, var(--c) 70%, transparent); }
  .rx-hello b { font-size: 22px; font-weight: 760; letter-spacing: -.03em; }
  .rx-hello span { font-size: 14px; color: var(--ink-3); }
  .rx[data-look="face"] .rx-hello b { font-family: var(--serif); font-weight: 400; font-size: 28px; letter-spacing: 0; }
  .rx-chat.sheet .rx-log { padding: 16px 14px; }
  .rx-chat.sheet .rx-b { font-size: 16px; }
  .rx-chat.sheet .rx-foot { padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
  /* 16px or iOS zooms the whole page in when the box is tapped. */
  .rx-foot input { font-size: 16px; height: 48px; border-radius: 16px; }
  .rx-go { width: 48px; height: 48px; border-radius: 16px; background: var(--c); }
  /* Room at the bottom so the bar never covers the last line of the page. */
  .rx-shell { padding-bottom: 92px; }
}
@keyframes rxSheet { from { transform: translateY(100%); } to { transform: none; } }

/* The stamped backdrop, after the beach-club panels Tarek liked: a full
   field of the business colour with its Simple man one shade lighter,
   huge and cropped by the edge. The chat card floats on it in white, with
   a paler stamp of its own behind the messages. Faint tints were tried
   first and simply vanished. */
.rx-stage { position: relative; overflow: hidden; isolation: isolate; background: var(--c); }
.rx-stage-man { position: absolute; z-index: -1; left: -16%; top: -6%; height: 150%; width: auto;
  color: color-mix(in oklab, var(--c) 84%, #fff); transform: rotate(6deg); pointer-events: none; }
.rx-stage .rx-face { box-shadow: 0 0 0 1px rgba(255,255,255,.18), 0 30px 50px -24px rgba(0,0,0,.45); }
.rx-chat { position: relative; isolation: isolate; }
.rx-bg { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none;
  background: color-mix(in oklab, var(--c) 9%, #fff); }
.rx-bg svg { position: absolute; right: -24%; bottom: -14%; height: 112%; width: auto;
  color: color-mix(in oklab, var(--c) 24%, #fff); transform: rotate(-8deg); }
.rx-chat-top { background: rgba(255,255,255,.84); backdrop-filter: blur(14px) saturate(160%); -webkit-backdrop-filter: blur(14px) saturate(160%); }
.rx-foot { background: #fff; }
.rx-b.a { background: #fff; box-shadow: 0 1px 2px rgba(11,11,20,.06), 0 6px 16px -10px rgba(11,11,20,.2); }
@media (max-width: 900px) {
  /* The stage must not form its own layer on a phone, or the full-screen
     chat sheet inside it is trapped beneath the sticky page header. */
  .rx .rx-stage, .rx[data-look="face"] .rx-stage { background: none; overflow: visible; isolation: auto; position: static; }
  .rx-stage-man { display: none; }
  .rx-bg { background: color-mix(in oklab, var(--c) 12%, #fff); }
  .rx-bg svg { right: -36%; bottom: -8%; height: 94%; color: color-mix(in oklab, var(--c) 25%, #fff); }
}

/* calm theme, for a realistic or uploaded face */
.rx[data-look="face"] { --serif: "Instrument Serif", Georgia, "Times New Roman", serif; }
.rx[data-look="face"] .rx-word { font-family: var(--serif); font-weight: 400; font-size: 23px; letter-spacing: -.01em; }
.rx[data-look="face"] .rx-h1 { font-family: var(--serif); font-weight: 400; letter-spacing: -.025em; line-height: 1; font-size: clamp(50px, 6.6vw, 92px); }
.rx[data-look="face"] .rx-lede { font-weight: 400; }
.rx[data-look="face"] .rx-eyebrow, .rx[data-look="face"] .rx-hpill { font-weight: 450; }
.rx[data-look="face"] .rx-btn { border-radius: 99px; font-weight: 550; box-shadow: 0 10px 24px -14px color-mix(in oklab, var(--c) 70%, transparent); }
.rx[data-look="face"] .rx-btn:hover { transform: none; filter: brightness(1.06); }
.rx[data-look="face"] .rx-chip { border-radius: 99px; font-weight: 450; }
.rx[data-look="face"] .rx-chip:hover { transform: none; }
.rx[data-look="face"] .rx-face { border-radius: 22px; box-shadow: 0 30px 50px -28px rgba(11,11,20,.5); }
.rx[data-look="face"] .rx-who { font-family: var(--serif); font-weight: 400; font-size: 19px; letter-spacing: 0; }
.rx[data-look="face"] .rx-b { animation-name: rxFade; }
.rx[data-look="face"] .rx-dock-t b { font-family: var(--serif); font-weight: 400; font-size: 19px; letter-spacing: 0; }
.rx[data-look="face"] .rx-dock-go, .rx[data-look="face"] .rx-dock { border-radius: 99px; }
.rx[data-look="face"] .rx-item-n { font-weight: 550; }
.rx[data-look="face"] .rx-item-p { font-weight: 550; }
@keyframes rxFade { from { opacity: 0; } to { opacity: 1; } }

@keyframes rxIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes rxPop { from { opacity: 0; transform: translateY(8px) scale(.95); } to { opacity: 1; transform: none; } }
@keyframes rxBob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
@keyframes rxPulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }
`;
