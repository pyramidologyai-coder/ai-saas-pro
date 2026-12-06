"use client";

/**
 * The assistant, docked in the dashboard.
 *
 * It lives here rather than behind a URL because the whole point is that it's
 * within reach while you're already looking at the day. A separate link is a
 * thing you have to remember, and nobody remembers a second link.
 *
 * It began as the owner's insights assistant alone. It now fronts every
 * internal agent the business runs — owner insights, HR, payroll, finance — so
 * a manager can ask each of them from the one place. A switcher at the top
 * changes who you're talking to; each agent keeps its own thread for the life
 * of the panel. Only the owner insights agent opens with the day already
 * loaded, because only it has a diary to load — the others open quietly and
 * wait, since greeting an HR agent with "what's happening today?" reads as a
 * non-sequitur.
 */

import { useState, useRef, useEffect, useCallback, useMemo } from "react";

type Msg = { role: "user" | "assistant"; content: string };
type AgentLite = { slug: string; name: string; department: string | null; sector_id: string };

const OWNER_OPENERS = [
  "What's left today?",
  "Anything unconfirmed?",
  "How was this week?",
];

// A short label for an agent whose department wasn't set.
function deptOf(a: AgentLite): string {
  if (a.department) return a.department;
  switch (a.sector_id) {
    case "owner": return "Business insights";
    case "hr": return "HR";
    case "payroll": return "Payroll";
    case "finance": return "Finance";
    default: return "Staff assistant";
  }
}

