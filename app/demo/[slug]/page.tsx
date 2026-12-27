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
import { Presence, SeatedFigure, PRESENCE_CSS } from "@/components/Presence";
import { AgentFace } from "@/components/AgentFace";
import { LiveFigure, GUIDE_CSS, type Mood } from "@/components/Guide";
import { LIVE_FACE_CSS } from "@/components/LiveFace";
import { lookFontHref, LOOK_FACE } from "@/lib/lookFonts";
import { useBrandPair, isLight } from "@/lib/logoColour";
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

  // The figure sits tall on the bar when the page opens and settles down to a
  // small size once the customer scrolls, so it never covers what they read.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 70);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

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

  // Before the loading return, because a hook has to run on every render.
  const [C, C2] = useBrandPair(cfg?.color || "#3A2EFF", cfg?.logo_url);

  if (!cfg) return (
    <div className="rx-loading" role="status" aria-label="Loading">
      <i /><i /><i />
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS + PRESENCE_CSS }} />
    </div>
  );

  // White on a pale brand colour cannot be read, so those get ink instead.
  const pale = isLight(C);
  const simple = !lookImage(cfg.look);
  const style = simple ? "simple" : cfg.look!.style;
  // The heading in two colours, split before its last word. Chinese has no
  // spaces, so it stays in one.
  const cut = t.askUs.lastIndexOf(" ");
  const mood: Mood = busy ? "thinking"
    : voice.listening ? "listening"
    : voice.speaking ? "replied"
    : flash ?? ((input.trim() || heroInput.trim()) ? "listening" : "idle");
  void heroInput;

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="rx" data-look={simple ? "simple" : "face"} data-face={simple ? undefined : style} data-lang={lang} data-low={scrolled ? "" : undefined} data-pale={pale ? "" : undefined}
         style={{
           "--display": LOOK_FACE[style],
           "--c": C, "--c2": C2, "--prop": pale ? C2 : `color-mix(in oklab, ${C} 58%, #0B0B14)`, "--fig": pale ? "#0B0B14" : "#fff", "--on": pale ? "#0B0B14" : "#fff", "--c-text": pale ? "#0B0B14" : C, "--desk-ink": pale ? "#0B0B14" : "#fff",
           "--desk": pale ? `color-mix(in oklab, ${C} 45%, #fff)` : `color-mix(in oklab, ${C} 58%, #0B0B14)`,
         } as React.CSSProperties}>
      {/* Each look's own face is loaded here, only when it is used, rather
          than in the root layout where every page would pay for it. */}
      <link rel="stylesheet" href={lookFontHref(style, lang)} />
      <div className="rx-shell">
        {/* ── header ─────────────────────────────────────────── */}
        <header className="rx-head">
          <div className="rx-brand">
            {cfg.logo_url && <img src={cfg.logo_url} alt="" className="rx-logo" />}
            <span className="rx-word">{cfg.business_name}</span>
            {status && (
              <span className={`rx-hpill ${status.open ? "on" : ""}`}>
                <span className={`rx-dot ${status.open ? "on" : ""}`} /><span>{status.open ? t.openNow : t.closedNow}</span>
              </span>
            )}
          </div>

          <div className="rx-langwrap">
            <button className="rx-langbtn" onClick={() => setLangOpen(o => !o)} aria-expanded={langOpen}
                    aria-label={LANGUAGES.find(l => l.code === lang)?.label}>
              <span className="rx-lang-full">{LANGUAGES.find(l => l.code === lang)?.label}</span>
              <span className="rx-lang-short">{LANGUAGES.find(l => l.code === lang)?.short}</span> <span className="rx-caret">▾</span>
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
          {/* On a phone the page opens on the receptionist, full width. */}
          {phone && !simple && <Presence className="rx-meet" look={cfg.look} mood={mood} name={cfg.agent_name}
                              business={cfg.business_name} sector={cfg.vertical} />}
          {simple && <span className="rx-disc" aria-hidden />}
          <div className="rx-copy">
            {cfg.tagline && <p className="rx-eyebrow">{cfg.tagline}</p>}
            <h1 className="rx-h1">{cut < 0 ? t.askUs : <><span>{t.askUs.slice(0, cut)}</span> <em>{t.askUs.slice(cut + 1)}</em></>}</h1>
            <p className="rx-lede"><span className="rx-lede-x">{fill(t.chatWith, { name: cfg.agent_name })} — </span>{t.poweredNote}</p>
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
          {/* The receptionist and the conversation are one object: the figure
              sits on the chat, a face shares its frame. */}
          <div className="rx-window">
          {!phone && (simple
            ? <SeatedFigure look={cfg.look} mood={mood} sector={cfg.vertical} height={310} />
            : <Presence className="rx-side" look={cfg.look} mood={mood} name={cfg.agent_name} business={cfg.business_name} />)}
          <div className={`rx-chat ${sheet ? "sheet" : ""} ${messages.length === 1 ? "fresh" : ""}`} role={sheet ? "dialog" : undefined}
               aria-modal={sheet || undefined} aria-label={sheet ? cfg.agent_name : undefined}>
            <div className="rx-chat-top">
              {/* On a phone the figure keeps its seat for the whole
                  conversation; see .rx-strip for when it gives way. */}
              {phone && simple && messages.length > 1 && (
                <Presence className="rx-strip" look={cfg.look} mood={mood} name={cfg.agent_name}
                          business={cfg.business_name} sector={cfg.vertical} figureHeight={122} />
              )}
              {simple
                ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={40} height={40} radius={12}
                              figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                              trade={tradeFor(cfg.vertical)} />
                : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={phone ? 72 : 40} radius={phone ? 22 : 12} mood={mood} />}
              <div className="rx-id">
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
              {phone && messages.length === 1 && (
                <Presence className="rx-hello" look={cfg.look} mood={mood} name={cfg.agent_name}
                          business={cfg.business_name} sector={cfg.vertical} figureHeight={230} />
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
        <button className={`rx-dock ${scrolled ? "low" : ""}`} onClick={openChat}>
          {simple && phone
            ? <SeatedFigure look={cfg.look} mood={mood} sector={cfg.vertical} height="min(310px, 41svh)" />
            : simple
            ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={44} height={44} radius={14}
                          figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                          trade={tradeFor(cfg.vertical)} hopOnScroll />
            : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={44} radius={14} live mood={mood} />}
          <span className="rx-dock-t">
            <b>{fill(t.chatWith, { name: cfg.agent_name })}</b>
            <small>{t.typeMessage}</small>
          </span>
          <span className="rx-dock-go" aria-hidden>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </span>
        </button>
      )}

      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS + PRESENCE_CSS }} />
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
/* The business's own name is the last thing in the header to be cut short, so
   the opening status gives up its room first, down to the dot. */
