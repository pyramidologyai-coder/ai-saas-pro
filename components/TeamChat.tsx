"use client";

/**
 * The team chat: the business's people and its AI employees in one group.
 *
 * Shown in two places, the dashboard and /staff/<slug>, so it takes its font
 * from the page around it and brings only neutral colours of its own.
 *
 * "Who should answer" sits above the box rather than behind an @ that somebody
 * has to know about. Writing @Kai works as well. "People only" is a real
 * choice: colleagues must be able to talk without an agent joining in.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AgentFace } from "@/components/AgentFace";
import { tradeFor, type Look } from "@/lib/looks";

type Agent = { slug: string; name: string; department: string | null; sector_id: string };
type Person = { name: string; role: string; you: boolean };
type Msg = { id: string; kind: string; name: string; body: string; at: string;
             agent: string | null; mine: boolean; state?: "sending" | "failed" };
type Room = { ok: boolean; reason?: string; business?: string;
              me?: { name: string; role: string; can_write: boolean };
              agents?: Agent[]; people?: Person[]; messages?: Msg[] };

const NOBODY = "", ALL = "*";

const WHY: Record<string, string> = {
  too_many: "That is a lot of messages at once. Wait a minute, then try again.",
  too_long: "That message is too long. Split it in two.",
  not_allowed: "Your role can read this chat but not write in it.",
  unauthorised: "You have been signed out. Sign in again.",
};

/** randomUUID exists only on https and localhost; the id only has to be unique. */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const h = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * How many team messages this person has not read, for the mark beside "Team
 * chat". Nothing is sent to them when somebody writes, so the page has to say
 * it. `open` is whether the chat itself is showing: nothing is unread then.
 */
