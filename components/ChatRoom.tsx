"use client";

/**
 * The conversation, as the customer sees it: on the business's page, in the
 * full-screen sheet on a phone, and in the frame on the business's own site.
 *
 * It used to be a white messaging window with the receptionist in a strip
 * along the top, which could have belonged to anybody. Now the room is the
 * business's colour from edge to edge and the receptionist stands in it:
 *
 *   before the first message  large and in the open, greeting the customer
 *   once they are talking     the Simple figure steps back into the wall, one
 *                             shade off it and far bigger, still reacting. A
 *                             photograph stays at the top and the messages
 *                             pass under it, like a video call.
 *   when a booking is saved   the second colour comes up behind the figure and
 *                             the appointment lands as a card
 *
 * Presentation only. The page that uses it owns the messages, the sending and
 * the voice, because the two pages differ there.
 */

import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { Guide, useMoodPose, useReducedMotion, type Mood } from "@/components/Guide";
import { LiveFace } from "@/components/LiveFace";
import { AgentFace } from "@/components/AgentFace";
import { isGrey, isPale, shade, standsOut } from "@/lib/colour";
import { companion } from "@/lib/logoColour";
import { COPY, fill, type LangCode } from "@/lib/i18n";
import { lookImage, tradeFor, type Look } from "@/lib/looks";
import type { useVoice } from "@/lib/voice";

export type Booking = {
  service: string; at: string; minutes: number | null; with: string | null;
  /** From the customer's own booking link; it is what lets the card follow later changes. */
  token: string | null; cancelled?: boolean;
};
export type Msg = {
  role: "user" | "agent"; text: string;
  booking?: Booking; times?: { label: string; time: string }[];
  /** Written by a person in the inbox, not the agent. id stops it being drawn twice. */
  staff?: boolean; id?: string;
};
export type RoomService = { name: string; price: number | null; currency: string; minutes: number | null };

/** The room's colours, worked out from the business's one or two. */
export function roomVars(c: string, c2?: string): Record<string, string> {
  // On a colour that is already near black, the customer's own bubbles have to
  // go lighter than the wall rather than darker.
  const nearBlack = !isPale(c) && /^#(?:[0-3][0-9a-f]){3}$/i.test(c);
  // The companion of a black is a slightly lighter black, which nobody would
  // see a button in.
  const second = nearBlack && isGrey(c) && (!c2 || c2 === companion(c)) ? "#E6E6E6" : c2 ?? companion(c);
  return {
    "--c": c, "--c2": second, "--wall": `color-mix(in oklab, ${shade(shade(c))} 68%, ${c})`,
    "--on": isPale(c) ? "#0B0B0B" : "#fff", "--on2": isPale(second) ? "#0B0B0B" : "#fff",
    "--me": nearBlack ? `color-mix(in oklab, ${c} 74%, #fff)` : `color-mix(in oklab, ${c} 26%, #0B0B0B)`,
    // The second colour as lettering on the first, where it can be read there.
    "--pop": standsOut(c, second) ? second : isPale(c) ? "#0B0B0B" : "#fff",
    "--prop": isPale(c) ? second : `color-mix(in oklab, ${c} 58%, #0B0B0B)`,
    "--fig": isPale(c) ? "#0B0B0B" : "#fff",
  };
}

const LOCALE: Record<LangCode, string> = { en: "en-GB", ms: "ms-MY", ar: "ar-u-nu-latn", zh: "zh-CN" };

/** What a page stores and restores. Per tab: on a shared computer the next
    person should not open the page on somebody else's conversation. */
