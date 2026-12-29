"use client";

/**
 * The inbox: every customer conversation, and a box to answer one in person.
 *
 * Until this page a person could read what the agent said but not take part.
 * When the agent promised that "a colleague will follow up", the follow-up had
 * nowhere to happen. Here the owner (or a manager or staff member; a viewer
 * reads only) writes the answer and it reaches the customer on the channel
 * they came in on: their page picks it up within 15 seconds, and Telegram and
 * WhatsApp are sent through the business's own connection.
 *
 * A reply holds the conversation for 30 minutes from the last one: the agent
 * saves what the customer says and stays quiet, so the customer is not
 * answered by two voices. "Hand back" ends the hold at once. The hold is timed
 * rather than a switch because a closed tab would otherwise leave the
 * customer talking to nobody (db/0064_owner_reply.sql).
 *
 * Read on a phone between customers, like the Chats page: on a narrow screen
 * the list and the conversation take turns rather than sharing the width.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { AlertsSwitch } from "@/components/AlertsSwitch";

type Row = {
  id: string; customer: string; phone: string | null; channel: string; status: string;
  agent: string | null; last_message: string | null; last_sender: string | null;
  at: string; waiting: boolean; held: boolean; open_escalations: number;
};
type Inbox = { ok: boolean; reason?: string; role?: string | null; conversations?: Row[] };
type Thread = {
  ok: boolean; customer?: string; channel?: string; held?: boolean; human_until?: string | null;
  agent?: string | null;
  messages?: { id: string; sender_type: string; body: string; at: string }[];
};
type Business = { name: string; color: string; agent: string };
type Filter = "all" | "needs";

const CHANNEL: Record<string, string> = { webchat: "Web", telegram: "Telegram", whatsapp: "WhatsApp" };

export default function InboxPage({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [biz, setBiz] = useState<Business | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  // An alert links here with ?c=<conversation>, so tapping it opens the
  // conversation it was about rather than the list.
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c && /^[0-9a-f-]{36}$/i.test(c)) setOpen(c);
  }, []);

  const loadList = useCallback(async () => {
    try {
      const j = await (await fetch(`/api/dashboard?inbox=1&slug=${encodeURIComponent(slug)}`)).json();
      if (j?.reason === "unauthorised") { window.location.href = `/login?next=/dashboard/${slug}/inbox`; return; }
      setInbox(j);
    } catch { setInbox({ ok: false, reason: "unavailable" }); }
  }, [slug]);

  const loadThread = useCallback(async (id: string) => {
    try {
      const j = await (await fetch(`/api/dashboard?thread=${id}`)).json();
      setThread(cur => (j?.ok ? j : cur ?? j));
    } catch { /* keep what is on screen; the next poll tries again */ }
  }, []);

  // The business's name and colour, once, from the same data the Chats page uses.
  useEffect(() => {
    fetch(`/api/dashboard?slug=${encodeURIComponent(slug)}`).then(r => r.json()).then(j => {
      if (j?.business) setBiz({ name: j.business.name, color: j.business.color, agent: j.business.agent });
    }).catch(() => {});
  }, [slug]);

  // New conversations and new messages appear without a reload. Polled rather
  // than pushed: there is no realtime channel to the dashboard yet, and 20
  // seconds is quick enough for a list read between customers.
  useEffect(() => {
    loadList();
    const t = window.setInterval(() => { if (document.visibilityState === "visible") loadList(); }, 20_000);
    return () => window.clearInterval(t);
  }, [loadList]);

  useEffect(() => {
    if (!open) return;
    setThread(null);
    loadThread(open);
    const t = window.setInterval(() => { if (document.visibilityState === "visible") loadThread(open); }, 8_000);
    return () => window.clearInterval(t);
  }, [open, loadThread]);

  const count = thread?.messages?.length ?? 0;
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [count, open]);

  // A tab left open at reception shows the count without being looked at.
  useEffect(() => {
    const n = (inbox?.conversations ?? []).filter(r => r.open_escalations > 0 || r.waiting).length;
    const name = biz?.name ?? slug;
    document.title = n ? `(${n}) Inbox · ${name}` : `Inbox · ${name}`;
  }, [inbox, biz, slug]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [toast]);

  async function send() {
    const body = draft.trim();
    if (!open || !body || sending) return;
    setSending(true);
    try {
      const r = await (await fetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, action: "owner_reply", id: open, body }),
      })).json();
      if (!r?.ok) {
        setToast({ text: `Not sent: ${String(r?.reason ?? "unknown").replace(/_/g, " ")}.`, bad: true });
        return;
      }
      setDraft("");
      setToast(deliveryNote(r.delivery, thread?.agent ?? biz?.agent ?? "The agent"));
      await Promise.all([loadThread(open), loadList()]);
    } catch {
      setToast({ text: "Not sent. Check your connection; your words are still in the box.", bad: true });
    } finally { setSending(false); }
  }

  async function handBack() {
    if (!open) return;
    try {
      const r = await (await fetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, action: "hand_back", id: open }),
      })).json();
      if (r?.ok) {
        setToast({ text: `${r.agent ?? "The agent"} answers again from the customer's next message.` });
        await Promise.all([loadThread(open), loadList()]);
      } else setToast({ text: `Not handed back: ${String(r?.reason ?? "unknown").replace(/_/g, " ")}.`, bad: true });
    } catch { setToast({ text: "Not handed back. Try again.", bad: true }); }
  }

  const C = brandVars(biz?.color || "#0B0B0B")["--ct"];
  if (!inbox) return <Shell><Dots /></Shell>;
  if (!inbox.ok) {
    return <Shell><div style={S.quiet}>The inbox did not load ({String(inbox.reason ?? "unknown").replace(/_/g, " ")}). Refresh to try again.</div></Shell>;
  }

  const rows = inbox.conversations ?? [];
  const needs = (r: Row) => r.open_escalations > 0 || r.waiting;
  const shown = filter === "needs" ? rows.filter(needs) : rows;
  const canReply = inbox.role !== "viewer" && inbox.role != null;
  const current = rows.find(r => r.id === open);
  const agentName = thread?.agent ?? current?.agent ?? biz?.agent ?? "The agent";

  return (
    <Shell>
      <header style={S.head}>
        <div>
          <h1 style={S.h1}>Inbox</h1>
          <p style={S.sub}>{biz?.name ?? slug} · answer a customer yourself</p>
          <div style={{ marginTop: 12 }}><AlertsSwitch slug={slug} color={C} /></div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a href={`/dashboard/${slug}`} style={S.linkQuiet}>← Dashboard</a>
          <a href={`/dashboard/${slug}/chats`} style={S.linkQuiet}>Chats &amp; bookings</a>
        </div>
      </header>

      <div className="ib-grid" data-open={open ? "" : undefined}>
        <section className="ib-list" aria-label="Conversations">
          <nav style={S.filters}>
            {(["all", "needs"] as Filter[]).map(f => (
              <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
                      style={{ ...S.filter, color: filter === f ? "#0B0B0B" : "#767676",
                               borderBottomColor: filter === f ? C : "transparent" }}>
                {f === "all" ? "All" : "Needs you"}
                <span style={S.count}>{f === "all" ? rows.length : rows.filter(needs).length}</span>
              </button>
            ))}
          </nav>
          {shown.length === 0 && (
            <div style={S.empty}>
              {filter === "needs" ? "Nobody is waiting for you. The agent has answered everyone." : "No conversations yet. They appear here as customers write."}
            </div>
          )}
          {shown.map(r => (
            <button key={r.id} onClick={() => setOpen(r.id)} style={{
              ...S.row, background: r.id === open ? "#F5F5F5" : "transparent" }}>
              <span style={S.rowTop}>
                <b style={S.who}>{r.phone ? `${r.customer} · ${r.phone}` : r.customer}</b>
                <span style={S.at}>{r.at}</span>
              </span>
              <span style={S.preview}>
                {r.last_sender === "human" ? "You: " : r.last_sender === "ai" ? `${r.agent ?? "Agent"}: ` : ""}
                {r.last_message ?? "No messages"}
              </span>
              <span style={S.tags}>
                <span style={S.tag}>{CHANNEL[r.channel] ?? r.channel}</span>
                {r.open_escalations > 0 && <span style={{ ...S.tag, ...S.alert }}>Asked for a person</span>}
                {r.waiting && <span style={{ ...S.tag, ...S.alert }}>Waiting for a reply</span>}
                {r.held && <span style={{ ...S.tag, color: C, borderColor: C }}>You have it</span>}
              </span>
            </button>
          ))}
        </section>

        <section className="ib-thread" aria-label="Conversation">
          {!open && <div style={S.empty}>Choose a conversation to read it and reply.</div>}
          {open && (
            <>
              <div style={S.threadHead}>
                <button className="ib-back" onClick={() => setOpen(null)} style={S.back} aria-label="Back to the list">←</button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={S.who}>{thread?.customer ?? current?.customer ?? "…"}</b>
                  <div style={S.at}>{CHANNEL[thread?.channel ?? current?.channel ?? ""] ?? thread?.channel ?? ""}
                    {current?.phone ? ` · ${current.phone}` : ""}</div>
                </div>
              </div>

              {thread?.held && (
                <div style={{ ...S.hold, borderColor: C }}>
                  <span>You have this conversation. {agentName} stays quiet{thread.human_until ? ` until ${thread.human_until}` : ""}, or until you hand it back.</span>
                  {canReply && <button onClick={handBack} style={{ ...S.act, color: C, borderColor: C }}>Hand back to {agentName}</button>}
                </div>
              )}

              <div ref={logRef} style={S.log}>
                {!thread && <Dots />}
                {thread?.messages?.map(m => (
                  <div key={m.id} style={m.sender_type === "customer" ? S.msgIn : {
                    ...S.msgOut, background: m.sender_type === "human" ? C : "#0B0B0B" }}>
                    <div style={S.msgWho}>
                      {m.sender_type === "customer" ? (thread.customer ?? "Customer")
                        : m.sender_type === "human" ? "You (team)" : agentName} · {m.at}
                    </div>
                    <div style={S.msgBody}>{m.body}</div>
                  </div>
                ))}
              </div>

              {canReply ? (
                <div style={S.compose}>
                  <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2} maxLength={2000}
                    placeholder={`Write to ${thread?.customer ?? "the customer"}…`} style={S.box}
                    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
                  <button onClick={send} disabled={sending || !draft.trim()}
                    style={{ ...S.send, background: C, opacity: sending || !draft.trim() ? 0.5 : 1 }}>
                    {sending ? "Sending…" : "Send"}
                  </button>
                </div>
              ) : (
                <div style={S.readOnly}>Your role can read conversations but not reply. An owner, manager or staff member can.</div>
              )}
            </>
          )}
        </section>
      </div>

      {toast && <div role="status" style={{ ...S.toast, borderLeftColor: toast.bad ? "#D93A2B" : C }}>{toast.text}</div>}
    </Shell>
  );
}

