"use client";

/**
 * What the embedded iframe shows. Just the conversation — no page furniture,
 * no services list, no hours table. Those belong on the hosted page; here the
 * business's own site is already providing the context.
 *
 * The chat itself is the one from the hosted page (components/ChatRoom.tsx), so
 * a customer meets the same receptionist in both places.
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { isRtl, detectLang, COPY, fill, type LangCode } from "@/lib/i18n";
import { GUIDE_CSS, type Mood } from "@/components/Guide";
import { LIVE_FACE_CSS } from "@/components/LiveFace";
import { ChatRoom, CHAT_CSS, roomVars, refreshBookings, useKeptChat, useStaffReplies, type Msg, type RoomService } from "@/components/ChatRoom";
import { useBrandPair } from "@/lib/logoColour";
import { lookImage, type Look } from "@/lib/looks";
import { lookFontHref, LOOK_FACE, LOOK_WEIGHT } from "@/lib/lookFonts";
import { useVoice } from "@/lib/voice";

type Config = {
  business_name: string; agent_name: string; color: string;
  subtitle: string; greeting: string; suggestions: string[];
  look?: Look; vertical?: string; logo_url?: string | null; services?: RoomService[];
  timezone?: string; address?: string | null; map_url?: string | null;
};

export default function Embed({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [cfg, setCfg] = useState<Config | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  // As on the full page: a moment after a reply for the Simple figure to react.
  const [flash, setFlash] = useState<null | "replied" | "booked">(null);
  const flashTimer = useRef<number>();
  const [session, setSession] = useState("");
  const [lang, setLang] = useState<LangCode>("en");
  const inputRef = useRef<HTMLInputElement>(null);

  const rtl = isRtl(lang);

  // Same voice as the hosted page: talk instead of type, hear the reply.
  // See lib/voice.ts. The preference is shared with the hosted page because
  // it is the same key on the same origin.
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
    fetch(`/api/widget-config?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then((c: Config) => { setCfg(c); setMessages([{ role: "agent", text: c.greeting }]); })
      .catch(() => setCfg(null));
  }, [slug]);

  useEffect(() => {
    const key = `automology-session-${slug}`;
    let s = "";
    try {
      s = localStorage.getItem(key) ?? "";
      if (!s) { s = `web-${Math.random().toString(36).slice(2)}-${Date.now()}`; localStorage.setItem(key, s); }
    } catch { s = `web-${Math.random().toString(36).slice(2)}`; }
    setSession(s);
    setTimeout(() => inputRef.current?.focus(), 200);
  }, [slug]);

  useKeptChat(`automology-chat-${slug}`, messages, setMessages);
  const held = useStaffReplies(slug, session, messages, setMessages);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  // Inside somebody's website the button that closes the chat belongs to the
  // frame around it. It used to float over the send button; now the frame's
  // script listens for this page's own close button and hides its spare one.
  // The message carries nothing, so any parent may receive it.
  const [framed, setFramed] = useState(false);
  useEffect(() => {
    if (!cfg || window.parent === window) return;
    setFramed(true);
    window.parent.postMessage("automology:ready", "*");
  }, [cfg]);

  // Held in a ref because busy only changes on the next render: a tap on
  // Send and Enter in the same instant both saw busy as false and sent twice.
  const sending = useRef(false);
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
        body: JSON.stringify({ slug, session, message: clean }),
      });
      const d = await res.json();
      // Empty while a person has the conversation; see useStaffReplies.
      if (!d.held) setMessages(m => [...m, { role: "agent", text: d.reply || fallback(d.error),
                                booking: d.booking ?? undefined, times: d.times?.length ? d.times : undefined }]);
      if (d.changed) refreshBookings(messagesRef.current).then(fresh =>
        setMessages(now => now.map((m, i) => (fresh[i]?.booking ? { ...m, booking: fresh[i].booking } : m))));
      if (soundRef.current && d.reply) speakRef.current(d.reply);
      window.clearTimeout(flashTimer.current);
      setFlash(d.booked ? "booked" : "replied");
      flashTimer.current = window.setTimeout(() => setFlash(null), d.booked ? 3400 : 1600);
    } catch {
      setMessages(m => [...m, { role: "agent", text: fallback() }]);
    } finally { setBusy(false); sending.current = false; }
  }, [busy, session, slug]);

  // Before the loading return, because a hook has to run on every render.
  const [C, C2] = useBrandPair(cfg?.color || "#0E6B50", cfg?.logo_url);

  if (!cfg) return (
    <div className="em-load" role="status" aria-label="Loading"><i /><i /><i />
      <style dangerouslySetInnerHTML={{ __html: CSS }} /></div>
  );

  const style = lookImage(cfg.look) ? cfg.look!.style : "simple";
  const mood: Mood = busy ? "thinking" : voice.listening ? "listening" : voice.speaking ? "replied"
    : flash ?? (input.trim() ? "listening" : "idle");
  const talk = () => voice.listen((text, final) => { setInput(text); if (final) send(text); });

  return (
    <div className="em" dir={rtl ? "rtl" : "ltr"} lang={lang}
         style={{ ...roomVars(C, C2), "--display": LOOK_FACE[style], "--dw": LOOK_WEIGHT[style] } as React.CSSProperties}>
      <link rel="stylesheet" href={lookFontHref(style, lang)} />
      <ChatRoom name={cfg.agent_name} business={cfg.business_name} look={cfg.look} sector={cfg.vertical} color={C}
                mood={mood} lang={lang} timezone={cfg.timezone} address={cfg.address} mapUrl={cfg.map_url}
                messages={messages} busy={busy} suggestions={cfg.suggestions ?? []} services={cfg.services ?? []}
                input={input} setInput={setInput} onSend={send} inputRef={inputRef}
                voice={voice} sound={sound} onSound={toggleSound} onTalk={talk}
                onClose={framed ? () => { voice.hush(); window.parent.postMessage("automology:close", "*"); } : undefined}
                note={held ? fill(COPY[lang].inPerson, { business: cfg.business_name }) : cfg.business_name} />
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS + LIVE_FACE_CSS + CHAT_CSS }} />
    </div>
  );
}

function fallback(error?: string) {
  if (error === "origin_not_allowed")
    return "This chat isn't enabled for this website yet.";
  return "Give me a moment — I'll have someone get back to you.";
}

const CSS = `
html,body{margin:0;height:100%}
.em-load{height:100vh;display:flex;align-items:center;justify-content:center;gap:6px}
.em-load i{width:7px;height:7px;border-radius:50%;background:#767676;animation:emBob 1.1s infinite}
.em-load i:nth-child(2){animation-delay:.15s}.em-load i:nth-child(3){animation-delay:.3s}
.em{height:100vh;height:100dvh;font-family:"Outfit","IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",sans-serif}
@keyframes emBob{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}
@media(prefers-reduced-motion:reduce){.em-load i{animation:none}}
`;