export function useKeptChat(key: string, messages: Msg[], setMessages: (m: Msg[]) => void) {
  const tried = useRef(false);
  useEffect(() => {
    if (!messages.length) return;
    if (!tried.current) {
      tried.current = true;
      try {
        const old = JSON.parse(sessionStorage.getItem(key) ?? "[]") as Msg[];
        if (Array.isArray(old) && old.length > 1 && messages.length === 1) { setMessages(old); return; }
      } catch { /* nothing usable was kept */ }
    }
    if (messages.length < 2) return;
    try { sessionStorage.setItem(key, JSON.stringify(messages.slice(-60))); } catch { /* private mode */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, messages]);
}

/**
 * Replies a person writes in the inbox, fetched while the page is open.
 *
 * Polls every 15 seconds while the tab is in view, and only for a session that
 * has a conversation worth watching: one the customer spoke in on this page,
 * one with activity in the last day, or one a person is holding. A visitor who
 * only looks at the prices costs one request. The last reply seen is kept in
 * localStorage, so a reply written after the customer left is shown when they
 * come back, and not shown twice.
 *
 * Returns whether a person has the conversation, for the line under the name.
 */
export function useStaffReplies(
  slug: string, session: string, messages: Msg[], setMessages: Dispatch<SetStateAction<Msg[]>>,
): boolean {
  const [held, setHeld] = useState(false);
  const seen = useRef(messages);
  seen.current = messages;
  const spoke = messages.some(m => m.role === "user");
  useEffect(() => {
    if (!slug || !session) return;
    const key = `automology-seen-${slug}`;
    let after = "";
    try { after = localStorage.getItem(key) ?? ""; } catch { /* private mode */ }
    let live = true;
    let timer: number | undefined;
    const tick = async () => {
      let watch = spoke;
      if (document.visibilityState === "visible") {
        try {
          const qs = new URLSearchParams({ slug, session });
          if (after) qs.set("after", after);
          const d = await (await fetch(`/api/chat/replies?${qs}`, { cache: "no-store" })).json();
          if (!live) return;
          if (d?.ok) {
            setHeld(!!d.held);
            const got = (d.messages ?? []) as { id: string; body: string; at: string }[];
            const fresh = got.filter(m => !seen.current.some(x => x.id === m.id));
            if (fresh.length) {
              setMessages(cur => [...cur, ...fresh.map(m => ({ role: "agent" as const, text: m.body, staff: true, id: m.id }))]);
            }
            if (got.length) {
              after = got[got.length - 1].at;
              try { localStorage.setItem(key, after); } catch { /* private mode */ }
            }
            const recent = !!d.last_at && Date.now() - Date.parse(d.last_at) < 86_400_000;
            watch = spoke || !!d.held || (!!d.conversation && recent);
          }
        } catch { /* the next tick tries again */ }
      }
      if (live && watch) timer = window.setTimeout(tick, 15_000);
    };
    tick();
    return () => { live = false; window.clearTimeout(timer); };
  }, [slug, session, spoke, setMessages]);
  return held;
}

/** After a move or a cancellation, the cards already on screen are out of date.
    Each is read again from the diary rather than guessed from the reply. */
export async function refreshBookings(messages: Msg[]): Promise<Msg[]> {
  return Promise.all(messages.map(async m => {
    if (!m.booking?.token) return m;
    try {
      const d = await (await fetch(`/api/manage?token=${encodeURIComponent(m.booking.token)}`)).json();
      if (!d?.ok) return m;
      return { ...m, booking: { ...m.booking, at: d.booking.when_iso, with: d.booking.with ?? null,
                                cancelled: d.booking.status === "cancelled" } };
    } catch { return m; }
  }));
}

export function ChatRoom({
  name, business, look, sector, color, mood, lang, timezone, address, mapUrl,
  messages, busy, suggestions, services, input, setInput, onSend, inputRef,
  voice, sound, onSound, onTalk, onClose, note,
}: {
  name: string; business: string; look?: Look; sector?: string; color: string; mood: Mood; lang: LangCode;
  timezone?: string; address?: string | null; mapUrl?: string | null;
  messages: Msg[]; busy: boolean; suggestions: string[]; services: RoomService[];
  input: string; setInput: (s: string) => void; onSend: (s: string) => void; inputRef: RefObject<HTMLInputElement>;
  voice: ReturnType<typeof useVoice>; sound: boolean; onSound: () => void; onTalk: () => void;
  /** Leaves the chat. Absent where there is nothing to go back to. */
  onClose?: () => void;
  /** The line under the name. */
  note: string;
}) {
  const t = COPY[lang];
  const face = !!lookImage(look);
  const fresh = messages.length < 2;
  const log = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const calm = useReducedMotion() || !!look?.still;

  // The log itself is scrolled, not the last message into view: that moved the
  // whole page on a computer every time a reply arrived.
  const settled = useRef(false);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: settled.current && !calm ? "smooth" : "auto" });
    settled.current = messages.length > 0;
  }, [messages, busy, calm]);

  // The keyboard opening makes the room shorter; keep the last message in sight.
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const say = (s: string) => { setMenu(false); onSend(s); };
  const last = messages[messages.length - 1];

  return (
    <div className="cr" data-look={face ? "face" : "simple"} data-fresh={fresh ? "" : undefined} data-mood={mood}>
      <RoomScene look={look} mood={mood} sector={sector} />

      <header className="cr-top">
        {face && <span className="cr-mini"><AgentFace look={look} name={name} color={color} size={42} radius={21} mood={mood} /></span>}
        <div className="cr-id">
          <b>{name}</b>
          <small><i className={busy ? "busy" : ""} />{note}</small>
        </div>
        <div className="cr-tools">
          {voice.canSpeak && (
            <button className={sound ? "on" : ""} onClick={onSound} aria-pressed={sound}
                    aria-label={t.soundOn} title={sound ? t.soundOn : t.soundOff}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                {sound
                  ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  : <path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
              </svg>
            </button>
          )}
          {onClose && (
            <button className="cr-x" onClick={onClose} aria-label={t.close}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
            </button>
          )}
        </div>
      </header>

      <div className="cr-log" ref={log} role="log" aria-live="polite">
        <div className="cr-col">
          {messages.map((m, i) => (
            <div key={i} className={`cr-row ${m.role} ${m.staff ? "staff" : ""} ${messages[i + 1]?.role === m.role ? "" : "end"}`}>
              {m.staff && !messages[i - 1]?.staff && <span className="cr-from">{fill(t.fromTeam, { business })}</span>}
              <div className="cr-b" dir="auto">{m.text}</div>
              {m.booking && <Ticket b={m.booking} business={business} lang={lang} timezone={timezone}
                                    address={address} mapUrl={mapUrl} fresh={i === messages.length - 1} />}
            </div>
          ))}
          {/* Answers the customer can give with one tap, on their own side of
              the conversation and shaped like the message they will become. */}
          {!busy && fresh && suggestions.length > 0 && (
            <div className="cr-say">
              {suggestions.slice(0, 3).map(q => <button key={q} dir="auto" onClick={() => say(q)}>{q}</button>)}
            </div>
          )}
          {!busy && !fresh && !!last?.times?.length && (
            <div className="cr-say times">
              {last.times.map(x => (
                <button key={x.label + x.time} onClick={() => say(`${x.label}, ${x.time}`)}>
                  <small>{x.label}</small><b>{x.time}</b>
                </button>
              ))}
            </div>
          )}
          {busy && <div className="cr-row agent end"><div className="cr-b cr-dots"><i /><i /><i /></div></div>}
        </div>
      </div>

      {menu && <button className="cr-shut" onClick={() => setMenu(false)} aria-label={t.close} />}
      <div className={`cr-menu ${menu ? "on" : ""}`} {...(menu ? {} : { inert: "" } as object)}>
        <p>{t.services}</p>
        <div>
          {services.map(s => (
            <button key={s.name} onClick={() => say(s.name)}>
              <span><b><bdi>{s.name}</bdi></b>{s.minutes ? <small>{fill(t.minutes, { n: s.minutes })}</small> : null}</span>
              <em>{s.price != null ? `${s.currency} ${Number(s.price).toFixed(0)}` : t.askAboutIt}</em>
            </button>
          ))}
        </div>
      </div>

      <div className="cr-foot">
        <div className="cr-bar">
          {services.length > 0 && (
            <button className={`cr-list ${menu ? "on" : ""}`} onClick={() => { inputRef.current?.blur(); setMenu(o => !o); }}
                    aria-expanded={menu} aria-label={t.services} title={t.services}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 7h10M4 12h16M4 17h7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
            </button>
          )}
          <input ref={inputRef} value={input} maxLength={1000} enterKeyHint="send" autoComplete="off" dir="auto"
            onFocus={() => setMenu(false)}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(input); } }}
            placeholder={voice.listening ? t.listening : voice.blocked ? t.micBlocked : t.typeMessage} aria-label={t.typeMessage} />
          {/* With nothing typed, the button is a microphone, as in the
              messaging apps customers already use. */}
          {voice.canListen && !input.trim() && !busy
            ? <button className={`cr-go ${voice.listening ? "live" : ""}`} onClick={onTalk}
                      aria-pressed={voice.listening} aria-label={voice.listening ? t.listening : t.speak}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
            : <button className="cr-go" onClick={() => say(input)} disabled={busy || !input.trim()} aria-label={t.send}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>}
        </div>
      </div>
    </div>
  );
}