.rx-hpill { flex: 0 1000 auto; min-width: 31px; overflow: hidden; }
.rx-hpill span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rx-dot { width: 7px; height: 7px; border-radius: 50%; background: #C9C9D6; flex: none; }
.rx-dot.on { background: var(--ok); animation: rxPulse 2s infinite; }
.rx-langwrap { position: relative; margin-inline-start: auto; }
.rx-langbtn {
  font: inherit; font-size: 14px; font-weight: 600; color: var(--ink); height: 38px; padding: 0 14px;
  background: #fff; border: 1px solid var(--line); border-radius: 10px; cursor: pointer; display: flex; align-items: center; gap: 8px;
  transition: border-color .2s;
}
.rx-lang-short { display: none; }
@media (max-width: 480px) { .rx-lang-full { display: none; } .rx-lang-short { display: inline; } }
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
  height: 50px; padding: 0 22px; display: inline-flex; align-items: center; gap: 10px; background: var(--c); color: var(--on);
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
  padding: clamp(24px, 4vw, 48px) clamp(16px, 3vw, 36px); display: grid; place-items: center;
  position: relative; overflow: hidden; isolation: isolate; border-inline-start: 1px solid var(--line);
}
.rx-window { width: 100%; max-width: 480px; position: relative; }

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
.rx-b.u { background: var(--c); color: var(--on); border-end-end-radius: 5px; transform-origin: bottom right; }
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
.rx-go:hover:not(:disabled) { background: var(--c); color: var(--on); }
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
  font: inherit; font-size: 14px; font-weight: 550; color: var(--c-text); background: #fff; cursor: pointer; text-align: start;
  border: 1.5px solid color-mix(in oklab, var(--c) 35%, #fff); border-radius: 99px; padding: 8px 14px;
  transition: background .2s, border-color .2s, transform .3s var(--spring);
}
.rx-qs button:hover { background: color-mix(in oklab, var(--c) 8%, #fff); border-color: var(--c); }
.rx-qs button:active { transform: scale(.96); }
.rx-tools { margin-inline-start: auto; display: flex; gap: 6px; }
.rx-snd { width: 40px; height: 40px; border: 0; border-radius: 12px; background: var(--wash); color: var(--ink-2); cursor: pointer; display: grid; place-items: center; transition: background .2s, color .2s; }
.rx-snd.on { background: var(--c); color: var(--on); }
.rx-go.mic { background: var(--ink); color: #fff; }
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
.rx-dock-go { width: 44px; height: 44px; flex: none; border-radius: 15px; background: var(--c); color: var(--on); display: grid; place-items: center; }
[dir="rtl"] .rx-dock-go svg { transform: scaleX(-1); }
@keyframes rxDock { from { opacity: 0; transform: translate(-50%, 24px); } to { opacity: 1; transform: translateX(-50%); } }

/* phones: the chat is a full-screen sheet rather than a card on the page */
@media (max-width: 900px) {
  .rx-copy { padding-top: 30px; padding-bottom: 34px; }
  /* The bar at the bottom is the same button; two of them was one too many. */
  .rx-cta { display: none; }
  .rx-lede { margin-bottom: 0; }
  .rx-chat:not(.sheet) { display: none; }
  .rx-chat.sheet {
    position: fixed; left: 0; right: 0; top: var(--vvt, 0); z-index: 60; max-width: none;
    height: var(--vvh, 100dvh); border-radius: 0; box-shadow: none; animation: rxSheet .42s var(--ease) both;
  }
  .rx-chat.sheet .rx-chat-top { padding: 12px 12px 12px 14px; padding-top: calc(12px + env(safe-area-inset-top)); }
  .rx-chat.sheet .rx-x { display: grid; }
  .rx-chat.sheet .rx-log { padding: 16px 14px; }
  .rx-chat.sheet .rx-b { font-size: 16px; }
  .rx-chat.sheet .rx-foot { padding: 10px 12px calc(10px + env(safe-area-inset-bottom)); }
  /* 16px or iOS zooms the whole page in when the box is tapped. */
  .rx-foot input { font-size: 16px; height: 48px; border-radius: 16px; }
  .rx-go { width: 48px; height: 48px; border-radius: 16px; background: var(--c); color: var(--on); }
  /* Room at the bottom so the bar never covers the last line of the page. */
  .rx-shell { padding-bottom: 92px; }
}
@keyframes rxSheet { from { transform: translateY(100%); } to { transform: none; } }

/* The bold scene, for the drawn figure: two flat colours and one big shape,
   no blends. The figure sits on the chat's own header, which is why that
   header is the darkest thing on the page and starts to the right of him. */
.rx-chat-top { background: #fff; }
.rx-log { background: color-mix(in oklab, var(--c) 6%, #fff); }
.rx-foot { background: #fff; }
.rx-b.a { background: #fff; box-shadow: 0 1px 2px rgba(11,11,20,.06), 0 6px 16px -10px rgba(11,11,20,.2); }
.rx[data-look="simple"] .rx-window { padding-top: 186px; }
.rx[data-look="simple"] .rx-window > .ps-sit { bottom: auto; top: calc(186px - var(--h) * .64); }
.rx[data-look="simple"] .rx-chat-top { background: var(--desk); color: var(--desk-ink); border: 0; min-height: 74px; }
.rx[data-look="simple"] .rx-csub { color: inherit; opacity: .82; }
.rx[data-look="simple"] .rx-snd:not(.on), .rx[data-look="simple"] .rx-x { background: color-mix(in oklab, currentColor 16%, transparent); color: inherit; }
@media (min-width: 901px) {
  .rx[data-look="simple"] .rx-chat { height: clamp(380px, 56vh, 500px); }
  .rx[data-look="simple"] .rx-chat-top { padding-inline-start: 194px; }
  .rx[data-look="simple"] .rx-chat-top > .gd-live { display: none; }
}

/* A face shares one frame with the conversation. */
.rx[data-look="face"] .rx-stage { background: color-mix(in oklab, var(--c) 9%, #fff); }
@media (min-width: 901px) {
  .rx[data-look="face"] .rx-hero { grid-template-columns: .74fr 1.26fr; }
  .rx[data-look="face"] .rx-window { max-width: 720px; display: grid; grid-template-columns: minmax(0, .74fr) minmax(0, 1fr); border-radius: 28px; overflow: hidden;
    box-shadow: 0 0 0 1px rgba(11,11,20,.06), 0 50px 80px -44px rgba(11,11,20,.5); animation: rxIn .8s var(--ease) .1s both; }
  .rx[data-look="face"] .rx-chat { max-width: none; border-radius: 0; box-shadow: none; animation: none; height: clamp(460px, 68vh, 600px); }
  /* The face is right there; a second small one beside the name is clutter. */
  .rx[data-look="face"] .rx-chat-top > :first-child { display: none !important; }
}
@media (min-width: 901px) and (max-width: 1100px) {
  .rx[data-look="face"] .rx-hero { grid-template-columns: .55fr 1.45fr; }
  .rx[data-look="face"] .rx-stage { padding: 24px 18px; }
}

@media (max-width: 900px) {
  /* The stage must not form its own layer on a phone, or the full-screen
     chat sheet inside it is trapped beneath the sticky page header. */
  .rx .rx-stage { padding: 0; border: 0; background: none !important; display: block; overflow: visible; isolation: auto; position: static; }
  .rx .rx-window { position: static; padding: 0 !important; max-width: none; }
  .rx-meet.ps-photo { padding: 34px 20px 28px; }
  /* The first thing in the sheet is the receptionist, filling the top of it
     with the bar's buttons floating over. Once the customer has spoken the
     bar comes back, and the room goes to the conversation. */
  .rx-chat.sheet.fresh .rx-log { padding-top: 0; }
  .rx-chat.sheet .rx-hello { flex: none; margin: 0 -14px 10px; }
  .rx-hello.ps-simple { height: 300px; }
  .rx-hello.ps-simple .ps-plate { padding-inline-start: 158px; }
  .rx-hello.ps-portrait { height: min(46vh, 380px); }
  .rx-hello.ps-photo { padding: 44px 20px 24px; }
  .rx-hello .ps-arch { width: 168px; }
  .rx-chat.sheet.fresh .rx-chat-top { position: absolute; z-index: 5; inset-inline: 0; top: 0; background: none; border: 0; }
  .rx-chat.sheet.fresh .rx-chat-top > :not(.rx-tools) { display: none !important; }
  .rx-chat.sheet.fresh .rx-snd:not(.on), .rx-chat.sheet.fresh .rx-x { background: rgba(255,255,255,.86); color: var(--ink); backdrop-filter: blur(10px); }
  /* Reacting to the conversation is the point of the character, so it stays
     large while there is room. With the keyboard up there is not: the sheet
     is only as tall as what is left, so its own height decides, and the
     messages get the space instead. */
  .rx-chat.sheet { container-type: size; }
  .rx-strip { display: none; }
  @container (min-height: 561px) {
    .rx[data-look="simple"] .rx-chat.sheet:not(.fresh) .rx-chat-top { padding: 0; display: block; position: relative; flex: none; }
    .rx-chat-top > .rx-strip { display: flex; height: calc(136px + env(safe-area-inset-top)); }
    .rx-strip.ps-simple .ps-plate { min-height: 52px; padding: 6px 16px; padding-inline-start: 100px; }
    .rx-strip.ps-simple .ps-plate b { font-size: 17px; }
    .rx-strip.ps-simple .ps-plate small { font-size: 12.5px; }
    .rx-strip.ps-simple .ps-sit { bottom: calc(52px - var(--h) * .36); }
    .rx-strip ~ .gd-live, .rx-strip ~ .rx-id { display: none; }
    .rx-strip ~ .rx-tools { position: absolute; z-index: 3; top: calc(12px + env(safe-area-inset-top)); inset-inline-end: 12px; }
    .rx-strip ~ .rx-tools .rx-snd:not(.on), .rx-strip ~ .rx-tools .rx-x { background: rgba(255,255,255,.86) !important; color: var(--ink) !important; }
    .rx[data-look="face"] .rx-chat.sheet .rx-who { font-size: 25px; line-height: 1.1; }
  }
  @container (max-height: 560px) {
    .rx[data-look="face"] .rx-chat-top > :first-child { width: 40px !important; height: 40px !important; border-radius: 12px !important; }
    .rx-hello { display: none !important; }
    .rx-chat.sheet.fresh .rx-log { padding-top: 64px; }
  }
}

/* The Simple page is a poster: one colour from edge to edge, with the chat
   the only white thing on it. The page's own variables are turned over to suit
   the field, and handed back to the parts that are still white. */
.rx[data-look="simple"] {
  --soft: color-mix(in oklab, var(--fig) 82%, var(--c)); --tint: color-mix(in oklab, var(--c2) 62%, var(--fig));
  background: var(--c); color: var(--fig);
  --ink: var(--fig); --ink-2: var(--soft); --ink-3: var(--soft); --line: color-mix(in oklab, var(--fig) 22%, var(--c));
}
.rx[data-look="simple"] :is(.rx-chat, .rx-langmenu) { --ink: #0B0B14; --ink-2: #55556A; --ink-3: #9C9CB0; --line: #E6E6EE; color: var(--ink); }
.rx[data-look="simple"] .rx-shell { max-width: 1360px; border: 0; }
.rx[data-look="simple"] .rx-head { background: var(--c); backdrop-filter: none; -webkit-backdrop-filter: none; border: 0; }
.rx[data-look="simple"] .rx-word { font-family: var(--display); font-weight: 400; font-size: 25px; letter-spacing: -.01em; }
.rx[data-look="simple"] .rx-langbtn { background: transparent; border-radius: 99px; }
/* No stacking layer on the hero itself: on a phone the full-screen chat lives
   inside it and has to rise above the page header. */
.rx[data-look="simple"] .rx-hero { position: relative; border: 0; }
.rx[data-look="simple"] .rx-copy { position: relative; }
.rx-disc { position: absolute; aspect-ratio: 1; border-radius: 50%; background: var(--c2); animation: rxDisc 1s var(--ease) both; }
@keyframes rxDisc { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }
.rx[data-look="simple"] .rx-eyebrow { border: 0; padding: 0; margin-bottom: 18px; font-size: 15px; font-weight: 600; }
.rx[data-look="simple"] .rx-eyebrow::before { display: none; }
.rx[data-look="simple"] .rx-h1 { font-family: var(--display); font-weight: 400; letter-spacing: -.025em; line-height: .84; max-width: none; text-wrap: balance; padding-bottom: .15em; }
.rx[data-look="simple"] .rx-h1 em { font-style: normal; color: var(--tint); }
.rx[data-look="simple"] .rx-btn { background: var(--fig); color: var(--c); border-radius: 99px; height: 58px; padding: 0 28px; font-size: 17px; box-shadow: none; }
.rx[data-look="simple"][data-pale] .rx-btn { color: #fff; }
.rx[data-look="simple"] .rx-chip { background: transparent; color: var(--fig); border-color: color-mix(in oklab, var(--fig) 45%, var(--c)); border-radius: 99px; }
.rx[data-look="simple"] .rx-chip:hover { background: var(--fig); color: var(--c); }
.rx[data-look="simple"] .rx-stage { border: 0; overflow: visible; }
.rx[data-look="simple"] .rx-who { font-family: var(--display); font-weight: 400; font-size: 20px; letter-spacing: 0; }
.rx[data-look="simple"] .rx-band { border-top: 1px solid var(--line); }
.rx[data-look="simple"] .rx-lbl { font: 400 24px/1 var(--display); letter-spacing: 0; text-transform: none; color: var(--fig); margin-bottom: 20px; }
.rx[data-look="simple"] .rx-item-n { font-family: var(--display); font-weight: 400; font-size: clamp(23px, 2.2vw, 30px); letter-spacing: -.01em; line-height: 1.05; }
.rx[data-look="simple"] .rx-item-p { font-family: var(--display); font-weight: 400; font-size: clamp(23px, 2.2vw, 30px); line-height: 1.05; color: var(--tint); }
.rx[data-look="simple"] .rx-item:hover .rx-item-n { color: var(--tint); }
.rx[data-look="simple"] .rx-addr a { text-decoration-color: var(--tint); }
@media (min-width: 901px) {
  .rx[data-look="simple"] .rx-hero { grid-template-columns: minmax(0, 1fr) min(500px, 43vw); min-height: calc(100vh - 67px); }
  .rx[data-look="simple"] .rx-h1 { font-size: clamp(100px, 12.2vw, 178px); }
  .rx[data-look="simple"] .rx-lede { font-size: 20px; }
  .rx[data-look="simple"] .rx-disc { width: 58%; inset-inline-end: -14%; top: 40%; }
}
@media (min-width: 901px) and (max-height: 760px) { .rx[data-look="simple"] .rx-h1 { font-size: clamp(90px, 10vw, 140px); } }
/* Arabic and Chinese letters are wider and need air between the lines. */
.rx[data-lang="ar"] .rx-h1, .rx[data-lang="zh"] .rx-h1 { line-height: 1.08 !important; letter-spacing: 0 !important; }
.rx[data-lang="zh"][data-look="simple"] .rx-h1, .rx[data-lang="ar"][data-look="simple"] .rx-h1 { font-size: clamp(60px, 8.4vw, 120px); }

@media (max-width: 900px) {
  .rx[data-look="simple"] .rx-hero { min-height: calc(100svh - 67px); overflow: hidden; grid-template-rows: 1fr auto; }
  /* The page fades out behind the bar, so he is never sitting on top of words. */
  .rx[data-look="simple"]::after { content: ""; position: fixed; z-index: 40; inset-inline: 0; bottom: 0; height: 190px; pointer-events: none; opacity: 0; transition: opacity .35s;
    background: linear-gradient(to top, var(--c) 45%, color-mix(in oklab, var(--c) 0%, transparent)); }
  .rx[data-look="simple"][data-low]::after { opacity: 1; }
  .rx[data-look="simple"] .rx-copy { justify-content: flex-start; padding: 14px 18px 96px; }
  .rx[data-look="simple"] .rx-eyebrow { margin-bottom: 14px; }
  .rx[data-look="simple"] .rx-h1 { font-size: clamp(62px, 23vw, 150px); }
  .rx[data-look="simple"] .rx-lede { margin: 16px 0 0; font-weight: 550; }
  .rx-lede-x { display: none; }
  .rx[data-look="simple"] .rx-disc { width: 118%; inset-inline-start: 40%; bottom: -14%; }
  /* What people ask, floating beside him. */
  .rx[data-look="simple"] .rx-chips { margin-top: auto; padding-top: 18px; margin-bottom: 22px; flex-direction: column; align-items: flex-end; align-self: flex-end; width: 54%; gap: 9px; }
  .rx[data-look="simple"] .rx-chip { background: #fff; color: #0B0B14; border: 0; border-radius: 20px; border-end-start-radius: 5px; font-weight: 600; line-height: 1.25; padding: 11px 15px; box-shadow: 0 12px 22px -14px rgba(0,0,0,.5); animation: rxPop .5s var(--spring) both; }
  .rx[data-look="simple"] .rx-chip:nth-child(2) { animation-delay: .12s; } .rx[data-look="simple"] .rx-chip:nth-child(3) { animation-delay: .24s; }

  /* He sits on the bar that opens the chat. It is what you press, so he is
     the way in, and he comes along when the page is scrolled. */
  .rx[data-look="simple"] .rx-dock { background: var(--desk); color: var(--desk-ink); backdrop-filter: none; -webkit-backdrop-filter: none; min-height: 66px; border-radius: 24px;
    padding-inline-start: min(160px, 22svh); transition: padding .5s var(--spring); box-shadow: 0 20px 34px -18px rgba(0,0,0,.55); }
  .rx[data-look="simple"] .rx-dock-t small { color: inherit; opacity: .8; }
  .rx[data-look="simple"] .rx-dock-t b { font-family: var(--display); font-weight: 400; font-size: 16px; letter-spacing: 0; white-space: normal; line-height: 1.05; overflow: visible; }
  .rx[data-look="simple"] .rx-dock-go { background: var(--c2); color: #0B0B14; border-radius: 17px; }
  .rx[data-look="simple"] .rx-dock .ps-sit { bottom: auto; top: calc(var(--h) * -.64); inset-inline-start: -22px; transform-origin: 22px 64%; transition: transform .55s var(--spring); }
  .rx[data-look="simple"][dir="rtl"] .rx-dock .ps-sit { transform-origin: calc(100% - 22px) 64%; }
  .rx[data-look="simple"] .rx-dock.low { padding-inline-start: 84px; }
  .rx[data-look="simple"] .rx-dock.low .ps-sit { transform: translateX(6px) scale(.42); }
  .rx[data-look="simple"][dir="rtl"] .rx-dock .ps-sit { transform: scaleX(-1); transform-origin: 50% 64%; }
  .rx[data-look="simple"][dir="rtl"] .rx-dock.low .ps-sit { transform: translateX(calc(var(--h) * .19)) scale(-.42, .42); }

  /* A portrait is a cover: the photograph is the whole first screen. */
  .rx[data-face="portrait"] .rx-hero { position: relative; grid-template-rows: 1fr auto; min-height: calc(100svh - 67px); background: #0B0B14; border: 0; overflow: hidden; }
  .rx[data-face="portrait"] .rx-meet { position: absolute; inset: 0; }
  .rx[data-face="portrait"] .rx-meet .lf { inset: -7% 0 7%; }
  .rx[data-face="portrait"] .rx-meet .ps-plate { padding: 0; height: 66%; background: linear-gradient(to top, #0B0B14 12%, rgba(11,11,20,.78) 38%, rgba(11,11,20,0)); }
  .rx[data-face="portrait"] .rx-meet .ps-plate > * { display: none; }
  .rx[data-face="portrait"] .rx-copy { position: relative; justify-content: flex-end; padding: 0 20px 100px; color: #fff; min-width: 0; }
  .rx[data-face="portrait"] .rx-eyebrow { display: none; }
  .rx[data-face="portrait"] .rx-h1 { font-size: clamp(56px, 17.5vw, 110px); }
  .rx[data-face="portrait"] .rx-lede { color: rgba(255,255,255,.86); margin: 12px 0 0; }
  .rx[data-face="portrait"] .rx-chips { flex-wrap: nowrap; overflow-x: auto; margin: 18px -20px 0; padding: 0 20px 4px; scrollbar-width: none; }
  .rx[data-face="portrait"] .rx-chip { flex: none; color: #fff; background: rgba(255,255,255,.16); border-color: rgba(255,255,255,.28); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
}

/* calm theme, for a realistic or uploaded face */
.rx[data-look="face"] .rx-word { font-family: var(--display); font-weight: 400; font-size: 23px; letter-spacing: -.01em; }
.rx[data-look="face"] .rx-h1 { font-family: var(--display); font-weight: 300; letter-spacing: -.045em; line-height: .92; font-size: clamp(54px, 6.7vw, 98px); }
.rx[data-face="photo"] .rx-h1 { font-weight: 340; font-variation-settings: "SOFT" 100; font-size: clamp(50px, 6vw, 88px); }
.rx[data-look="face"] .rx-h1 em { font-style: normal; } .rx[data-look="face"] .rx-eyebrow { margin-bottom: 32px; }
.rx[data-look="face"] .rx-lede { font-weight: 400; }
.rx[data-look="face"] .rx-eyebrow, .rx[data-look="face"] .rx-hpill { font-weight: 450; }
.rx[data-look="face"] .rx-btn { border-radius: 99px; font-weight: 550; box-shadow: 0 10px 24px -14px color-mix(in oklab, var(--c) 70%, transparent); }
.rx[data-look="face"] .rx-btn:hover { transform: none; filter: brightness(1.06); }
.rx[data-look="face"] .rx-chip { border-radius: 99px; font-weight: 450; }
.rx[data-look="face"] .rx-chip:hover { transform: none; }
.rx[data-look="face"] .rx-who { font-family: var(--display); font-weight: 400; font-size: 19px; letter-spacing: 0; }
.rx[data-look="face"] .rx-b { animation-name: rxFade; }
.rx[data-look="face"] .rx-dock-t b { font-family: var(--display); font-weight: 400; font-size: 19px; letter-spacing: 0; }
.rx[data-look="face"] .rx-dock-go, .rx[data-look="face"] .rx-dock { border-radius: 99px; }
.rx[data-look="face"] .rx-item-n { font-weight: 550; }
.rx[data-look="face"] .rx-item-p { font-weight: 550; }
@keyframes rxFade { from { opacity: 0; } to { opacity: 1; } }

@keyframes rxIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes rxPop { from { opacity: 0; transform: translateY(8px) scale(.95); } to { opacity: 1; transform: none; } }
@keyframes rxBob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
@keyframes rxPulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }
`;
