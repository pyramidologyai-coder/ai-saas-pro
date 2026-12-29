"use client";

/**
 * The staff member's own view: sign in with the access code the business gave
 * you, and talk to the HR agent as yourself. "Yourself" is the point — the
 * agent answers your own leave balance, files your requests and reads back your
 * payslip, because the session is bound to you (see /api/staff/login and the
 * gate in the chat route), not to the business as a whole.
 *
 * A manager signing in here gets the same agent, which additionally shows them
 * the team's requests and lets them approve one. Deliberately the same plain,
 * phone-first shell as the customer portal — staff use this from their phones.
 */

import { Dots } from "@/components/Dots";
import { useEffect, useRef, useState, useCallback } from "react";
import { TeamChat, useTeamUnread } from "@/components/TeamChat";

type Agent = { slug: string; name: string };
type Me = {
  ok: boolean;
  name?: string | null;
  role?: string | null;
  business?: string | null;
  agent?: Agent | null;
};
type Msg = { who: "you" | "agent"; text: string };

export default function Staff({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [me, setMe] = useState<Me | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  // Two rooms: the private one with HR, and the one everybody is in.
  const [view, setView] = useState<"hr" | "team">("hr");
  // Without an HR agent the team chat is the whole page, so it is always open.
  const unread = useTeamUnread(slug, view === "team" || !me?.agent, "staff", !!me?.ok);
  const session = useRef<string>("");
  const scroller = useRef<HTMLDivElement>(null);

  // A stable per-browser session, so the HR conversation continues across
  // reloads the way the website chat does.
  useEffect(() => {
    const key = `automology_staff_session_${slug}`;
    let s = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
    if (!s) {
      s = `staff-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      try { window.localStorage.setItem(key, s); } catch { /* private mode */ }
    }
    session.current = s;
  }, [slug]);

  const loadMe = useCallback(() => {
    fetch("/api/staff/login").then(r => r.json()).then(setMe).catch(() => setMe({ ok: false }));
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, sending]);

  if (!me) return <Shell><Dots /></Shell>;

  // ── signed out ─────────────────────────────────────────────────────────────
  if (!me.ok) {
    return (
      <Shell>
        <div className="po-card po-signin">
          <h1>Staff sign in</h1>
          <p className="po-lede">
            Enter the access code your workplace gave you. It&apos;s just for you —
            the assistant will see your own leave and payslips.
          </p>
          <input value={code} autoFocus
                 onChange={e => { setCode(e.target.value); setErr(""); }}
                 onKeyDown={e => { if (e.key === "Enter") signIn(); }}
                 placeholder="your access code" />
          <button className="po-btn" disabled={busy || code.trim().length < 3} onClick={signIn}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          {err && <p className="po-err">{err}</p>}
          <p className="po-foot">
            This is the staff entrance. If you&apos;re a customer looking for your
            appointments, use the link your clinic or salon gave you instead.
          </p>
        </div>
      </Shell>
    );
  }

  // ── signed in: chat with the HR agent ──────────────────────────────────────
  const agentName = me.agent?.name ?? "the team";
  const isManager = me.role === "owner" || me.role === "manager";

  return (
    <Shell>
      <header className="po-head">
        <div className="po-brand">
          <span className="po-mark st-mark">{(me.name ?? "?").charAt(0)}</span>
          <div>
            <div className="po-biz">{me.name ?? "You"}{isManager && <span className="st-role">{me.role}</span>}</div>
            <div className="po-hi">{me.business ?? "Your workplace"}</div>
          </div>
        </div>
        <button className="po-out" onClick={async () => {
          await fetch("/api/staff/login", { method: "DELETE" });
          setMsgs([]); loadMe();
        }}>Sign out</button>
      </header>

      {me.agent && (
        <div className="st-views" role="group" aria-label="Chats">
          <button aria-pressed={view === "hr"} onClick={() => setView("hr")}>{agentName}, in private</button>
          <button aria-pressed={view === "team"} onClick={() => setView("team")}>
            Team chat{unread > 0 && <em className="st-new" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</em>}
          </button>
        </div>
      )}

      {!me.agent || view === "team" ? (
        <TeamChat slug={slug} color="#0B0B0B" as="staff" />
      ) : (
        <div className="po-card st-chat">
          <div className="st-log" ref={scroller}>
            {msgs.length === 0 && (
              <div className="st-intro">
                <div className="st-hi">Hi, I&apos;m {agentName}.</div>
                <p>Ask me about your leave balance, book time off, or ask for a payslip.
                   {isManager && " You can also review the team's leave requests."}</p>
                <div className="st-chips">
                  <button onClick={() => quick("How many leave days do I have left?")}>My leave balance</button>
                  <button onClick={() => quick("Show me my latest payslip.")}>My payslip</button>
                  {isManager && <button onClick={() => quick("Show me the leave requests waiting for me.")}>Team requests</button>}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`st-row ${m.who}`}>
                <div className="st-bubble">{m.text}</div>
              </div>
            ))}
            {sending && <div className="st-row agent"><div className="st-bubble st-typing"><span/><span/><span/></div></div>}
          </div>
          <div className="st-compose">
            <input value={draft} placeholder={`Message ${agentName}…`}
                   onChange={e => setDraft(e.target.value)}
                   onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <button className="po-btn st-send" disabled={sending || !draft.trim()} onClick={() => send()}>
              Send
            </button>
          </div>
        </div>
      )}
    </Shell>
  );

  async function signIn() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/staff/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, code: code.trim() }),
      });
      const j = await r.json();
      setBusy(false);
      if (j?.ok) { setCode(""); setMe(j); }
      else if (j?.reason === "too_many") setErr("Too many tries. Wait 15 minutes, then try again.");
      else setErr("That code didn't match. Check it with your manager.");
    } catch {
      setBusy(false);
      setErr("Couldn't reach the server.");
    }
  }

  function quick(text: string) { void send(text); }

  async function send(preset?: string) {
    const text = (preset ?? draft).trim();
    if (!text || sending) return;
    setDraft("");
    setMsgs(m => [...m, { who: "you", text }]);
    setSending(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, session: session.current, agent: me?.agent?.slug, message: text }),
      });
      const j = await r.json();
      if (j?.error === "staff_only") { setMe({ ok: false }); return; }
      const reply = typeof j?.reply === "string" && j.reply ? j.reply : "Sorry — could you say that once more?";
      setMsgs(m => [...m, { who: "agent", text: reply }]);
    } catch {
      setMsgs(m => [...m, { who: "agent", text: "I couldn't reach the server — try again in a moment." }]);
    } finally {
      setSending(false);
    }
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="po">
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.po{--ink:#0B0B0B;--mut:#575757;--fade:#767676;--line:#E8E8E8;--wash:#F5F5F5;
  --spring:cubic-bezier(.34,1.35,.64,1);--ease:cubic-bezier(.22,1,.36,1);
  min-height:100vh;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;
  background:var(--wash);
  display:flex;justify-content:center;padding:clamp(20px,5vw,56px) 16px 32px}
.po main{width:100%;max-width:480px;animation:poIn .6s var(--ease) both}
.po-quiet{text-align:center;color:var(--fade);padding:80px 0}
.po-card{background:#fff;border-radius:22px;padding:clamp(20px,5vw,28px);margin-bottom:12px;
  box-shadow:0 0 0 1px rgba(0,0,0,.07),0 24px 50px -30px rgba(0,0,0,.3)}
.po-signin{margin-top:6vh;padding:clamp(24px,6vw,36px)}
.po h1{font-weight:650;font-size:clamp(46px,12vw,60px);letter-spacing:-.04em;line-height:.95;margin:0 0 12px}
.po-lede{font-size:16px;color:var(--mut);line-height:1.5;margin:0 0 22px}
.po input{width:100%;height:50px;border:1px solid var(--line);border-radius:12px;padding:0 15px;font-size:16px;font-family:inherit;
  background:#fff;color:var(--ink);transition:border-color .2s,box-shadow .2s}
.po input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 4px var(--wash)}
.po-signin input{margin-bottom:12px}
.po-btn{display:flex;align-items:center;justify-content:center;width:100%;height:50px;background:var(--ink);color:#fff;border:0;
  border-radius:99px;font-size:15.5px;font-weight:650;cursor:pointer;font-family:inherit;text-decoration:none;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 10px 24px -12px rgba(0,0,0,.6);transition:transform .45s var(--spring),filter .2s,opacity .2s}
.po-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.1)}
.po-btn:active:not(:disabled){transform:scale(.97);transition-duration:.1s}
.po-btn:disabled{opacity:.3;cursor:default;box-shadow:none}
.po-err{font-size:14px;color:#D93A2B;background:#FDECEA;padding:10px 14px;border-radius:12px;margin:12px 0 0}
.po-foot{font-size:13px;color:var(--fade);margin:22px 0 0;line-height:1.5;padding-top:18px;border-top:1px solid var(--line)}
.po-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px;flex-wrap:wrap}
.po-brand{display:flex;align-items:center;gap:12px}
.po-mark{width:44px;height:44px;border-radius:12px;color:#fff;display:grid;place-items:center;font-size:19px;font-weight:650}
.st-mark{background:#0B0B0B}
.po-biz{font-weight:650;font-size:17px;letter-spacing:-.02em;display:flex;align-items:center;gap:8px}
.st-role{font-size:13.5px;font-weight:550;color:var(--mut);
  background:var(--wash);padding:3px 7px;border-radius:99px}
.po-hi{font-size:13.5px;color:var(--mut);margin-top:2px}
.po-out{height:38px;background:#fff;border:1px solid var(--line);border-radius:99px;padding:0 14px;font-size:13.5px;font-weight:600;
  color:var(--ink);cursor:pointer;font-family:inherit;transition:border-color .2s}
.po-out:hover{border-color:var(--ink)}
.po-empty{background:#fff;border-radius:22px;padding:36px 24px;text-align:center;color:var(--mut);font-size:15px;
  box-shadow:0 0 0 1px rgba(0,0,0,.07)}

.st-views{display:flex;gap:6px;margin-bottom:12px}
.st-views button{flex:1;height:44px;border-radius:99px;border:1px solid var(--line);background:#fff;color:var(--ink);
  font-size:15px;font-weight:600;font-family:inherit;cursor:pointer}
.st-views button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:#fff}
.st-new{display:inline-block;min-width:22px;margin-inline-start:8px;padding:0 7px;border-radius:99px;background:#D93A2B;color:#fff;
  font-size:13.5px;font-weight:600;font-style:normal;line-height:22px;text-align:center}
.st-chat{padding:0;overflow:hidden;display:flex;flex-direction:column;height:min(70vh,620px)}
.st-log{flex:1;overflow-y:auto;padding:clamp(16px,4vw,22px);display:flex;flex-direction:column;gap:10px}
.st-intro{color:var(--mut);font-size:15px;line-height:1.55}
.st-hi{font-weight:650;font-size:22px;letter-spacing:-.03em;color:var(--ink);margin-bottom:6px}
.st-intro p{margin:0 0 16px}
.st-chips{display:flex;flex-wrap:wrap;gap:8px}
.st-chips button{background:var(--wash);border:1px solid var(--line);border-radius:99px;padding:9px 14px;font-size:13.5px;
  font-weight:600;color:var(--ink);cursor:pointer;font-family:inherit;transition:border-color .2s,transform .3s var(--spring)}
.st-chips button:hover{border-color:var(--ink)}
.st-chips button:active{transform:scale(.96)}
.st-row{display:flex}
.st-row.you{justify-content:flex-end}
.st-bubble{max-width:82%;padding:11px 15px;border-radius:18px;font-size:15px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word}
.st-row.you .st-bubble{background:var(--ink);color:#fff;border-bottom-right-radius:6px}
.st-row.agent .st-bubble{background:var(--wash);color:var(--ink);border-bottom-left-radius:6px}
.st-typing{display:flex;gap:4px;align-items:center}
.st-typing span{width:7px;height:7px;border-radius:99px;background:var(--fade);animation:stB 1.2s infinite ease-in-out}
.st-typing span:nth-child(2){animation-delay:.2s}
.st-typing span:nth-child(3){animation-delay:.4s}
.st-compose{display:flex;gap:8px;padding:12px;border-top:1px solid var(--line);background:#fff}
.st-compose input{flex:1;height:46px}
.st-send{width:auto;padding:0 20px;height:46px;flex:0 0 auto}
@keyframes stB{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
.po button:focus-visible,.po a:focus-visible,.po input:focus-visible{outline:2px solid #0B0B0B;outline-offset:2px}
@keyframes poIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
`;