/** The receptionist and the wall behind them, without the conversation. The
    page's opening screen on a phone uses it too, so opening the chat does not
    change the picture, only what is said in it. */
export function RoomScene({ look, mood, sector }: { look?: Look; mood: Mood; sector?: string }) {
  return (
    <div className="cr-scene" aria-hidden>
      <span className="cr-sun" />
      {lookImage(look)
        ? <span className="cr-photo"><LiveFace look={look!} mood={mood} name="" /></span>
        : <Stander look={look} mood={mood} sector={sector} />}
    </div>
  );
}

/** The Simple figure at the size of the room. Its colour and place are left to
    the stylesheet, so stepping back into the wall is one movement. */
function Stander({ look, mood, sector }: { look?: Look; mood: Mood; sector?: string }) {
  const pose = useMoodPose(mood, look?.still);
  return (
    <span className={`cr-man ${look?.still ? "gd-quiet" : ""}`}>
      <Guide pose={pose} color="" accent="var(--prp)" figure={look?.figure} cover={look?.cover} trade={tradeFor(sector)} />
    </span>
  );
}

/**
 * The appointment, as something to keep. Day and time are what the customer
 * will look for again, so they are the size of a headline.
 */
function Ticket({ b, business, lang, timezone, address, mapUrl, fresh }: {
  b: Booking; business: string; lang: LangCode; timezone?: string;
  address?: string | null; mapUrl?: string | null;
  /** Just made, so it arrives with a little ceremony. */
  fresh: boolean;
}) {
  const t = COPY[lang];
  const at = new Date(b.at);
  if (isNaN(at.getTime())) return null;
  const tz = timezone || "Asia/Kuala_Lumpur";
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[lang], { timeZone: tz, ...o }).format(at);

  function calendar() {
    const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
    const esc = (s: string) => s.replace(/([\\,;])/g, "\\$1").replace(/\n/g, "\\n");
    const link = b.token ? `${location.origin}/b/${b.token}` : "";
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Automology//EN", "BEGIN:VEVENT",
      `UID:${b.token ?? stamp(at)}@automology`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(at)}`,
      `DTEND:${stamp(new Date(at.getTime() + (b.minutes ?? 30) * 60000))}`,
      `SUMMARY:${esc(`${b.service}, ${business}`)}`,
      ...(address ? [`LOCATION:${esc(address)}`] : []), ...(link ? [`DESCRIPTION:${link}`] : []),
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "appointment.ics";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  return (
    <div className={`tk ${b.cancelled ? "off" : ""} ${fresh ? "new" : ""}`}>
      <div className="tk-top">
        <span className="tk-state">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d={b.cancelled ? "M7 7l10 10M17 7L7 17" : "M5 12.5l4.5 4.5L19 7.5"} stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {b.cancelled ? t.cancelled : t.booked}
        </span>
        <b className="tk-time"><bdi dir="ltr">{f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</bdi></b>
        <span className="tk-day">{f({ weekday: "long", day: "numeric", month: "long" })}</span>
      </div>
      <div className="tk-low">
      <div className="tk-body">
        <b><bdi>{b.service}</bdi></b>
        <span>{[b.with && fill(t.withWho, { name: `\u2068${b.with}\u2069` }), b.minutes && fill(t.minutes, { n: b.minutes })].filter(Boolean).join(" · ") || business}</span>
        {address && <span><bdi>{address}</bdi></span>}
      </div>
      {!b.cancelled && (
        <div className="tk-acts">
          <button onClick={calendar}>{t.addToCalendar}</button>
          {b.token && <a href={`/b/${b.token}`} target="_blank" rel="noreferrer">{t.changeBooking}</a>}
          {mapUrl && <a href={mapUrl} target="_blank" rel="noreferrer">{t.directions}</a>}
        </div>
      )}
      </div>
    </div>
  );
}

/** Wants roomVars() on a parent, along with --display and --dw from lib/lookFonts. */
export const CHAT_CSS = `
.cr { --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  position: relative; isolation: isolate; width: 100%; height: 100%; overflow: hidden; container-type: size;
  display: flex; flex-direction: column; background: var(--c); color: var(--on); }