export function Assistant({ slug, color, agents }:
  { slug: string; color: string; agents?: AgentLite[] }) {
  const [open, setOpen] = useState(false);
  // Threads are kept per agent, so switching back and forth doesn't lose what
  // was said. Keyed by agent slug; the owner-default (no agent) uses "".
  const [threads, setThreads] = useState<Record<string, Msg[]>>({});
  const [greeted, setGreeted] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Owner insights first, then the rest by name. Only internal agents reach
  // this console; the parent passes those.
  const roster = useMemo(() => {
    const list = agents ?? [];
    return [...list].sort((a, b) =>
      a.sector_id === "owner" ? -1
      : b.sector_id === "owner" ? 1
      : a.name.localeCompare(b.name));
  }, [agents]);

  const [currentSlug, setCurrentSlug] = useState<string | null>(null);
  // Resolve the selection against the current roster each render, so it stays
  // valid even if the roster loads after first paint.
  const current = roster.find(a => a.slug === currentSlug) ?? roster[0] ?? null;
  const key = current?.slug ?? "";
  const isOwner = current?.sector_id === "owner" || (!current && roster.length === 0);
  const messages = threads[key] ?? [];
  const name = current?.name ?? "your assistant";

  const send = useCallback(async (text: string, history?: Msg[]) => {
    const clean = text.trim();
    if (!clean || busy) return;

    const base = history ?? (threads[key] ?? []);
    const next: Msg[] = [...base, { role: "user", content: clean }];
    setThreads(t => ({ ...t, [key]: next }));
    setInput("");
    setBusy(true);

    try {
      // The slug goes in the URL, not just the body — the dashboard guard reads
      // it from there, and a request without it is rejected before it arrives.
      const res = await fetch(`/api/assistant?slug=${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // agent is the slug of whoever is selected; omitted for the owner
        // default so an older install with no owner slug still resolves it.
        body: JSON.stringify({ slug, messages: next, agent: current?.slug }),
      });
      const j = await res.json();
      setThreads(t => ({ ...t, [key]: [...(t[key] ?? next), {
        role: "assistant",
        content: j.reply ?? "I couldn't reach the assistant just then.",
      }] }));
    } catch {
      setThreads(t => ({ ...t, [key]: [...(t[key] ?? next), {
        role: "assistant",
        content: "Something went wrong. Try again in a moment.",
      }] }));
    } finally { setBusy(false); }
  }, [busy, threads, key, slug, current]);

  // Open — or switch to — an agent with its first useful line already there.
  // Only the owner insights agent is greeted automatically, because only it has
  // the day to report. The others show their suggestion chips and wait.
  useEffect(() => {
    if (!open || greeted[key]) return;
    setGreeted(g => ({ ...g, [key]: true }));
    if (isOwner) send("What's happening today?", []);
    setTimeout(() => inputRef.current?.focus(), 120);
  }, [open, greeted, key, isOwner, send]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, open]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) setOpen(false);
      // A dashboard shortcut people actually use.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(o => !o);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function pick(a: AgentLite) {
    if (a.slug === key) return;
    setCurrentSlug(a.slug);
  }

  const placeholder = isOwner
    ? "Confirm 2 · move 1 to 4pm · how was this week?"
    : `Ask ${name} anything`;

  return (
    <>
      {!open && (
        <button className="as-open" style={{ background: color }}
                onClick={() => setOpen(true)}>
          <span className="as-pulse" />
          Ask {roster.length > 1 ? "your team" : name}
          <kbd>⌘K</kbd>
        </button>
      )}

      {open && (
        <div className="as-panel" role="dialog" aria-label={`Ask ${name}`}>
          <header className="as-head" style={{ background: color }}>
            <div className="as-who">
              <span className="as-mark">{name.charAt(0).toUpperCase()}</span>
              <div>
                <div className="as-name">{name}</div>
                <div className="as-sub">
                  {current ? deptOf(current) : "Knows today’s diary"}
                </div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close">×</button>
          </header>

          {roster.length > 1 && (
            <div className="as-tabs" role="tablist" aria-label="Choose an assistant">
              {roster.map(a => (
                <button key={a.slug} role="tab"
                        aria-selected={a.slug === key}
                        className={`as-tab ${a.slug === key ? "on" : ""}`}
                        style={a.slug === key ? { borderColor: color, color } : undefined}
                        onClick={() => pick(a)}>
                  {a.name}
                </button>
              ))}
            </div>
          )}

          <div className="as-log">
            {messages.map((m, i) => (
              <div key={i} className={`as-row ${m.role}`}>
                <div className={`as-bub ${m.role}`}>{m.content}</div>
              </div>
            ))}
            {busy && (
              <div className="as-row assistant">
                <div className="as-bub assistant as-dots"><i /><i /><i /></div>
              </div>
            )}
            {isOwner && messages.length <= 2 && !busy && (
              <div className="as-chips">
                {OWNER_OPENERS.map(q => (
                  <button key={q} onClick={() => send(q)}
                          style={{ borderColor: color, color }}>{q}</button>
                ))}
              </div>
            )}
            {!isOwner && messages.length === 0 && !busy && (
              <div className="as-empty">
                Ask {name} about {deptOf(current!).toLowerCase()}. It answers from
                the notes and documents it&apos;s been given, and nothing outside them.
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="as-in">
            <input ref={inputRef} value={input} disabled={busy}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") send(input); }}
              placeholder={placeholder} />
            <button onClick={() => send(input)} disabled={busy || !input.trim()}
                    style={{ background: color }} aria-label="Send">→</button>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </>
  );
}

const CSS = `
.as-open{position:fixed;bottom:22px;inset-inline-end:22px;z-index:70;
  display:flex;align-items:center;gap:9px;color:#fff;border:0;border-radius:999px;
  padding:13px 20px;font-size:14px;font-weight:600;cursor:pointer;
  font-family:"Bricolage Grotesque",system-ui,sans-serif;
  box-shadow:0 10px 32px rgba(18,16,14,.24);
  transition:transform .16s ease,box-shadow .16s ease}
.as-open:hover{transform:translateY(-2px);box-shadow:0 14px 40px rgba(18,16,14,.3)}
.as-open kbd{background:rgba(255,255,255,.2);border-radius:5px;padding:2px 6px;
  font-size:10.5px;font-family:ui-monospace,Menlo,monospace}
.as-pulse{width:7px;height:7px;border-radius:50%;background:#fff;opacity:.9;
  animation:as-ping 2.4s ease-out infinite}
@keyframes as-ping{0%{transform:scale(.7);opacity:.9}70%{transform:scale(1.5);opacity:0}
  100%{opacity:0}}

.as-panel{position:fixed;bottom:22px;inset-inline-end:22px;z-index:75;
  width:min(400px,calc(100vw - 32px));height:min(560px,calc(100vh - 44px));
  background:#FFFFFF;border-radius:18px;overflow:hidden;display:flex;
  flex-direction:column;font-family:"Bricolage Grotesque",system-ui,sans-serif;
  box-shadow:0 0 0 1px #E6E6EE,0 26px 70px rgba(18,16,14,.26);
  animation:as-in .26s cubic-bezier(.2,.9,.3,1.05) both}
@keyframes as-in{from{opacity:0;transform:translateY(14px) scale(.97)}}
@media(max-width:520px){
  .as-panel{inset:0;width:100%;height:100%;border-radius:0}
  .as-open kbd{display:none}
  .as-tabs{padding:11px 12px}
  .as-tab{padding:9px 15px;font-size:13px}
  .as-in input{font-size:16px}
}

.as-head{color:#fff;padding:14px 16px;display:flex;justify-content:space-between;
  align-items:center;gap:10px;flex:none}
.as-who{display:flex;align-items:center;gap:10px}
.as-mark{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.22);
  display:grid;place-items:center;font-weight:600;font-size:15px}
.as-name{font-weight:600;font-size:14.5px}
.as-sub{font-size:11px;opacity:.85;margin-top:1px}
.as-head button{background:none;border:0;color:#fff;font-size:23px;line-height:1;
  cursor:pointer;opacity:.85;padding:0 2px}

/* The agent switcher. A quiet rail of tabs, scrollable if a business runs
   several internal agents, so it never pushes the conversation off-screen. */
.as-tabs{display:flex;gap:6px;padding:9px 12px;border-bottom:1px solid #E6E6EE;
  overflow-x:auto;flex:none;background:#FBFBFD;
  -webkit-overflow-scrolling:touch;scrollbar-width:none}
.as-tabs::-webkit-scrollbar{display:none}
.as-tab{white-space:nowrap;background:#fff;border:1px solid #E6E6EE;
  border-radius:999px;padding:6px 12px;font-size:12px;font-weight:600;
  cursor:pointer;font-family:inherit;color:#56566A}
.as-tab.on{border-width:1.5px}

.as-log{flex:1;overflow-y:auto;padding:16px}
.as-row{display:flex;margin-bottom:10px}
.as-row.user{justify-content:flex-end}
.as-bub{max-width:85%;padding:10px 13px;font-size:13.5px;line-height:1.55;
  white-space:pre-wrap;animation:as-bub .2s ease both}
@keyframes as-bub{from{opacity:0;transform:translateY(4px)}}
.as-bub.user{background:#0B0B14;color:#fff;border-radius:14px 14px 3px 14px}
.as-bub.assistant{background:#fff;border:1px solid #E6E6EE;
  border-radius:14px 14px 14px 3px}
.as-dots{display:flex;gap:4px;align-items:center;padding:13px 15px}
.as-dots i{width:5px;height:5px;border-radius:50%;background:#9C9CB0;
  animation:as-blink 1.2s infinite}
.as-dots i:nth-child(2){animation-delay:.15s}
.as-dots i:nth-child(3){animation-delay:.3s}
@keyframes as-blink{0%,80%,100%{opacity:.25}40%{opacity:1}}
.as-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.as-chips button{background:#fff;border:1px solid;border-radius:999px;
  padding:7px 13px;font-size:12px;cursor:pointer;font-family:inherit}
.as-empty{color:#56566A;font-size:13px;line-height:1.6;padding:8px 2px}

.as-in{display:flex;gap:8px;padding:11px;border-top:1px solid #E6E6EE;
  background:#fff;flex:none}
.as-in input{flex:1;min-width:0;border:1px solid #E6E6EE;border-radius:10px;
  padding:10px 13px;font-size:14px;font-family:inherit;background:#FFFFFF;color:#0B0B14}
.as-in input:focus{outline:2px solid #0B0B14;outline-offset:-1px;border-color:transparent}
.as-in button{color:#fff;border:0;border-radius:10px;width:42px;flex:none;
  font-size:17px;cursor:pointer;font-family:inherit}
.as-in button:disabled{opacity:.35;cursor:default}

@media(prefers-reduced-motion:reduce){
  .as-panel,.as-bub,.as-dots i,.as-pulse{animation:none}
  .as-open:hover{transform:none}
}
`;
