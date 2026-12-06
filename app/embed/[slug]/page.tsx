"use client";

/**
 * What the embedded iframe shows. Just the conversation — no page furniture,
 * no services list, no hours table. Those belong on the hosted page; here the
 * business's own site is already providing the context.
 *
 * Kept deliberately light: this loads inside someone else's website, and a
 * heavy widget makes their site feel slow even though it isn't.
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { COPY, isRtl, detectLang, type LangCode } from "@/lib/i18n";
import { AgentFace } from "@/components/AgentFace";
import { LiveFigure, GUIDE_CSS, type Mood } from "@/components/Guide";
import { lookImage, tradeFor, type Look } from "@/lib/looks";

type Config = {
  business_name: string; agent_name: string; color: string;
  subtitle: string; greeting: string; suggestions: string[];
  look?: Look; vertical?: string;
};
type Msg = { role: "user" | "agent"; text: string };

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
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const t = COPY[lang];
  const rtl = isRtl(lang);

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

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); },
            [messages, busy]);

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
      setMessages(m => [...m, { role: "agent", text: d.reply ?? fallback(d.error) }]);
      window.clearTimeout(flashTimer.current);
      setFlash(d.booked ? "booked" : "replied");
      flashTimer.current = window.setTimeout(() => setFlash(null), d.booked ? 3400 : 1600);
    } catch {
      setMessages(m => [...m, { role: "agent", text: fallback() }]);
    } finally { setBusy(false); sending.current = false; }
  }, [busy, session, slug]);

  if (!cfg) return (
    <div className="em-load" role="status" aria-label="Loading"><i /><i /><i />
      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS }} /></div>
  );

  const C = cfg.color || "#3A2EFF";
  const simple = !lookImage(cfg.look);
  const mood: Mood = busy ? "thinking" : flash ?? (input.trim() ? "listening" : "idle");
  const first = messages.length === 1;

  return (
    <div className="em" dir={rtl ? "rtl" : "ltr"} data-look={simple ? "simple" : "face"}
         style={{ "--c": C } as React.CSSProperties}>
      {/* Same two atmospheres as the hosted page; see the note above CALM_FONT
          in app/demo/[slug]/page.tsx. */}
      {!simple && <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap" />}
      <header className="em-head">
        {simple
          ? <LiveFigure mood={mood} name={cfg.agent_name} color={C} width={40} height={40} radius={12}
                        figure={cfg.look?.figure} cover={cfg.look?.cover} still={cfg.look?.still}
                        trade={tradeFor(cfg.vertical)} />
          : <AgentFace look={cfg.look} name={cfg.agent_name} color={C} size={40} radius={12} live />}
        <div>
          <div className="em-name">{cfg.agent_name}</div>
          <div className="em-sub"><i />{cfg.business_name}</div>
        </div>
      </header>

      <div className="em-log">
        {messages.map((m, i) => (
          <div key={i} className={`em-row ${m.role}`}>
            <div className={`em-bub ${m.role}`}>{m.text}</div>
          </div>
        ))}
        {busy && (
          <div className="em-row agent">
            <div className="em-bub agent em-dots"><i /><i /><i /></div>
          </div>
        )}
        {first && !busy && (
          <div className="em-chips">
            {(cfg.suggestions ?? []).slice(0, 3).map(q => (
              <button key={q} onClick={() => send(q)}>{q}</button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="em-in">
        <input ref={inputRef} value={input} disabled={busy}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") send(input); }}
          placeholder={t.typeMessage} aria-label={t.typeMessage} />
        <button onClick={() => send(input)} disabled={busy || !input.trim()}
          aria-label={t.send}>{t.send}</button>
      </div>

      <style dangerouslySetInnerHTML={{ __html: CSS + GUIDE_CSS }} />
    </div>
  );
}

function fallback(error?: string) {
  if (error === "origin_not_allowed")
    return "This chat isn't enabled for this website yet.";
  return "Give me a moment — I'll have someone get back to you.";
}

const CSS = `
html,body{margin:0;height:100%;background:#fff}
.em-load{height:100vh;display:flex;align-items:center;justify-content:center;gap:6px}
.em-load i{width:7px;height:7px;border-radius:50%;background:#9C9CB0;animation:emBob 1.1s infinite}
.em-load i:nth-child(2){animation-delay:.15s}.em-load i:nth-child(3){animation-delay:.3s}
.em{--line:#E6E6EE;--ink:#0B0B14;--ink-2:#55556A;--fade:#9C9CB0;--wash:#F5F5F9;
  --spring:cubic-bezier(.34,1.35,.64,1);
  height:100vh;display:flex;flex-direction:column;background:#fff;color:var(--ink);
  font-family:"Bricolage Grotesque",system-ui,-apple-system,"Segoe UI",sans-serif}
.em-head{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line);flex:none}
.em-mark{width:38px;height:38px;border-radius:12px;background:var(--c);color:#fff;
  display:grid;place-items:center;font-weight:760;font-size:16px}
.em-name{font-weight:700;font-size:15px;letter-spacing:-.02em}
.em-sub{font-size:12px;color:var(--ink-2);display:flex;align-items:center;gap:6px;margin-top:1px}
.em-sub i{width:7px;height:7px;border-radius:50%;background:#1DB45A}
.em-log{flex:1;overflow-y:auto;padding:16px;-webkit-overflow-scrolling:touch}
.em-row{display:flex;margin-bottom:8px}
.em-row.user{justify-content:flex-end}
.em-row.agent{justify-content:flex-start}
.em-bub{max-width:84%;padding:10px 14px;font-size:14.5px;line-height:1.45;border-radius:18px;
  white-space:pre-wrap;animation:emPop .5s var(--spring) both}
.em-bub.user{background:var(--c);color:#fff;border-end-end-radius:5px;transform-origin:bottom right}
.em-bub.agent{background:var(--wash);border-end-start-radius:5px;transform-origin:bottom left}
.em-dots{display:flex;gap:4px;align-items:center;padding:14px}
.em-dots i{width:6px;height:6px;border-radius:50%;background:var(--fade);animation:emBob 1.1s infinite}
.em-dots i:nth-child(2){animation-delay:.15s}.em-dots i:nth-child(3){animation-delay:.3s}
.em-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.em-chips button{background:#fff;border:1px solid var(--line);color:var(--ink);border-radius:12px;
  padding:8px 13px;font-size:13.5px;cursor:pointer;font-family:inherit;text-align:start;
  transition:border-color .2s,transform .4s var(--spring)}
.em-chips button:hover{border-color:var(--ink);transform:translateY(-1px)}
.em-in{display:flex;gap:8px;padding:12px;border-top:1px solid var(--line);background:#fff;flex:none}
.em-in input{flex:1;min-width:0;height:44px;border:1px solid transparent;border-radius:12px;
  padding:0 14px;font-size:15px;font-family:inherit;background:var(--wash);color:var(--ink);transition:border-color .2s,background .2s}
.em-in input:focus{outline:none;background:#fff;border-color:var(--c)}
.em-in button{height:44px;background:var(--ink);color:#fff;border:0;border-radius:12px;
  padding:0 18px;font-size:14px;font-weight:650;cursor:pointer;font-family:inherit;transition:background .2s,transform .4s var(--spring)}
.em-in button:hover:not(:disabled){background:var(--c)}
.em-in button:active:not(:disabled){transform:scale(.95)}
.em-in button:disabled{opacity:.3;cursor:default}
.em[data-look="face"] .em-name{font-family:"Instrument Serif",Georgia,serif;font-weight:400;font-size:19px;letter-spacing:0}
.em[data-look="face"] .em-chips button{border-radius:99px}
.em[data-look="face"] .em-chips button:hover{transform:none}
.em[data-look="face"] .em-in button{border-radius:99px;font-weight:550}
.em[data-look="face"] .em-in input{border-radius:99px}
.em[data-look="face"] .em-bub{animation-name:emFade}
@keyframes emFade{from{opacity:0}to{opacity:1}}
@keyframes emPop{from{opacity:0;transform:translateY(8px) scale(.95)}to{opacity:1;transform:none}}
@keyframes emBob{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}
`;