/** Says where the reply went, so nobody assumes a customer read it when they did not. */
function deliveryNote(d: { ok: boolean; via: string; error?: string } | undefined, agent: string) {
  const quiet = `${agent} stays quiet for 30 minutes from your last reply.`;
  if (!d) return { text: `Saved. ${quiet}` };
  if (!d.ok) {
    const where = CHANNEL[d.via] ?? d.via;
    const why = d.error === "not_connected" ? `${where} is not connected for this business`
      : d.error === "unknown_session" ? "the conversation has no address to send to" : d.error ?? "unknown";
    return { text: `Saved here, but not delivered on ${where}: ${why}. Contact the customer another way.`, bad: true };
  }
  if (d.via === "web") return { text: `Sent. Their chat page shows it within 15 seconds if it is open, or when they next open it. ${quiet}` };
  return { text: `Sent on ${CHANNEL[d.via] ?? d.via}. ${quiet}` };
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div style={S.page}>
      <div style={S.sheet}>{children}</div>
      <style>{`
        .ib-grid { display: grid; grid-template-columns: minmax(280px, 380px) 1fr; border-top: 1px solid #E8E8E8; height: calc(100vh - 150px); min-height: 480px; }
        .ib-list { border-right: 1px solid #E8E8E8; overflow-y: auto; }
        .ib-thread { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
        .ib-back { display: none; }
        @media (max-width: 760px) {
          .ib-grid { grid-template-columns: 1fr; height: auto; }
          .ib-grid[data-open] .ib-list { display: none; }
          .ib-grid:not([data-open]) .ib-thread { display: none; }
          .ib-thread { height: calc(100vh - 150px); }
          .ib-back { display: inline-block; }
        }
        textarea:focus-visible, button:focus-visible, a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      `}</style>
    </div>
  );
}

