"use client";

/**
 * The page a patient lands on. This is also the page a prospect judges.
 *
 * Direction (December 2026): the same system as Automology's own pages, with
 * the business's colour in place of ours. Black ink on white, heavy tight type,
 * thin rules instead of floating cards. The business's colour (--c) belongs to
 * the conversation, which is a whole room of it (components/ChatRoom.tsx), and
 * to whatever can be pressed.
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
import { LIVE_FACE_CSS } from "@/components/LiveFace";
import { ChatRoom, RoomScene, CHAT_CSS, roomVars, refreshBookings, useKeptChat, useStaffReplies, type Msg } from "@/components/ChatRoom";
import { lookFontHref, LOOK_FACE, LOOK_WEIGHT } from "@/lib/lookFonts";
import { useBrandPair } from "@/lib/logoColour";
import { isPale } from "@/lib/colour";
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
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // A moment after a reply lands, for the Simple figure to react to it.
  const [flash, setFlash] = useState<null | "replied" | "booked">(null);
  const flashTimer = useRef<number>();
  const [session, setSession] = useState("");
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
  // On a phone the header lies over the opening picture until the page moves.
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const on = () => setAtTop(window.scrollY < 16);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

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

  // Following the booking link and coming back used to land on an empty chat,
  // while the agent still remembered everything.
  useKeptChat(`automology-chat-${slug}`, messages, setMessages);
  useEffect(() => { if (messages.length > 1) pinnedAgent.current = null; }, [messages]);
  const held = useStaffReplies(slug, session, messages, setMessages);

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
  // A question tapped anywhere on the page. The chat has to open with it: on a
  // phone the message used to be sent into a sheet nobody could see.
  function ask(text: string) { openChat(); send(text); }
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
        return { idx, open: true, text: fill(t.closesAt, { time: close }) };
      if (nowMin < toMin(open))
        return { idx, open: false, text: fill(t.opensAt, { day: t.today.toLowerCase(), time: open }) };
    }
    for (let i = 1; i <= 7; i++) {
      const k = DAY_KEYS[(idx + i) % 7];
      const h = cfg.hours[k];
      if (h) return { idx, open: false, text: fill(t.opensAt, { day: t.days[DAY_KEYS.indexOf(k)], time: h[0] }) };
    }
    return { idx, open: false, text: t.closedNow };
  }, [cfg, t]);

  // Held in a ref because busy only changes on the next render: a tap on
  // Send and Enter in the same instant both saw busy as false and sent twice.
  const sending = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const send = useCallback(async (text: string) => {
    const clean = text.trim();
    if (!clean || busy || sending.current || !session) return;
    sending.current = true;
    setMessages(m => [...m, { role: "user", text: clean }]);
    setInput("");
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
      // While a person has the conversation the agent stays quiet and the
      // reply is empty; theirs arrives through useStaffReplies.
      if (!d.held) setMessages(m => [...m, { role: "agent", text: d.reply || fallbackText(d.error),
                                booking: d.booking ?? undefined, times: d.times?.length ? d.times : undefined }]);
      if (d.changed) refreshBookings(messagesRef.current).then(fresh =>
        setMessages(now => now.map((m, i) => (fresh[i]?.booking ? { ...m, booking: fresh[i].booking } : m))));
      if (soundRef.current && d.reply) speakRef.current(d.reply);
      window.clearTimeout(flashTimer.current);
      setFlash(d.booked ? "booked" : "replied");
      flashTimer.current = window.setTimeout(() => setFlash(null), d.booked ? 3400 : 1600);
    } catch {
      setMessages(m => [...m, { role: "agent", text: fallbackText() }]);
    } finally { setBusy(false); sending.current = false; }
  }, [busy, session, slug, agentParam]);

  // Before the loading return, because a hook has to run on every render.
  const [C, C2] = useBrandPair(cfg?.color || "#0E6B50", cfg?.logo_url);

  if (!cfg) return (
    <div className="rx-loading" role="status" aria-label="Loading">
      <i /><i /><i />
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS + CHAT_CSS }} />
    </div>
  );

  // White on a pale brand colour cannot be read, so those get ink instead.
  const pale = isPale(C);
  const simple = !lookImage(cfg.look);
  const style = simple ? "simple" : cfg.look!.style;
  // The heading in two colours, split before its last word. Chinese has no
  // spaces, so it stays in one.
  const cut = t.askUs.lastIndexOf(" ");
  const mood: Mood = busy ? "thinking"
    : voice.listening ? "listening"
    : voice.speaking ? "replied"
    : flash ?? (input.trim() ? "listening" : "idle");

  return (
    <div dir={rtl ? "rtl" : "ltr"} className="rx" data-look={simple ? "simple" : "face"} data-face={simple ? undefined : style} data-lang={lang} data-pale={pale ? "" : undefined}
         style={{
           "--display": LOOK_FACE[style], "--dw": LOOK_WEIGHT[style],
           ...roomVars(C, C2), "--c-text": pale ? "#0B0B0B" : C, "--desk-ink": pale ? "#0B0B0B" : "#fff",
           "--desk": pale ? `color-mix(in oklab, ${C} 45%, #fff)` : `color-mix(in oklab, ${C} 58%, #0B0B0B)`,
         } as React.CSSProperties}>
      {/* Each look's own face is loaded here, only when it is used, rather
          than in the root layout where every page would pay for it. */}
      <link rel="stylesheet" href={lookFontHref(style, lang)} />
      <div className="rx-shell">
        {/* ── header ─────────────────────────────────────────── */}
        <header className="rx-head" data-over={phone && atTop ? "" : undefined}>
          <div className="rx-brand">
            {cfg.logo_url && <img src={cfg.logo_url} alt="" className="rx-logo" />}
            <span className="rx-name">
              <span className="rx-word">{cfg.business_name}</span>
              {status && (
                <small className="rx-open-s"><i className={status.open ? "on" : ""} />
                  {status.open ? t.openNow : t.closedNow}{status.text !== t.closedNow && `, ${status.text}`}</small>
              )}
            </span>
            {status && (
              <span className={`rx-hpill ${status.open ? "on" : ""} ${cfg.business_name.length > 14 ? "tight" : ""}`}>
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
          {/* On a phone the opening screen is the room the chat happens in,
              with the headline standing in it. */}
          {phone && (
            <div className="cr rx-opening" data-look={simple ? "simple" : "face"} data-fresh="" data-mood={mood}>
              <RoomScene look={cfg.look} mood={mood} sector={cfg.vertical} />
              <h1 className="rx-h1" data-long={t.askUs.length > 17 ? "" : undefined}>
                {cut < 0 ? t.askUs : <><span>{t.askUs.slice(0, cut)}</span> <em>{t.askUs.slice(cut + 1)}</em></>}
              </h1>
              {cfg.suggestions.length > 0 && (
                <div className="rx-asks">
                  {cfg.suggestions.slice(0, 3).map(q => (
                    <button key={q} dir="auto" onClick={() => ask(q)}>{q}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {!phone && <div className="rx-copy">
            {cfg.tagline && <p className="rx-eyebrow">{cfg.tagline}</p>}
            <h1 className="rx-h1">{cut < 0 ? t.askUs : <><span>{t.askUs.slice(0, cut)}</span> <em>{t.askUs.slice(cut + 1)}</em></>}</h1>
            <p className="rx-lede"><span className="rx-lede-x">{fill(t.chatWith, { name: cfg.agent_name })} — </span>{t.poweredNote}</p>
            <div className="rx-cta">
              <button className="rx-btn" onClick={openChat}>
                {fill(t.chatWith, { name: cfg.agent_name })}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>
          </div>}

          {/* On a computer this is the other half of the page; on a phone, a
              sheet over all of it. One room either way. */}
          <div className="rx-stage" ref={stageRef}>
            <div className={`rx-chat ${sheet ? "sheet" : ""}`} role={sheet ? "dialog" : undefined}
                 aria-modal={sheet || undefined} aria-label={sheet ? cfg.agent_name : undefined}>
              <ChatRoom name={cfg.agent_name} business={cfg.business_name} look={cfg.look} sector={cfg.vertical} color={C}
                        mood={mood} lang={lang} timezone={cfg.timezone} address={cfg.address} mapUrl={cfg.map_url}
                        messages={messages} busy={busy} suggestions={cfg.suggestions} services={cfg.services}
                        input={input} setInput={setInput} onSend={send} inputRef={inputRef}
                        voice={voice} sound={sound} onSound={toggleSound} onTalk={talk}
                        onClose={phone ? closeChat : undefined} note={held ? fill(t.inPerson, { business: cfg.business_name }) : phone ? cfg.business_name : t.poweredNote} />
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
                  <button key={s.name} className="rx-item" onClick={() => ask(s.name)}>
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
              <div className="rx-when">
                <p className="rx-lbl">{t.hours}</p>
                <div className="rx-sched">
                  {DAY_KEYS.map((k, i) => {
                    const h = cfg.hours![k];
                    return (
                      <div key={k} className={`rx-srow ${i === status?.idx ? "now" : ""}`}>
                        <span className="rx-k">{t.days[i]}</span>
                        <span className={`rx-v ${h ? "" : "off"}`}>{h ? `${h[0]} – ${h[1]}` : t.closedNow}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(cfg.address || cfg.phone) && (
              <div className="rx-where">
                <p className="rx-lbl">{t.findUs}</p>
                <p className="rx-addr">
                  {cfg.address}
                  {cfg.map_url && <>{cfg.address ? <br /> : null}<a href={cfg.map_url} target="_blank" rel="noreferrer">{t.directions} ↗</a></>}
                  {cfg.phone && <a className="rx-tel" dir="ltr" href={`tel:${cfg.phone.replace(/\s/g, "")}`}>{cfg.phone}</a>}
                </p>
              </div>
            )}
          </section>
        )}

        {/* The page signs off with the business's own name, as wide as the
            page. Set by its length, so a long name shrinks to fit. */}
        <footer className="rx-bye" style={{ "--n": Math.max(6, cfg.business_name.length) } as React.CSSProperties}>
          <BrushMan />
          <span>{cfg.business_name}</span>
        </footer>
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

      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS + CHAT_CSS }} />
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
 * grotesque headings, springy motion. A real face, whether one
 * of the portraits or the business's own photo, sits badly in that; it reads
 * like a person standing in a cartoon. So a face gets the calm theme: lighter
 * headings, softer shapes, quieter motion, and the photograph itself as the
 * room the conversation happens in.
 *
 * Only presentation changes. Same layout, same words, same behaviour, so a
 * business switching looks never finds anything missing.
 */
const CSS = `
.rx {
  --ink: #0B0B0B; --ink-2: #575757; --ink-3: #767676; --line: #E8E8E8; --wash: #F5F5F5; --ok: #1DB45A;
  /* --c is the business's colour, set inline */
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  min-height: 100vh; background: #fff; color: var(--ink);
  font-family: "Outfit", "IBM Plex Sans Arabic", system-ui, -apple-system, "Segoe UI", sans-serif;
  line-height: 1.5;
  /* Clip, not hidden: hidden makes this a scroller of its own, and the header
     inside it then never sticks to the top of the screen. */
  overflow-x: hidden; overflow-x: clip;
}
.rx-loading { min-height: 100vh; display: flex; align-items: center; justify-content: center; gap: 6px; background: #fff; }
.rx-loading i { width: 8px; height: 8px; border-radius: 50%; background: #767676; animation: rxBob 1.1s infinite; }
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
.rx-name { min-width: 0; display: grid; }
.rx-open-s { display: none; }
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
  box-shadow: 0 0 0 1px rgba(0,0,0,.07), 0 24px 40px -16px rgba(0,0,0,.35);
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

.rx-stage { position: relative; }
.rx-chat { position: absolute; inset: 0; }
[dir="rtl"] .rx-btn svg { transform: scaleX(-1); }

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

/* the bar that brings the chat back */
.rx-dock {
  position: fixed; z-index: 50; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom)); transform: translateX(-50%);
  width: min(440px, calc(100% - 24px)); display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 8px;
  background: #fff;
  border: 0; border-radius: 99px; cursor: pointer; font: inherit; color: var(--ink); text-align: start;
  box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 18px 40px -16px rgba(0,0,0,.45);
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
    position: fixed; inset: auto; left: 0; right: 0; top: var(--vvt, 0); z-index: 60;
    height: var(--vvh, 100dvh); animation: rxSheet .28s ease-out both;
  }
  /* Room at the bottom so the bar never covers the last line of the page. */
  .rx-shell { padding-bottom: 92px; }
}
/* A dissolve, not a slide: on the opening screen the same room is already
   behind it, so only the words appear to change. */
@keyframes rxSheet { from { opacity: 0; } to { opacity: 1; } }

@media (max-width: 900px) {
  /* The stage must not form its own layer on a phone, or the full-screen
     chat sheet inside it is trapped beneath the sticky page header. */
  .rx-stage { position: static; }
}

/* ── The page at full size ─────────────────────────────────────────────
   White paper, thin rules, black type: the page businesses already know. What
   grows is the scale. The headline fills its half, the receptionist fills the
   other, and the price list is set like a menu. The business's colour is kept
   to one panel, the second half of the headline, and whatever can be pressed.

   Every look shares this skeleton. Only the letters and the person change. */
.rx-shell { max-width: 1400px; }
.rx-word, .rx-h1, .rx-lbl, .rx-item-n, .rx-item-p, .rx-tel, .rx-bye, .rx-dock-t b { font-family: var(--display); font-weight: var(--dw); }
.rx[data-look="simple"] { --tight: -.012em; }
.rx[data-look="face"] { --tight: -.055em; }
/* The condensed cut, only at the sizes where it has room to be read. */
.rx[data-look="simple"] :is(.rx-h1, .rx-lbl, .rx-item-n, .rx-item-p, .rx-tel, .rx-bye) { font-stretch: 62%; word-spacing: .06em; }
.rx-word { font-size: 21px; letter-spacing: -.035em; }
.rx[data-look="simple"] .rx-word { font-size: 23px; font-stretch: 75%; letter-spacing: -.015em; }

.rx-copy { justify-content: space-between; padding-block: clamp(28px, 3.4vw, 48px); }
.rx-eyebrow { margin: 0 0 clamp(28px, 6vh, 72px); }
.rx-h1 { letter-spacing: var(--tight); line-height: .82; max-width: none; margin-bottom: auto; }
.rx-h1 em { font-style: normal; color: var(--c-text); }
/* A pale colour cannot be read as letters on white, and darkening it gives a
   brown nobody chose. The word stays black and the colour goes under it. */
.rx[data-pale] .rx-h1 em { color: var(--ink); background: linear-gradient(transparent 56%, var(--c) 56% 88%, transparent 88%); }
.rx[data-pale] .rx-dock .gd { color: var(--ink) !important; }
.rx[data-look="face"] .rx-h1 { line-height: .92; }
.rx[data-lang="ar"] .rx-h1, .rx[data-lang="zh"] .rx-h1 { line-height: 1.1; letter-spacing: 0; }
.rx[data-lang="ar"] .rx-h1 { line-height: 1.3; }
.rx-lede { font-size: clamp(17px, 1.5vw, 20px); margin: 34px 0 24px; }
.rx-btn { height: 58px; padding: 0 26px; font-size: 17px; border-radius: 16px; }
.rx-chip { border-radius: 14px; }
.rx[data-look="face"] :is(.rx-btn, .rx-chip) { border-radius: 99px; }


@media (min-width: 901px) {
  .rx-hero { min-height: clamp(600px, calc(100vh - 67px), 960px); }
  .rx-h1 { font-size: min(14.6vw, 212px, 27vh); }
  .rx[data-look="face"] .rx-h1 { font-size: min(8.4vw, 122px, 20vh); }
  .rx[data-look="simple"] .rx-hero { grid-template-columns: minmax(0, 1.16fr) minmax(0, 1fr); }
  .rx[data-look="face"] .rx-hero { grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); }
  .rx[data-lang="ar"] .rx-h1, .rx[data-lang="zh"] .rx-h1 { font-size: clamp(64px, 8vw, 116px) !important; }

}
@media (min-width: 901px) and (max-width: 1180px) {
  .rx[data-look="simple"] .rx-h1 { font-size: min(13vw, 27vh); }
  .rx[data-look="face"] .rx-h1 { font-size: 7.4vw; }
}

/* A price list set like a menu: each service is a line across the page. */
.rx-band { grid-template-columns: 1.16fr 1fr; }
.rx-band > div { padding: clamp(36px, 5vw, 72px) clamp(20px, 3vw, 32px); }
.rx-lbl { font-size: clamp(34px, 3.6vw, 52px); line-height: .95; letter-spacing: var(--tight); text-transform: none; color: var(--ink); margin: 0 0 clamp(20px, 2.6vw, 36px); }
.rx-svc { grid-column: 1 / -1; border-bottom: 1px solid var(--line); }
.rx-band > .rx-svc + div { border-inline-start: 0; }
.rx-item { position: relative; align-items: center; padding: clamp(15px, 1.7vw, 24px) 0; transition: padding .35s var(--ease), color .2s; }
.rx-item::before { content: ""; position: absolute; z-index: -1; inset: 0 calc(clamp(20px, 3vw, 32px) * -1); background: var(--c); transform: scaleY(0); transform-origin: bottom; transition: transform .35s var(--ease); }
.rx-svc { position: relative; z-index: 0; }
.rx-item-n, .rx-item-p { font-size: clamp(25px, 3vw, 44px); line-height: 1; letter-spacing: var(--tight); }
.rx-item-d { font-size: 15px; margin-top: 6px; }
.rx-item-m { font-size: 14px; margin-top: 6px; color: var(--ink-2); }
@media (hover: hover) {
  .rx-item:hover::before { transform: none; }
  .rx-item:hover, .rx-item:hover :is(.rx-item-n, .rx-item-d, .rx-item-m) { color: var(--on); }
}
.rx-srow { font-size: 16.5px; padding: 11px 0; }
/* Today is the only row anyone came to read. */
.rx-srow.now { background: var(--ink); border-color: var(--ink); color: #fff; margin-inline: -14px; padding-inline: 14px; border-radius: 12px; }
.rx-srow.now :is(.rx-k, .rx-v) { color: inherit; font-weight: 650; }
.rx-addr { font-size: 17px; }
.rx-addr .rx-tel { display: block; width: fit-content; margin-top: 18px; font-size: clamp(32px, 3.9vw, 56px); font-weight: var(--dw); line-height: 1; letter-spacing: var(--tight); text-decoration-thickness: 3px; text-underline-offset: 7px; }
.rx-bye { position: relative; isolation: isolate; overflow: hidden; background: radial-gradient(90% 130% at 100% 0, color-mix(in oklch, var(--c2) 72%, var(--c)), color-mix(in oklch, var(--c2) 30%, var(--c)) 42%, var(--c) 82%) var(--c); color: var(--on); container-type: inline-size; line-height: .8; padding-bottom: 104px; }
/* He stands behind the name, cut off by both edges, one shade off the wall. */
.rx-bye svg { position: absolute; z-index: -1; color: var(--wall); height: 150%; width: auto; top: 6%; left: 50%; transform: translateX(-50%); }
.rx-bye span { display: block; white-space: nowrap; text-align: center; font-size: min(calc(205cqw / var(--n)), 30cqw); letter-spacing: var(--tight); padding: max(.6em, 15cqw) 0 .04em; margin-bottom: -.08em; }
.rx[data-look="face"] .rx-bye span { font-size: min(calc(165cqw / var(--n)), 24cqw); padding-bottom: .12em; margin-bottom: 0; }

@media (max-width: 900px) {
  /* The opening screen runs under the header, to the top of the glass. */
  .rx-hero { display: block; border: 0; margin-top: calc(-1 * var(--head)); }
  .rx-head { height: var(--head); padding-block: 0; transition: background .25s, border-color .25s, color .25s; }
  .rx { --head: calc(68px + env(safe-area-inset-top)); }
  .rx-head { padding-top: env(safe-area-inset-top); }
  .rx-hpill { display: none; }
  .rx-word { line-height: 1.1; }
  .rx-open-s { display: flex; align-items: center; gap: 7px; font-size: 13.5px; line-height: 1.3; margin-top: 2px; white-space: nowrap; }
  .rx-open-s i { width: 8px; height: 8px; border-radius: 50%; flex: none; background: #A8A8A8; } .rx-open-s i.on { background: #2FD06E; }
  .rx-langbtn { height: 44px; border-radius: 99px; border-color: transparent; background: var(--wash); }
  .rx-head[data-over] { background: none; border-color: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--on); }
  .rx-head[data-over] .rx-langbtn { background: #fff; }
  .rx[data-look="face"] .rx-head[data-over] { color: #fff; }

  .rx .rx-opening { height: 100vh; height: 100svh; min-height: 560px; justify-content: flex-end; }
  .rx-opening .rx-h1 { padding: 0 18px; margin: 0; font-size: 28vw; color: var(--on); }
  .rx-opening .rx-h1 span, .rx-opening .rx-h1 em { display: block; }
  .rx-opening .rx-h1 em { color: var(--pop) !important; background: none !important; }
  .rx[data-look="face"] .rx-opening .rx-h1 { font-size: 21.5vw; line-height: .9; }
  .rx[data-look="simple"] .rx-opening .rx-h1[data-long] { font-size: 15.6vw; line-height: .9; }
  .rx[data-look="face"] .rx-opening .rx-h1[data-long] { font-size: 12.4vw; }
  .rx[data-lang="ar"] .rx-opening .rx-h1, .rx[data-lang="zh"] .rx-opening .rx-h1 { font-size: 15.5vw !important; line-height: 1.25; }
  /* Higher than in the chat: the headline has to be read on the wall alone. */
  .rx .rx-opening[data-look="simple"] .cr-sun { top: -20cqh; }
  .rx .rx-opening .cr-man { height: 84cqh; top: 10cqh; -webkit-mask-image: linear-gradient(#000 34%, transparent 54%); mask-image: linear-gradient(#000 34%, transparent 54%); }
  .rx .rx-opening .cr-photo { height: 70cqh; -webkit-mask-image: linear-gradient(#000 48%, transparent 88%); mask-image: linear-gradient(#000 48%, transparent 88%); }

  /* A short phone, or one with the browser's bars showing: a smaller figure,
     so the headline still has bare wall behind it. */
  @media (max-height: 640px) { .rx .rx-opening .cr-man { height: 66cqh; top: 11cqh; } }

  .rx-asks { flex: none; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 18px 16px calc(100px + env(safe-area-inset-bottom)); }
  .rx-asks::-webkit-scrollbar { display: none; }
  .rx-asks button { flex: none; min-height: 46px; padding: 0 18px; border-radius: 99px; background: var(--me); color: #fff; font-size: 15.5px; font-weight: 550; }

  .rx-band { grid-template-columns: 1fr; }
  .rx-band > div { padding-block: 44px; border-inline-start: 0 !important; }
  .rx-lbl { font-size: 46px; } .rx-item-n, .rx-item-p { font-size: 29px; }
  .rx-addr .rx-tel { font-size: 42px; }
  .rx-shell { padding-bottom: 0; }
  .rx-bye { padding-bottom: calc(100px + env(safe-area-inset-bottom)); }
  .rx-bye span { padding-top: 26cqw !important; }
  .rx-dock { border-radius: 99px; background: #fff; box-shadow: 0 10px 30px -12px rgba(0,0,0,.45); }
  .rx-dock > :first-child { border-radius: 50% !important; }
  .rx-dock-go { border-radius: 50%; }
  .rx-dock-t b { font-size: 18px; }
}
}

/* A face is quieter than a drawing: softer shapes, nothing that springs. */
.rx[data-look="face"] .rx-btn { font-weight: 550; }
.rx[data-look="face"] :is(.rx-btn, .rx-chip):hover { transform: none; }
.rx[data-look="face"] .rx-dock-go, .rx[data-look="face"] .rx-dock { border-radius: 99px; }

@keyframes rxIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
@keyframes rxPop { from { opacity: 0; transform: translateY(8px) scale(.95); } to { opacity: 1; transform: none; } }
@keyframes rxBob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
@keyframes rxPulse { 0% { box-shadow: 0 0 0 0 rgba(29,180,90,.5); } 70%, 100% { box-shadow: 0 0 0 6px rgba(29,180,90,0); } }
`;
