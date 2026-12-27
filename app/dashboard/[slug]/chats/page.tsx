"use client";

/**
 * Chats and bookings: conversations, the diary, and whoever is waiting.
 *
 * Read on a phone between customers, so each row is one thing with its actions
 * beside it, and prices can be changed from here without opening the rest of
 * the dashboard. The business's colour marks what can be pressed; brandVars
 * swaps it for ink when they chose a pale one.
 */

import { useState, useEffect, useCallback } from "react";
import { Assistant } from "@/components/Assistant";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";

type Item = {
  id: string; name: string; description: string | null;
  price: number | null; currency: string;
  duration_minutes: number | null; is_bookable: boolean;
};
type Conversation = {
  id: string; customer: string; status: string;
  message_count: number; cost?: number; last_message: string | null;
};
type Booking = {
  id: string; status: string; local_time: string;
  service: string | null; price: number | null; currency: string | null; customer: string;
  phone?: string | null; reason?: string | null; first_visit?: boolean;
};
type Escalation = {
  id: string; reason: string; trigger_source: string;
  status: string; created_at: string; customer: string;
};
type Data = {
  ok: boolean;
  business?: { name: string; slug: string; wallet?: number; color: string; agent: string };
  stats?: { conversations: number; messages: number; bookings: number;
            open_escalations: number; total_cost?: number };
  conversations?: Conversation[]; bookings?: Booking[];
  escalations?: Escalation[]; items?: Item[];
};
type Tab = "services" | "conversations" | "bookings" | "escalations";
type Thread = {
  ok: boolean; customer?: string; status?: string; cost?: number;
  messages?: { sender_type: string; body: string; at: string }[];
};