const SANS = "\"Outfit\", \"Alexandria\", system-ui, -apple-system, 'Segoe UI', sans-serif";

const S: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "#F5F5F5", fontFamily: SANS, color: "#0B0B0B" },
  sheet: { maxWidth: 1180, margin: "0 auto", background: "#FFFFFF", minHeight: "100vh", boxShadow: "0 0 0 1px #E8E8E8" },
  quiet: { padding: "80px 28px", textAlign: "center", color: "#767676", fontSize: 17 },
  head: { padding: "26px clamp(16px, 3vw, 28px) 20px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap" },
  h1: { fontSize: "clamp(36px, 5vw, 52px)", fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1, margin: 0 },
  sub: { fontSize: 16, color: "#575757", marginTop: 8 },
  linkQuiet: { fontSize: 15, textDecoration: "none", border: "1px solid #E8E8E8", color: "#575757", borderRadius: 99, padding: "10px 16px" },
  filters: { display: "flex", gap: 4, padding: "0 12px", borderBottom: "1px solid #EFEFEF", position: "sticky", top: 0, background: "#FFFFFF", zIndex: 1 },
  filter: { background: "none", border: 0, borderBottom: "2px solid transparent", padding: "13px 6px", margin: "0 4px", fontSize: 15.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" },
  count: { marginLeft: 6, color: "#767676", fontWeight: 500 },
  row: { display: "block", width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #EFEFEF", padding: "13px 16px", cursor: "pointer", font: "inherit", color: "inherit" },
  rowTop: { display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" },
  who: { fontSize: 16.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  at: { fontSize: 13.5, color: "#767676", whiteSpace: "nowrap" },
  preview: { display: "block", fontSize: 14.5, color: "#575757", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  tags: { display: "flex", flexWrap: "wrap", gap: 5, marginTop: 7 },
  tag: { fontSize: 12.5, fontWeight: 550, border: "1px solid #E0E0E0", color: "#575757", borderRadius: 99, padding: "2px 8px" },
  alert: { color: "#C2301F", borderColor: "#F3C4BE", background: "#FDECEA" },
  empty: { padding: "64px 22px", textAlign: "center", color: "#767676", fontSize: 16 },
  threadHead: { display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid #EFEFEF" },
  back: { background: "#F5F5F5", border: 0, borderRadius: "50%", width: 40, height: 40, fontSize: 18, cursor: "pointer" },
  hold: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "12px 18px 0", padding: "10px 14px", border: "1px solid", borderRadius: 12, fontSize: 14.5, color: "#333" },
  act: { background: "none", border: "1px solid", borderRadius: 99, height: 38, padding: "0 14px", fontSize: 14.5, fontWeight: 550, cursor: "pointer", fontFamily: "inherit" },
  log: { flex: 1, overflowY: "auto", padding: "16px 18px" },
  msgIn: { marginBottom: 12, marginRight: "18%", padding: "9px 13px", borderRadius: "18px 18px 18px 6px", background: "#F2F2F2" },
  msgOut: { marginBottom: 12, marginLeft: "18%", padding: "9px 13px", borderRadius: "18px 18px 6px 18px", color: "#FFFFFF" },
  msgWho: { fontSize: 12, opacity: 0.7, marginBottom: 3 },
  msgBody: { fontSize: 15.5, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  compose: { display: "flex", gap: 8, alignItems: "flex-end", padding: "12px 18px 16px", borderTop: "1px solid #EFEFEF" },
  box: { flex: 1, resize: "none", border: "1px solid #DADADA", borderRadius: 14, padding: "10px 12px", fontSize: 16, fontFamily: "inherit", lineHeight: 1.45, minHeight: 46, maxHeight: 160 },
  send: { border: 0, color: "#FFFFFF", borderRadius: 99, height: 46, padding: "0 20px", fontSize: 15.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" },
  readOnly: { padding: "14px 18px", borderTop: "1px solid #EFEFEF", color: "#767676", fontSize: 14.5 },
  toast: { position: "fixed", left: "50%", bottom: 24, transform: "translateX(-50%)", background: "#0B0B0B", color: "#FFFFFF", borderLeft: "4px solid", borderRadius: 14, padding: "12px 16px", fontSize: 14.5, fontWeight: 550, boxShadow: "0 20px 40px -16px rgba(0,0,0,.6)", maxWidth: "min(92vw, 480px)", lineHeight: 1.5, zIndex: 50 },
};