export function useTeamUnread(slug: string, open: boolean, as?: "staff", signedIn = true): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (open || !signedIn) return;
    let live = true;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/team-chat?slug=${encodeURIComponent(slug)}&unread=1${as ? `&as=${as}` : ""}`);
        const j = await r.json();
        if (live && j?.ok) setN(Number(j.unread) || 0);
      } catch { /* the last number stays until the next time */ }
    };
    void ask();
    const t = window.setInterval(ask, 30_000);
    // Back from another app: on a phone that is when somebody looks.
    document.addEventListener("visibilitychange", ask);
    return () => { live = false; window.clearInterval(t); document.removeEventListener("visibilitychange", ask); };
  }, [slug, open, as, signedIn]);
  return n;
}

export function TeamChat({ slug, color, as, looks, startWith }: {
  slug: string; color: string; as?: "staff";
  looks?: Record<string, Look>; startWith?: string | null;
}) {
  const [room, setRoom] = useState<Room | null>(null);
  // What this browser has sent and the server has not yet returned.
  const [mine, setMine] = useState<Msg[]>([]);
  const [to, setTo] = useState<string | null>(startWith ?? null);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState(0);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const readUpTo = useRef("");

  // Tells the server how far this person has read. Only from the end of the
  // conversation: somebody looking at older messages has not seen the new ones.
  const markRead = useCallback(async (id: string | undefined) => {
    if (!id || id === readUpTo.current || !atEnd.current || document.visibilityState !== "visible") return;
    const before = readUpTo.current;
    readUpTo.current = id;
    try {
      const r = await fetch("/api/team-chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, read: id, as }),
      });
      if (!r.ok) readUpTo.current = before;
    } catch { readUpTo.current = before; }   // the next poll tries again
  }, [slug, as]);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/team-chat?slug=${encodeURIComponent(slug)}${as ? `&as=${as}` : ""}`);
      const j: Room = await r.json();
      if (j.ok) {
        setRoom(j);
        const have = new Set((j.messages ?? []).map(m => m.id));
        setMine(list => list.some(m => have.has(m.id)) ? list.filter(m => !have.has(m.id)) : list);
        void markRead(j.messages?.at(-1)?.id);
      } else setRoom(cur => (j.reason === "unauthorised" || !cur?.ok ? j : cur));
    } catch { setRoom(cur => cur ?? { ok: false, reason: "unavailable" }); }
  }, [slug, as, markRead]);

  // Polled: there is no realtime channel yet. Faster while an agent is
  // answering, because replies are saved one by one and should appear that way.
  useEffect(() => {
    load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, asking ? 1500 : 5000);
    return () => window.clearInterval(t);
  }, [load, asking]);

  const agents = room?.agents ?? [];
  const people = room?.people ?? [];
  // Until somebody chooses: with colleagues in the room, talk to them; alone
  // with the agents, talk to the first one, or the first message gets silence.
  const others = people.filter(p => !p.you).length;
  const target = to !== null && (to === NOBODY || to === ALL || agents.some(a => a.slug === to))
    ? to : others ? NOBODY : agents[0]?.slug ?? NOBODY;

  const messages = [...(room?.messages ?? []), ...mine];
  const count = messages.length;
  useEffect(() => {
    // Follow the conversation only for somebody already at the end of it.
    if (atEnd.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [count, asking]);

  async function post(m: Msg, answer: string) {
    const asked = answer === ALL ? agents.map(a => a.slug) : answer ? [answer] : [];
    setNote("");
    setAsking(n => n + 1);
    try {
      const r = await fetch("/api/team-chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, id: m.id, body: m.body, to: asked, as }),
      });
      const j = await r.json();
      if (!j.ok) {
        setMine(l => l.map(x => x.id === m.id ? { ...x, state: "failed" } : x));
        setNote(WHY[j.reason] ?? "Not sent. Try again.");
      } else if (j.resting) {
        setNote("The AI employees have answered a lot this hour and are resting. Your message is saved.");
      } else if (j.failed?.length) {
        setNote(`${j.failed.join(" and ")} could not answer just now. Your message is saved; ask again in a moment.`);
      }
      await load();
    } catch {
      setMine(l => l.map(x => x.id === m.id ? { ...x, state: "failed" } : x));
      setNote("Not sent. Check your connection.");
    } finally { setAsking(n => n - 1); }
  }

  function send() {
    const body = draft.trim();
    if (!body) return;
    const m: Msg = { id: newId(), kind: "person", name: room?.me?.name ?? "You", body,
                     at: new Date().toISOString(), agent: null, mine: true, state: "sending" };
    atEnd.current = true;
    setMine(l => [...l, m]);
    setDraft("");
    void post(m, target);
  }

  if (!room) return <div className="tc"><p className="tc-quiet">Opening the team chat…</p><Styles /></div>;
  if (!room.ok) {
    return (
      <div className="tc"><p className="tc-quiet">
        {WHY[room.reason ?? ""] ?? "The team chat did not load."}{" "}
        <button type="button" className="tc-text" onClick={load}>Try again</button>
      </p><Styles /></div>
    );
  }

  const can = room.me?.can_write;
  const who = target === ALL ? "all your AI" : agents.find(a => a.slug === target)?.name;
  const staffLink = `/staff/${slug}`;

  return (
    <div className="tc" style={{ "--tc": color } as React.CSSProperties}>
      <div className="tc-members" aria-label="In this group">
        {agents.map(a => (
          <span key={a.slug} className="tc-member">
            <AgentFace look={looks?.[a.slug]} name={a.name} color={color} size={28} radius={9} trade={tradeFor(a.sector_id)} />
            <span><b>{a.name}</b><i>AI · {a.department ?? a.sector_id}</i></span>
          </span>
        ))}
        {people.map((p, i) => (
          <span key={`${p.name}-${i}`} className="tc-member">
            <span className="tc-ini">{p.name.charAt(0).toUpperCase()}</span>
            <span><b>{p.name}{p.you ? " (you)" : ""}</b><i>{p.role}</i></span>
          </span>
        ))}
      </div>

      {!as && (
        <div className="tc-invite">
          <span>
            {people.length === 0
              ? "No employees here yet. Add them on the Team page, then send them this link. They sign in with their own code."
              : "Your employees join from this link, with their own code."}
          </span>
          <button type="button" className="tc-text" onClick={async () => {
            try {
              await navigator.clipboard.writeText(window.location.origin + staffLink);
              setCopied(true); setTimeout(() => setCopied(false), 1600);
            } catch { window.open(staffLink, "_blank", "noreferrer"); }
          }}>{copied ? "Copied" : "Copy staff link"}</button>
        </div>
      )}

      <div className="tc-log" ref={log} role="log" aria-label="Team chat"
           onScroll={e => {
             const el = e.currentTarget;
             atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
           }}>
        {count === 0 && (
          <div className="tc-empty">
            <b>Your whole team, in one place.</b>
            <p>Write to your colleagues, or choose an AI employee below and ask. They can ask each other too.</p>
          </div>
        )}
        {messages.map(m => {
          const a = m.agent ? agents.find(x => x.slug === m.agent) : null;
          return (
            <div key={m.id} className={`tc-row ${m.mine ? "mine" : ""}`}>
              {!m.mine && (m.kind === "agent"
                ? <AgentFace look={a ? looks?.[a.slug] : null} name={m.name} color={color} size={32} radius={10}
                             trade={tradeFor(a?.sector_id)} />
                : <span className="tc-ini big">{m.name.charAt(0).toUpperCase()}</span>)}
              <div className="tc-said">
                <div className="tc-by">
                  {m.mine ? "You" : m.name}{m.kind === "agent" ? " · AI" : ""} · {clock(m.at)}
                  {m.state === "sending" ? " · sending" : ""}
                </div>
                <div className="tc-bub" dir="auto">{m.body}</div>
                {m.state === "failed" && (
                  <button type="button" className="tc-text" onClick={() => {
                    setMine(l => l.map(x => x.id === m.id ? { ...x, state: "sending" } : x));
                    void post(m, target);
                  }}>Not sent. Try again</button>
                )}
              </div>
            </div>
          );
        })}
        {asking > 0 && <div className="tc-wait" role="status"><i /><i /><i /></div>}
      </div>

      {note && <p className="tc-note" role="status">{note}</p>}

      {can ? (
        <div className="tc-foot">
          <div className="tc-to" role="group" aria-label="Who should answer?">
            <button type="button" aria-pressed={target === NOBODY} onClick={() => setTo(NOBODY)}>People only</button>
            <span>or ask</span>
            {agents.map(a => (
              <button key={a.slug} type="button" aria-pressed={target === a.slug} onClick={() => setTo(a.slug)}>{a.name}</button>
            ))}
            {agents.length > 1 && (
              <button type="button" aria-pressed={target === ALL} onClick={() => setTo(ALL)}>All AI</button>
            )}
          </div>
          <div className="tc-compose">
            <textarea value={draft} rows={1} maxLength={2000} dir="auto"
              aria-label="Message the team"
              placeholder={who ? `Ask ${who}` : "Message people"}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              }} />
            <button type="button" onClick={send} disabled={!draft.trim()}>Send</button>
          </div>
        </div>
      ) : <p className="tc-note">{WHY.not_allowed}</p>}
      <Styles />
    </div>
  );
}