.cr button { font: inherit; border: 0; cursor: pointer; }
.cr :focus-visible { outline: 2.5px solid var(--on); outline-offset: 2px; }

/* the room */
.cr-scene { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
/* The second colour, as a glow the first one fades into. It comes from the
   side and never from the top, where the name has to be read. The mixes are
   spelt out in oklch because a plain fade between two strong colours goes
   through grey on the way. Only ever moved and scaled, which phones do for
   free; a moving gradient or a blur would be redrawn on every frame. */
.cr-sun { position: absolute; width: max(170cqw, 105cqh); aspect-ratio: 1; border-radius: 50%; right: -72cqw; top: -8cqh; transition: transform 1.1s var(--ease), opacity .9s;
  --m: color-mix(in oklch, var(--c2) 62%, var(--c)); --n: color-mix(in oklch, var(--c2) 26%, var(--c)); }
.cr-sun::before { content: ""; position: absolute; inset: 0; border-radius: 50%; animation: crDrift 16s ease-in-out infinite alternate;
  background: radial-gradient(closest-side, var(--c2), var(--m) 34%, var(--n) 66%, color-mix(in oklch, var(--c) 100%, transparent) 88%, transparent); }
[dir="rtl"] .cr-sun { right: auto; left: -72cqw; }
.cr:not([data-fresh]) .cr-sun { opacity: .6; transform: translateY(-6%) scale(.86); }
.cr[data-mood="booked"] .cr-sun { opacity: 1; transform: translate(-14%, 6%) scale(1.7); transition-duration: .8s; }
[dir="rtl"] .cr[data-mood="booked"] .cr-sun { transform: translate(14%, 6%) scale(1.7); }
@keyframes crDrift { from { transform: translate(3%, -5%); } to { transform: translate(-7%, 8%); } }

.cr-man { --prp: var(--prop); position: absolute; display: block; height: 96cqh; aspect-ratio: 120 / 172; left: 50%; top: 9cqh;
  color: var(--fig); transform: translateX(-54%); transform-origin: 50% 14%; transition: transform 1.1s var(--ease), color .7s; }
.cr-man .gd { width: 100%; height: 100%; }
/* Fades out towards the messages, so the greeting is not set on his legs. */
.cr[data-fresh] .cr-man { -webkit-mask-image: linear-gradient(#000 40%, transparent 66%); mask-image: linear-gradient(#000 40%, transparent 66%); }
.cr:not([data-fresh]) .cr-man { --prp: var(--c); color: var(--wall); transform: translate(-50%, 1%) scale(1.16); }
/* The raised hand of the mark. Arms at his sides, the messages hid all but
   the head, and a head alone is only a circle. */
.cr:not([data-fresh]) .cr-man .gd[data-pose="idle"] .gd-ar { transform: rotate(-84deg); }
.cr:not([data-fresh]) .cr-man .gd[data-pose="idle"] .gd-er { transform: rotate(-66deg); }
.cr:not([data-fresh]) .cr-man .gd [fill="#fff"] { fill: var(--wall); }
.cr[data-mood="booked"] .cr-man { --prp: var(--prop); color: var(--fig); transform: translateX(-50%) scale(1); }
[dir="rtl"] .cr-man .gd { transform: scaleX(-1); }

/* A photograph keeps the top of the room and melts into the colour below. */
.cr-photo { position: absolute; inset: 0 0 auto; height: 74cqh; transition: height 1s var(--ease);
  -webkit-mask-image: linear-gradient(#000 58%, transparent 98%); mask-image: linear-gradient(#000 58%, transparent 98%); }
.cr-photo .lf img { object-position: center 18%; }
.cr:not([data-fresh]) .cr-photo { height: 46cqh; }
/* Under a photograph it warms the foot of the room instead. */
.cr[data-look="face"] .cr-sun { top: auto; bottom: -58cqh; opacity: .55; }
.cr[data-look="face"][data-mood="booked"] .cr-sun { opacity: 1; transform: translate(-10%, -14%) scale(1.3); }
.cr[data-look="face"]::after { content: ""; position: absolute; z-index: -1; inset: 0 0 auto; height: 150px; background: linear-gradient(rgba(0,0,0,.62), rgba(0,0,0,.34) 48%, transparent); }

/* who they are talking to */
.cr-top { flex: none; display: flex; align-items: center; gap: 12px; padding: 16px 16px 10px 20px; padding-top: calc(16px + env(safe-area-inset-top)); }
[dir="rtl"] .cr-top { padding-inline: 20px 16px; }
.cr-mini { display: none; flex: none; }
.cr-id { min-width: 0; flex: 1; }
.cr-id b { display: block; font-family: var(--display); font-weight: var(--dw); font-size: 27px; line-height: 1.05; letter-spacing: -.012em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cr-id small { display: flex; align-items: center; gap: 7px; font-size: 14px; margin-top: 3px; }
.cr-id small i { width: 8px; height: 8px; border-radius: 50%; flex: none; background: #2FD06E; box-shadow: 0 0 0 2px color-mix(in oklab, var(--on) 85%, transparent); }
.cr-id small i.busy { animation: crBusy .7s ease-in-out infinite alternate; }
.cr[data-look="face"] .cr-top { color: #fff; }
/* The same narrow cut as the page's headings. */
.cr[data-look="simple"] :is(.cr-id b, .cr-menu p, .cr-say.times b) { font-stretch: 75%; }
.cr[data-look="simple"] .cr-id b { font-size: 31px; }
.cr-tools { display: flex; gap: 8px; }
.cr-tools button { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: #0B0B0B; transition: transform .35s var(--spring), background .2s; }
.cr-tools button.on { background: #0B0B0B; color: #fff; }
.cr-tools button:active { transform: scale(.9); }

/* what has been said. It gathers at the foot, by the thumb. */
.cr-log { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; display: flex; flex-direction: column; padding: 34px 14px 8px;
  -webkit-mask-image: linear-gradient(transparent, #000 34px); mask-image: linear-gradient(transparent, #000 34px); }
.cr-log::-webkit-scrollbar { display: none; }
.cr[data-look="face"]:not([data-fresh]) .cr-log { margin-top: calc(34cqh - 90px); }
.cr-col { width: 100%; max-width: 560px; margin: auto auto 0; display: flex; flex-direction: column; gap: 4px; }
.cr-row { display: flex; flex-direction: column; align-items: flex-start; }
.cr-row.user { align-items: flex-end; }
.cr-row.end { margin-bottom: 8px; }
.cr-b { max-width: 84%; font-size: 16.5px; line-height: 1.42; padding: 12px 17px; border-radius: 24px; white-space: pre-wrap; overflow-wrap: anywhere;
  background: #fff; color: #0B0B0B; animation: crPop .5s var(--spring) both; transform-origin: 0 100%; }
[dir="rtl"] .cr-row.agent .cr-b, .cr-row.user .cr-b { transform-origin: 100% 100%; }
[dir="rtl"] .cr-row.user .cr-b { transform-origin: 0 100%; }
.cr-row.user .cr-b { background: var(--me); color: #fff; }
.cr-from { font-size: 12px; opacity: .75; margin: 6px 4px 3px; }
.cr-row.agent.end .cr-b { border-end-start-radius: 6px; }
.cr-row.user.end .cr-b { border-end-end-radius: 6px; }
.cr[data-fresh] .cr-b { font-size: 19px; line-height: 1.35; padding: 16px 20px; border-radius: 28px; border-end-start-radius: 6px; max-width: 88%; }
.cr-dots { display: flex; gap: 5px; padding: 18px !important; }
.cr-dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--me); animation: crBob 1.1s infinite; }
.cr-dots i:nth-child(2) { animation-delay: .15s; } .cr-dots i:nth-child(3) { animation-delay: .3s; }

.cr-say { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; padding: 2px 0 8px; }
.cr-say button { background: var(--me); color: #fff; font-size: 16px; font-weight: 550; line-height: 1.3; text-align: start; padding: 12px 18px; border-radius: 24px; border-end-end-radius: 6px;
  animation: crPop .5s var(--spring) both; transform-origin: 100% 100%; transition: background .2s, color .2s, transform .3s var(--spring); }
.cr-say button:nth-child(2) { animation-delay: .08s; } .cr-say button:nth-child(3) { animation-delay: .16s; }
.cr-say button:active { transform: scale(.96); }
@media (hover: hover) { .cr-say button:hover { background: var(--c2); color: var(--on2); } }
.cr-say.times { flex-direction: row; justify-content: flex-end; flex-wrap: wrap; }
.cr-say.times button { background: var(--c2); color: var(--on2); border-radius: 18px; padding: 10px 16px 11px; min-width: 84px; }
.cr-say.times small { display: block; font-size: 13px; }
.cr-say.times b { display: block; font-family: var(--display); font-weight: var(--dw); font-size: 25px; line-height: 1; margin-top: 3px; }
@media (hover: hover) { .cr-say.times button:hover { background: #fff; color: #0B0B0B; } }

/* the booking */
.tk { width: min(100%, 372px); margin: 8px 0 4px; color: #0B0B0B; filter: drop-shadow(0 8px 14px rgba(0,0,0,.12)); }
.tk.new { animation: tkIn .8s var(--spring) .25s both; }
.tk-top { padding: 18px 22px 22px; background: var(--c2); color: var(--on2); border-radius: 28px 28px 0 0; --at: 100%; }
.tk-low { margin-top: -1px; background: #fff; border-radius: 0 0 28px 28px; --at: 0%; }
/* The bite out of each side, where a paper ticket would tear. Cut away rather
   than painted over, because what is behind it changes. */
.tk-top, .tk-low {
  -webkit-mask: radial-gradient(circle 11px at 0 var(--at), transparent 96%, #000) 0 0 / 51% 100% no-repeat, radial-gradient(circle 11px at 100% var(--at), transparent 96%, #000) 100% 0 / 51% 100% no-repeat;
  mask: radial-gradient(circle 11px at 0 var(--at), transparent 96%, #000) 0 0 / 51% 100% no-repeat, radial-gradient(circle 11px at 100% var(--at), transparent 96%, #000) 100% 0 / 51% 100% no-repeat; }
.tk-state { display: inline-flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 650; }
.tk-time { display: block; font-family: var(--display); font-weight: var(--dw); font-size: 92px; line-height: .86; letter-spacing: -.03em; margin: 12px 0 10px; font-variant-numeric: tabular-nums; }
.cr[data-look="simple"] .tk-time { font-stretch: 62%; font-size: 108px; letter-spacing: -.012em; }
.tk-day { display: block; font-size: 19px; font-weight: 650; }
.tk-body { padding: 18px 22px 14px; display: grid; gap: 2px; font-size: 15.5px; color: #575757; }
.tk-body b { font-size: 19px; font-weight: 650; color: #0B0B0B; }
/* Side by side below the first, so the whole card fits under a photograph on
   a phone, "Booked" included. */
.tk-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 14px 14px; }
.tk-acts > * { display: grid; place-items: center; min-height: 48px; border-radius: 99px; padding: 0 8px; text-align: center; line-height: 1.15; font-size: 15px !important; font-weight: 600 !important; text-decoration: none; background: #F1F1F1; color: #0B0B0B; transition: transform .3s var(--spring); }
.tk-acts > :first-child { background: #0B0B0B; color: #fff; grid-column: 1 / -1; }
.tk-acts > :active { transform: scale(.97); }
.tk-acts > :nth-child(2):last-child { grid-column: 1 / -1; }
.tk.off .tk-top { background: #E4E4E4; color: #575757; }
.tk.off .tk-time { text-decoration: line-through; text-decoration-thickness: 6px; }

/* the price list, within reach of the thumb at any point in the conversation */
.cr-shut { position: absolute; inset: 0; z-index: 3; background: rgba(0,0,0,.28); animation: crFade .25s both; }
.cr-menu { position: absolute; z-index: 4; inset-inline: 10px; bottom: calc(82px + env(safe-area-inset-bottom)); max-width: 560px; margin-inline: auto; max-height: calc(100% - 170px); display: flex; flex-direction: column;
  background: #fff; color: #0B0B0B; border-radius: 28px; padding: 20px 8px 8px; transform: translateY(24px) scale(.97); transform-origin: 30px 100%; opacity: 0; visibility: hidden; transition: transform .4s var(--spring), opacity .18s, visibility 0s .2s; }
.cr-menu.on { transform: none; opacity: 1; visibility: visible; transition-delay: 0s; }
.cr-menu p { font-family: var(--display); font-weight: var(--dw); font-size: 26px; line-height: 1; letter-spacing: -.012em; margin: 0 14px 10px; }
.cr-menu > div { overflow-y: auto; overscroll-behavior: contain; }
.cr-menu > div button { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 16px; text-align: start; background: none; color: inherit; padding: 12px 14px; border-radius: 18px; }
.cr-menu > div button:active { background: #F1F1F1; }
@media (hover: hover) { .cr-menu > div button:hover { background: #F1F1F1; } }
.cr-menu span b { display: block; font-size: 17px; font-weight: 600; } .cr-menu span small { font-size: 14px; color: #575757; }
.cr-menu em { font-style: normal; font-weight: 650; font-size: 17px; white-space: nowrap; font-variant-numeric: tabular-nums; }

/* where they type */
.cr-foot { flex: none; padding: 8px 10px calc(10px + env(safe-area-inset-bottom)); position: relative; z-index: 5; }
.cr-bar { max-width: 580px; margin: 0 auto; display: flex; align-items: center; gap: 4px; background: #fff; border-radius: 99px; padding: 6px; }
/* 16px or more, or iOS zooms the whole page in when the box is tapped. */
.cr-bar input { flex: 1; min-width: 0; height: 48px; border: 0; background: none; font: inherit; font-size: 17px; color: #0B0B0B; padding: 0 10px; outline: none; }
.cr-bar input:first-child { padding-inline-start: 18px; }
.cr-bar input::placeholder { color: #6B6B6B; }
.cr-bar:focus-within { box-shadow: 0 0 0 3px color-mix(in oklab, var(--on) 40%, transparent); }
.cr-list, .cr-go { width: 48px; height: 48px; flex: none; border-radius: 50%; display: grid; place-items: center; transition: transform .35s var(--spring), background .2s, color .2s, opacity .2s; }
.cr-list { background: none; color: #0B0B0B; } .cr-list.on { background: #0B0B0B; color: #fff; }
.cr-go { background: var(--c); color: var(--on); }
.cr-go:disabled { background: #EDEDED; color: #8A8A8A; cursor: default; }
.cr-go.live { background: #E5484D; color: #fff; animation: crMic 1.3s ease-out infinite; }
.cr-list:active, .cr-go:active:not(:disabled) { transform: scale(.9); }

/* On a computer the room is wider than it is tall, and a photograph across the
   top of it is all forehead. The person stands beside the conversation. */
@container (min-width: 640px) {
  .cr-photo, .cr:not([data-fresh]) .cr-photo { height: 100%; width: 60cqw; inset-inline: 0 auto; -webkit-mask-image: linear-gradient(to right, #000 52%, transparent 96%); mask-image: linear-gradient(to right, #000 52%, transparent 96%); }
  [dir="rtl"] .cr-photo { -webkit-mask-image: linear-gradient(to left, #000 52%, transparent 96%) !important; mask-image: linear-gradient(to left, #000 52%, transparent 96%) !important; }
  .cr[data-look="face"] .cr-log { margin-top: 0 !important; }
  .cr[data-look="face"] :is(.cr-col, .cr-bar) { width: 54cqw; max-width: 460px; margin-inline: auto 10px; }
  .cr[data-look="face"] .cr-menu { inset-inline: auto 20px; width: min(54cqw, 460px); }
  .cr[data-look="face"] .cr-id b { font-size: 34px; }
}

/* With the keyboard up there is room for the words and little else, so the
   photograph gives way to a small one beside the name. */
@container (max-height: 540px) {
  .cr-photo { display: none; }
  .cr-mini { display: block; }
  .cr[data-look="face"] .cr-log { margin-top: 0 !important; }
  .cr[data-fresh] .cr-b { font-size: 17px; padding: 12px 17px; }
  .cr-man { opacity: .5; }
  .cr-top { padding-top: 10px; padding-bottom: 4px; }
  .cr-id b { font-size: 22px; }
}

.cr[data-look="face"] :is(.cr-b, .cr-say button) { animation-name: crFade; }
@keyframes crPop { from { opacity: 0; transform: translateY(12px) scale(.9); } to { opacity: 1; transform: none; } }
@keyframes crFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes crBob { 0%, 60%, 100% { transform: translateY(0); opacity: .4; } 30% { transform: translateY(-5px); opacity: 1; } }
@keyframes crBusy { to { opacity: .25; } }
@keyframes crMic { 0% { box-shadow: 0 0 0 0 rgba(229,72,77,.55); } 100% { box-shadow: 0 0 0 14px rgba(229,72,77,0); } }
@keyframes tkIn { from { opacity: 0; transform: translateY(40px) rotate(-4deg) scale(.9); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .cr *, .cr *::before { animation-duration: .01ms !important; animation-delay: 0s !important; transition-duration: .01ms !important; } }
`;