export default function Dashboard({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("services");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [threadBusy, setThreadBusy] = useState(false);
  const [acting, setActing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/dashboard?slug=${encodeURIComponent(slug)}`);
      const j = await res.json();
      if (j?.reason === "unauthorised") { window.location.href = "/login"; return; }
      setData(j);
    } catch { setData({ ok: false }); }
  }, [slug]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  async function savePrice(item: Item) {
    const price = parseFloat(edits[item.id]);
    if (isNaN(price) || price < 0) {
      setToast({ text: "Enter a price of 0 or more.", bad: true });
      return;
    }
    setSaving(item.id);
    try {
      const res = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ itemId: item.id, price }),
      });
      const r = await res.json();
      if (r.ok) {
        setToast({ text: `Saved. ${data?.business?.agent ?? "Your assistant"} quotes ${item.currency} ${price.toFixed(2)} from the next message.` });
        setEdits(e => { const n = { ...e }; delete n[item.id]; return n; });
        load();
      } else {
        setToast({ text: `Not saved — ${String(r.reason ?? "unknown").replace(/_/g, " ")}.`, bad: true });
      }
    } catch {
      setToast({ text: "Not saved. Check your connection and try again.", bad: true });
    } finally { setSaving(null); }
  }

  async function openThread(id: string) {
    setThreadBusy(true);
    setThread({ ok: false });
    try {
      const res = await fetch(`/api/dashboard?thread=${id}`);
      setThread(await res.json());
    } catch {
      setThread({ ok: false });
    } finally { setThreadBusy(false); }
  }

  async function act(action: string, payload: Record<string, unknown>, done: string) {
    const key = String(payload.id);
    setActing(key);
    try {
      const endpoint = ["invoice", "invoice_status"].includes(action)
        ? "/api/platform" : "/api/dashboard";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(endpoint === "/api/platform"
          ? { slug, action, payload }
          : { action, ...payload }),
      });
      const r = await res.json();
      if (r.ok) { setToast({ text: done }); load(); }
      else setToast({ text: String(r.reason ?? "failed").replace(/_/g, " "), bad: true });
    } catch {
      setToast({ text: "Didn't save. Try again.", bad: true });
    } finally { setActing(null); }
  }

  if (!data) return <Shell><Dots /></Shell>;
  if (!data.ok || !data.business) {
    return <Shell><div style={S.quiet}>No business found for &ldquo;{slug}&rdquo;.</div></Shell>;
  }

  const V = brandVars(data.business.color);
  const C = V["--ct"];
  const st = data.stats!;
  const TABS: { id: Tab; label: string; n?: number }[] = [
    { id: "services", label: "Services & prices" },
    { id: "conversations", label: "Conversations", n: st.conversations },
    { id: "bookings", label: "Diary", n: st.bookings },
    { id: "escalations", label: "Needs you", n: st.open_escalations },
  ];

  return (
    <Shell>
      <header style={S.head}>
        <div>
          <h1 style={S.biz}>{data.business.name}</h1>
          <p style={S.sub}>
            <span style={S.live} />
            {data.business.agent} is answering
            {/* Money is only sent to owners and managers (lib/role-view.ts). */}
            {data.business.wallet != null && <> · credit{" "}
              <span style={S.mono}>${Number(data.business.wallet).toFixed(2)}</span></>}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <a href={`/dashboard/${slug}`} style={S.linkQuiet}>← Dashboard</a>
          <a href={`/demo/${slug}`} target="_blank" rel="noreferrer"
             style={{ ...S.link, color: C, borderColor: C }}>
            Open the chat
          </a>
        </div>
      </header>

      <section className="ch-figs" style={S.figures}>
        <Fig n={st.conversations} l="conversations" />
        <Fig n={st.messages} l="messages" />
        <Fig n={st.bookings} l="upcoming" />
        <Fig n={st.open_escalations} l="need you" alert={st.open_escalations > 0} />
        {st.total_cost != null &&
          <Fig n={`$${Number(st.total_cost).toFixed(3)}`} l="AI cost, all time" />}
      </section>

      <nav style={S.tabs} role="tablist">
        {TABS.map(t => {
          const on = tab === t.id;
          return (
            <button key={t.id} role="tab" aria-selected={on} onClick={() => setTab(t.id)}
              style={{ ...S.tab, color: on ? "#0B0B0B" : "#575757",
                       borderBottomColor: on ? C : "transparent" }}>
              {t.label}
              {t.n ? <span style={S.count}>{t.n}</span> : null}
            </button>
          );
        })}
      </nav>

      <main style={S.main}>
        {tab === "services" && (
          <>
            <p style={S.lead}>
              Change a price and save. {data.business.agent} quotes the new figure
              from the next message.
            </p>
            {(data.items ?? []).map(item => {
              const dirty = edits[item.id] !== undefined;
              return (
                <div key={item.id} data-row style={S.row}>
                  <div style={S.rowMain}>
                    <div style={S.name}>{item.name}</div>
                    {item.description && <div style={S.desc}>{item.description}</div>}
                  </div>
                  {item.duration_minutes ? (
                    <div style={{ ...S.mono, ...S.dur }}>{item.duration_minutes}m</div>
                  ) : null}
                  <div style={S.priceGroup}>
                    <span style={S.cur}>{item.currency}</span>
                    <input
                      type="number" step="0.01" min="0" inputMode="decimal"
                      aria-label={`Price for ${item.name}`}
                      value={dirty ? edits[item.id] : (item.price ?? "")}
                      onChange={e => setEdits(x => ({ ...x, [item.id]: e.target.value }))}
                      onKeyDown={e => { if (e.key === "Enter" && dirty) savePrice(item); }}
                      style={{
                        ...S.price,
                        borderBottomColor: dirty ? C : "#E8E8E8",
                        color: dirty ? C : "#0B0B0B",
                      }}
                    />
                    <button onClick={() => savePrice(item)}
                      disabled={!dirty || saving === item.id}
                      style={{
                        ...S.save,
                        background: dirty ? C : "transparent",
                        color: dirty ? "#fff" : "#767676",
                        cursor: dirty ? "pointer" : "default",
                        borderColor: dirty ? C : "#E8E8E8",
                      }}>
                      {saving === item.id ? "Saving" : "Save"}
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {tab === "conversations" && (
          (data.conversations ?? []).length === 0
            ? <Empty text="No conversations yet. Open the chat and send a message." />
            : (data.conversations ?? []).map(c => (
                <button key={c.id} data-row onClick={() => openThread(c.id)}
                        style={{ ...S.row, ...S.rowBtn }}>
                  <span style={S.rowMain}>
                    <span style={S.name}>
                      {c.customer}
                      {c.status === "escalated" && <span style={S.flag}>Needs you</span>}
                    </span>
                    <span style={S.desc}>{c.last_message ?? "—"}</span>
                  </span>
                  <span style={S.rightCol}>
                    <span style={{ ...S.mono, display: "block" }}>{c.message_count}</span>
                    {c.cost != null && <span style={{ ...S.mono, ...S.faint, display: "block" }}>
                      ${Number(c.cost).toFixed(4)}
                    </span>}
                  </span>
                </button>
              ))
        )}

        {tab === "bookings" && (
          (data.bookings ?? []).length === 0
            ? <Empty text="No bookings yet. Try booking through the chat." />
            : (data.bookings ?? []).map(b => (
                <div key={b.id} data-row className="ch-book" style={S.row}>
                  <div className="ch-time" style={{ ...S.mono, ...S.time, color: C }}>{b.local_time}</div>
                  <div style={S.rowMain}>
                    <div style={S.name}>
                      {b.service ?? "—"}
                      {b.first_visit && <span style={S.flag}>First visit</span>}
                    </div>
                    <div style={S.desc}>
                      {b.customer}
                      {b.phone ? ` · ${b.phone}` : " · no number"}
                      {b.reason ? ` · ${b.reason}` : ""}
                    </div>
                  </div>
                  <div className="ch-right" style={S.rightCol}>
                    {b.price != null && (
                      <div style={S.mono}>{b.currency} {Number(b.price).toFixed(2)}</div>
                    )}
                    <div style={S.actions}>
                      {b.status === "pending" && (
                        <button disabled={acting === b.id}
                          onClick={() => act("booking_status", { id: b.id, status: "confirmed" }, "Booking confirmed.")}
                          style={{ ...S.act, color: C, borderColor: C }}>Confirm</button>
                      )}
                      {b.status === "confirmed" && (
                        <button disabled={acting === b.id}
                          onClick={() => act("invoice", { id: b.id }, "Invoice raised. See it in Finance.")}
                          style={{ ...S.act, color: C, borderColor: C }}>Invoice</button>
                      )}
                      <button disabled={acting === b.id}
                        onClick={() => act("booking_status", { id: b.id, status: "cancelled" }, "Booking cancelled. The slot is free again.")}
                        style={S.actQuiet}>Cancel</button>
                    </div>
                  </div>
                </div>
              ))
        )}

        {tab === "escalations" && (
          (data.escalations ?? []).length === 0
            ? <Empty text="Nothing needs you right now. That's the point." />
            : (data.escalations ?? []).map(e => (
                <div key={e.id} data-row style={S.row}>
                  <div style={S.rowMain}>
                    <div style={S.name}>{e.customer}</div>
                    <div style={S.desc}>{sentence(e.reason)}</div>
                  </div>
                  <div style={S.rightCol}>
                    <div style={{ ...S.mono, ...S.faint }}>
                      {new Date(e.created_at).toLocaleString("en-GB", {
                        day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
                      })}
                    </div>
                    {e.status === "open" ? (
                      <button disabled={acting === e.id}
                        onClick={() => act("resolve_escalation", { id: e.id }, "Marked handled. The agent can answer again.")}
                        style={{ ...S.act, color: C, borderColor: C, marginTop: 5 }}>
                        Mark handled
                      </button>
                    ) : (
                      <div style={{ ...S.faint, ...S.mono }}>Handled</div>
                    )}
                  </div>
                </div>
              ))
        )}
      </main>

      {thread && (
        <div style={S.overlay} onClick={() => setThread(null)}>
          <div style={S.panel} onClick={ev => ev.stopPropagation()}>
            <div style={S.panelHead}>
              <div>
                <div style={S.name}>{thread.customer ?? "Conversation"}</div>
                <div style={S.desc}>
                  {sentence(thread.status ?? "")}
                  {thread.cost != null && ` · $${Number(thread.cost).toFixed(4)}`}
                </div>
              </div>
              <button onClick={() => setThread(null)} style={S.close} aria-label="Close">×</button>
            </div>
            <div style={S.panelBody}>
              {threadBusy && <Dots />}
              {!threadBusy && (thread.messages ?? []).length === 0 && (
                <div style={S.quiet}>No messages.</div>
              )}
              {(thread.messages ?? []).map((m, i) => (
                <div key={i} style={m.sender_type === "customer" ? S.msgIn : S.msgOut}>
                  <div style={{ ...S.mono, ...S.faint, color: "inherit", opacity: 0.65, marginTop: 0, marginBottom: 3 }}>
                    {m.sender_type === "customer" ? thread.customer : data.business!.agent} · {m.at}
                  </div>
                  <div style={S.msgBody}>{m.body}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Assistant slug={slug} color={C} />

      {toast && (
        <div role="status" style={{ ...S.toast, borderLeftColor: toast.bad ? "#D93A2B" : C }}>
          {toast.text}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div style={S.page}>
      <div style={S.sheet}>{children}</div>
      <style>{`
        .ch-figs { display: grid; grid-template-columns: repeat(5, auto); justify-content: space-between; }
        @media (max-width: 640px) { .ch-figs { grid-template-columns: repeat(3, auto); } }
        /* When, what, then the price and its buttons on one line: side by side
           they wrapped into each other on a phone. */
        @media (max-width: 640px) {
          .ch-book { gap: 6px !important; padding: 18px 0 !important; }
          .ch-time { width: 100% !important; }
          .ch-right { width: 100%; display: flex; justify-content: space-between; align-items: center; margin-top: 8px; text-align: start !important; }
        }
        [role=tablist]::-webkit-scrollbar { display: none; }
        input:focus-visible, button:focus-visible, a:focus-visible {
          outline: 2px solid currentColor; outline-offset: 3px;
        }
        input[type=number]::-webkit-outer-spin-button,
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        input[type=number] { -moz-appearance: textfield; }
        @media (prefers-reduced-motion: no-preference) {
          [data-row] { animation: rise .28s ease both; }
        }
        @keyframes rise { from { opacity: 0; transform: translateY(4px); } }
      `}</style>
    </div>
  );
}

function Fig({ n, l, alert }: { n: number | string; l: string; alert?: boolean }) {
  return (
    <div>
      <div style={{ ...S.figN, color: alert ? "#D93A2B" : "#0B0B0B" }}>{n}</div>
      <div style={S.figL}>{l}</div>
    </div>
  );
}

/** "wants_a_person" as someone would write it. */
function sentence(t: string): string {
  const s = t.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Empty({ text }: { text: string }) {
  return <div style={S.empty}>{text}</div>;
}

const SANS = "\"Outfit\", \"Alexandria\", system-ui, -apple-system, 'Segoe UI', sans-serif";

const S: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "#F5F5F5", fontFamily: SANS, color: "#0B0B0B", paddingBottom: 60 },
  sheet: { maxWidth: 1040, margin: "0 auto", background: "#FFFFFF", minHeight: "100vh", boxShadow: "0 0 0 1px #E8E8E8" },
  quiet: { padding: "80px 28px", textAlign: "center", color: "#767676", fontSize: 17 },

  head: { padding: "36px clamp(18px, 4vw, 32px) 28px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" },
  biz: { fontSize: "clamp(44px, 7vw, 76px)", fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 0.92, margin: 0 },
  sub: { fontSize: 17, color: "#575757", marginTop: 12, display: "flex", alignItems: "center", gap: 7 },
  live: { width: 8, height: 8, background: "#1DB45A", borderRadius: "50%", display: "inline-block" },
  link: { fontSize: 15.5, textDecoration: "none", border: "1px solid", borderRadius: 99, padding: "11px 18px", fontWeight: 500 },

  figures: { gap: "24px 20px", padding: "0 clamp(18px, 4vw, 32px) 30px", borderBottom: "1px solid #E8E8E8" },
  figN: { fontSize: 44, fontWeight: 500, letterSpacing: "-0.04em", lineHeight: 1, fontVariantNumeric: "tabular-nums" },
  figL: { fontSize: 15, color: "#575757", marginTop: 8 },

  tabs: { display: "flex", padding: "0 clamp(4px, 2.6vw, 18px)", borderBottom: "1px solid #E8E8E8", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none" },
  tab: { background: "none", border: 0, borderBottom: "2px solid transparent", padding: "16px 8px", margin: "0 6px", fontSize: 17, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" },
  count: { marginLeft: 7, fontSize: 15, color: "#767676" },

  main: { padding: "8px clamp(18px, 4vw, 32px) 0" },
  lead: { fontSize: 17, color: "#575757", lineHeight: 1.55, margin: "16px 0 6px", maxWidth: "60ch" },

  row: { display: "flex", alignItems: "center", gap: 16, padding: "15px 0", borderBottom: "1px solid #EFEFEF", flexWrap: "wrap" },
  rowMain: { flex: 1, minWidth: 170, display: "block", overflow: "hidden" },
  name: { display: "block", fontSize: 18, fontWeight: 600, letterSpacing: "-0.015em" },
  desc: { display: "block", fontSize: 15, color: "#575757", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "52ch" },
  mono: { fontSize: 16, fontVariantNumeric: "tabular-nums" },
  faint: { color: "#767676", fontSize: 14, marginTop: 3 },
  dur: { color: "#767676", width: 40, textAlign: "right" },
  time: { width: 132, fontSize: 16, fontWeight: 600 },
  rightCol: { textAlign: "right", minWidth: 76 },
  flag: { display: "inline-block", whiteSpace: "nowrap", marginLeft: 8, fontSize: 14, fontWeight: 500, letterSpacing: 0, color: "#C2301F", background: "#FDECEA", padding: "3px 9px", borderRadius: 99, },

  priceGroup: { display: "flex", alignItems: "baseline", gap: 8 },
  cur: { fontSize: 15, color: "#767676" },
  price: { width: 84, border: 0, borderBottom: "2px solid", background: "transparent", padding: "3px 0", fontSize: 20, fontVariantNumeric: "tabular-nums", textAlign: "right", fontWeight: 500 },
  save: { border: "1px solid", borderRadius: 99, height: 40, padding: "0 18px", fontSize: 15, fontWeight: 500, fontFamily: "inherit", transition: "background .15s" },

  empty: { padding: "72px 0", textAlign: "center", color: "#767676", fontSize: 17 },
  rowBtn: { background: "none", border: 0, borderBottom: "1px solid #EFEFEF", width: "100%", textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" },
  linkQuiet: { fontSize: 15.5, textDecoration: "none", border: "1px solid #E8E8E8", color: "#575757", borderRadius: 99, padding: "11px 18px" },
  actions: { display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 5 },
  act: { background: "none", border: "1px solid", borderRadius: 99, height: 40, padding: "0 16px", fontSize: 15, fontWeight: 550, cursor: "pointer", fontFamily: "inherit" },
  actQuiet: { background: "none", border: "1px solid #E8E8E8", color: "#767676", borderRadius: 99, height: 40, padding: "0 16px", fontSize: 15, fontWeight: 550, cursor: "pointer", fontFamily: "inherit" },
  overlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,.32)", backdropFilter: "blur(4px)", display: "flex", justifyContent: "flex-end", zIndex: 90 },
  panel: { width: "min(460px, 100vw)", background: "#FFFFFF", height: "100vh", display: "flex", flexDirection: "column", boxShadow: "-8px 0 40px rgba(20,23,26,.16)" },
  panelHead: { padding: "20px 22px", borderBottom: "1px solid #E8E8E8", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  close: { background: "#F5F5F5", borderRadius: "50%", border: 0, fontSize: 22, lineHeight: 1, color: "#575757", cursor: "pointer", padding: 0, width: 44, height: 44 },
  panelBody: { flex: 1, overflowY: "auto", padding: "18px 22px" },
  msgIn: { marginBottom: 14, marginRight: 36, padding: "11px 15px", borderRadius: "20px 20px 20px 6px", background: "#F5F5F5" },
  msgOut: { marginBottom: 14, marginLeft: 36, padding: "11px 15px", borderRadius: "20px 20px 6px 20px", background: "#0B0B0B", color: "#fff" },
  msgBody: { fontSize: 16.5, lineHeight: 1.55, whiteSpace: "pre-wrap" },
  toast: { position: "fixed", left: "50%", bottom: 26, transform: "translateX(-50%)", background: "#0B0B0B", color: "#FFFFFF", borderLeft: "4px solid", borderRadius: 14, padding: "13px 18px", fontSize: 14.5, fontWeight: 550, boxShadow: "0 20px 40px -16px rgba(0,0,0,.6)", maxWidth: "min(92vw, 460px)", lineHeight: 1.5 },
};