function clock(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

function Styles() { return <style dangerouslySetInnerHTML={{ __html: CSS }} />; }

const CSS = `
/* contain: the two rows that scroll sideways must not widen the page around
   them. In the dashboard's grid they pushed Send off a phone's screen. */
.tc{--tc:#0B0B0B;contain:inline-size;display:flex;flex-direction:column;min-width:0;height:clamp(420px,calc(100dvh - 230px),760px);
  background:#fff;border:1px solid #E8E8E8;border-radius:20px;overflow:hidden;color:#0B0B0B;font-size:16px;font-family:inherit}
.tc *{box-sizing:border-box}
.tc button,.tc textarea{font-family:inherit}
.tc-quiet{margin:auto;padding:40px 20px;text-align:center;color:#575757}
.tc-text{background:none;border:0;padding:8px 0;font-size:14.5px;font-weight:600;color:var(--tc);cursor:pointer;
  text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.tc-members{display:flex;gap:18px;padding:12px 16px;border-bottom:1px solid #EFEFEF;overflow-x:auto;flex:none;scrollbar-width:none}
.tc-members::-webkit-scrollbar,.tc-to::-webkit-scrollbar{display:none}
.tc-member{display:flex;align-items:center;gap:8px;flex:none}
.tc-member b,.tc-member i{display:block;font-style:normal;white-space:nowrap;line-height:1.25}
.tc-member b{font-size:14.5px;font-weight:600}
.tc-member i{font-size:12.5px;color:#676767}
.tc-ini{display:grid;place-items:center;width:28px;height:28px;border-radius:9px;background:#EDEDED;font-size:14px;font-weight:600;flex:none}
.tc-ini.big{width:32px;height:32px;border-radius:10px}
.tc-invite{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:6px 16px;background:#F7F7F7;
  font-size:14px;line-height:1.4;color:#575757;flex:none}
.tc-log{flex:1;min-height:0;overflow-y:auto;padding:16px;overscroll-behavior:contain}
.tc-empty{max-width:380px;margin:8vh auto 0;text-align:center;color:#575757;line-height:1.5}
.tc-empty b{color:#0B0B0B;font-size:19px;font-weight:600}
.tc-empty p{margin:6px 0 0}
.tc-row{display:flex;gap:9px;margin-bottom:14px;align-items:flex-start;max-width:min(88%,620px)}
.tc-row.mine{margin-inline-start:auto;justify-content:flex-end}
.tc-said{min-width:0}
.tc-row.mine .tc-said{display:flex;flex-direction:column;align-items:flex-end}
.tc-by{font-size:12.5px;color:#676767;margin-bottom:3px}
.tc-bub{padding:10px 14px;border-radius:18px;border-start-start-radius:6px;background:#F2F2F2;line-height:1.45;
  white-space:pre-wrap;overflow-wrap:anywhere}
.tc-row.mine .tc-bub{background:#0B0B0B;color:#fff;border-radius:18px;border-end-end-radius:6px}
.tc-wait{display:flex;gap:5px;padding:4px 0 8px 42px}
.tc-wait i{width:7px;height:7px;border-radius:50%;background:#8A8A8A;animation:tcBlink 1.2s infinite}
.tc-wait i:nth-child(2){animation-delay:.15s}.tc-wait i:nth-child(3){animation-delay:.3s}
@keyframes tcBlink{0%,80%,100%{opacity:.25}40%{opacity:1}}
.tc-note{margin:0;padding:10px 16px;font-size:14.5px;line-height:1.4;color:#8A2A1E;background:#FDF1EF;flex:none}
.tc-foot{border-top:1px solid #EFEFEF;flex:none;padding-bottom:env(safe-area-inset-bottom)}
.tc-to{display:flex;align-items:center;gap:6px;padding:10px 14px 0;overflow-x:auto;scrollbar-width:none}
.tc-to span{font-size:14px;color:#676767;flex:none}
.tc-to button{flex:none;height:38px;padding:0 14px;border-radius:99px;border:1px solid #DEDEDE;background:#fff;color:#0B0B0B;
  font-size:14.5px;font-weight:550;cursor:pointer}
.tc-to button[aria-pressed=true]{background:#0B0B0B;border-color:#0B0B0B;color:#fff}
.tc-compose{display:flex;gap:8px;align-items:flex-end;padding:10px 14px 14px}
.tc-compose textarea{flex:1;min-width:0;max-height:140px;resize:none;border:1px solid #DADADA;border-radius:16px;
  padding:12px 14px;font-size:16px;line-height:1.35;background:#fff;color:#0B0B0B;field-sizing:content;min-height:48px}
.tc-compose button{flex:none;height:48px;padding:0 20px;border:0;border-radius:99px;background:#0B0B0B;color:#fff;
  font-size:15.5px;font-weight:600;cursor:pointer}
.tc-compose button:disabled{opacity:.35;cursor:default}
.tc button:focus-visible,.tc textarea:focus-visible{outline:2px solid #0B0B0B;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.tc-wait i{animation:none}}
`;
