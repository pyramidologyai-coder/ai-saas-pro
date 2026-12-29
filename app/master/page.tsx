"use client";

/**
 * The master portal. Automology's own view, not a business workspace.
 *
 * Two audiences, two tabs. The platform view is for you: what's live, what's
 * broken, which customers are quietly dying. The shareholder view is for
 * people who want the shape of the business and should never see a customer's
 * name or a conversation.
 *
 * The health column is the one that earns its place. A business that stopped
 * getting conversations has effectively churned while the subscription still
 * bills — knowing that two weeks early is the difference between a call and a
 * cancellation email.
 */

import { useEffect, useState } from "react";
import { Dots } from "@/components/Dots";
import { Logo } from "@/components/Logo";

type Health = {
  state: string; trend: string; days_since_last: number | null;
  conversations_7d: number; conversations_prev_7d: number;
  bookings_30d: number; wallet: number; action: string;
};
type Biz = {
  name: string; slug: string; vertical: string; plan: string; color: string;
  wallet: number; email: string | null; domain: string | null;
  organisation: string | null; agent: string | null; agents: number;
  conversations: number; bookings: number; ai_cost: number;
  their_revenue: number; sub_status: string | null; sub_amount: number | null;
  trial_ends: string | null; created_at: string; health: Health;
};
type Master = {
  ok: boolean;
  businesses?: { total: number; trial: number; paying: number; new_7d: number; new_30d: number };
  revenue?: { mrr: number; currency: string; active: number; trialing: number;
              past_due: number; cancelled: number };
  cost?: { ai_30d: number; ai_total: number; messages_30d: number };
  usage?: { conversations_total: number; conversations_7d: number;
            bookings_total: number; bookings_7d: number; agents: number; customers: number };
  attention?: { low_wallet: number; past_due: number; open_escalations: number;
                failed_emails: number; stuck_outbox: number; trials_ending: number };
  signups?: { week: string; n: number }[];
  by_sector?: { sector: string; n: number }[];
  list?: Biz[];
  health?: Record<string, unknown>;
};
type Share = {
  ok: boolean;
  revenue?: { mrr: number; arr: number; currency: string;
              paying_customers: number; average_per_customer: number };
  cost?: { ai_30d_usd: number; gross_margin_pct: number | null; note: string };
  customers?: { total: number; paying: number; active_30d: number;
                new_30d: number; churned_30d: number; activation_pct: number };
  growth?: { month: string; signups: number }[];
  caveats?: string[];
};

const STATE: Record<string, { label: string; tone: string }> = {
  active:     { label: "Active",     tone: "good" },
  quiet:      { label: "Quiet",      tone: "warn" },
  dormant:    { label: "Dormant",    tone: "bad" },
  never_used: { label: "Never used", tone: "bad" },
};

export default function MasterPortal() {
  const [tab, setTab] = useState<"platform" | "shareholder" | "email">("platform");
  // Google sends the master back to /master?mail=<outcome>; open the Email tab
  // so the outcome is visible. Done after mount to keep the server render equal.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("mail")) setTab("email");
  }, []);
  const [d, setD] = useState<Master | null>(null);
  const [s, setS] = useState<Share | null>(null);
  const [sort, setSort] = useState<"new" | "busy" | "risk">("new");

  useEffect(() => {
    fetch("/api/master").then(r => r.json()).then(setD).catch(() => setD({ ok: false }));
  }, []);
  useEffect(() => {
    if (tab === "shareholder" && !s) {
      fetch("/api/master?view=shareholder").then(r => r.json()).then(setS).catch(() => {});
    }
  }, [tab, s]);

  if (!d) return <Shell><Dots /></Shell>;
  if (!d.ok) return <Shell><div className="ms-quiet">
    Platform view needs the master password.
  </div></Shell>;

  const b = d.businesses!, r = d.revenue!, c = d.cost!, u = d.usage!, a = d.attention!;
  const alerts = a.low_wallet + a.past_due + a.stuck_outbox + a.failed_emails;

  const list = [...(d.list ?? [])].sort((x, y) =>
    sort === "busy" ? y.conversations - x.conversations :
    sort === "risk" ? rank(y.health.state) - rank(x.health.state) :
    new Date(y.created_at).getTime() - new Date(x.created_at).getTime());

  const maxWeek = Math.max(1, ...(d.signups ?? []).map(x => x.n));

  return (
    <Shell>
      <header className="ms-head">
        <div>
          <Logo dark size={21} />
          <p>Platform control</p>
        </div>
        <div className="ms-tabs">
          <button className={tab === "platform" ? "on" : ""} onClick={() => setTab("platform")}>
            Platform
          </button>
          <button className={tab === "shareholder" ? "on" : ""} onClick={() => setTab("shareholder")}>
            Shareholders
          </button>
          <button className={tab === "email" ? "on" : ""} onClick={() => setTab("email")}>
            Email
          </button>
          <a className="ms-tab" href="/project">Project status</a>
          <button className="ms-out" onClick={async () => {
            await fetch("/api/login", { method: "DELETE" });
            window.location.href = "/login";
          }}>Sign out</button>
        </div>
      </header>

      {tab === "platform" && (
        <>
          {alerts > 0 && (
            <div className="ms-alert">
              <b>{alerts} thing{alerts === 1 ? "" : "s"} need you.</b>
              {a.past_due > 0 && <span>{a.past_due} payment{a.past_due === 1 ? "" : "s"} failed</span>}
              {a.low_wallet > 0 && <span>{a.low_wallet} out of credit</span>}
              {a.stuck_outbox > 0 && <span>{a.stuck_outbox} messages stuck — is the cron running?</span>}
              {a.failed_emails > 0 && <span>{a.failed_emails} emails failed this week</span>}
              {a.trials_ending > 0 && <span>{a.trials_ending} trial{a.trials_ending === 1 ? "" : "s"} ending in 3 days</span>}
            </div>
          )}

          <section className="ms-figs">
            <Fig big label="MRR" value={`RM ${Number(r.mrr).toFixed(0)}`}
                 sub={`${r.active} paying · ${r.trialing} on trial`} />
            <Fig label="Businesses" value={String(b.total)}
                 sub={`+${b.new_30d} this month`} />
            <Fig label="Conversations" value={String(u.conversations_total)}
                 sub={`${u.conversations_7d} this week`} />
            <Fig label="Bookings" value={String(u.bookings_total)}
                 sub={`${u.bookings_7d} this week`} />
            <Fig label="AI cost, 30d" value={`$${Number(c.ai_30d).toFixed(2)}`}
                 sub={`${u.conversations_total > 0
                   ? "$" + (Number(c.ai_total) / u.conversations_total).toFixed(4) + " per chat"
                   : "—"}`} />
          </section>

          {(d.signups ?? []).length > 0 && (
            <>
              <h2 className="ms-h2">Signups, twelve weeks</h2>
              <div className="ms-chart">
                {(d.signups ?? []).map(w => (
                  <div key={w.week} className="ms-bar" title={`${w.week}: ${w.n}`}>
                    <div style={{ height: `${(w.n / maxWeek) * 100}%` }} />
                    <span>{w.n || ""}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="ms-listhead">
            <h2 className="ms-h2">Businesses</h2>
            <div className="ms-sort">
              {([["new", "Newest"], ["busy", "Busiest"], ["risk", "At risk"]] as const)
                .map(([k, l]) => (
                  <button key={k} className={sort === k ? "on" : ""} onClick={() => setSort(k)}>
                    {l}
                  </button>
                ))}
            </div>
          </div>

          <div className="ms-list">
            {list.map(x => {
              const st = STATE[x.health.state] ?? { label: x.health.state, tone: "warn" };
              return (
                <div key={x.slug} className="ms-row">
                  <span className="ms-dot" style={{ background: x.color }} />
                  <div className="ms-main">
                    <div className="ms-name">
                      {x.name}
                      <span className={`ms-tag ${st.tone}`}>{st.label}</span>
                      {x.plan !== "trial" && <span className="ms-tag pay">{x.plan}</span>}
                      {x.organisation && <span className="ms-tag org">{x.organisation}</span>}
                    </div>
                    <div className="ms-sub">
                      {x.vertical} · {x.agent ?? "no agent"}
                      {x.agents > 1 ? ` +${x.agents - 1}` : ""}
                      {x.domain ? ` · ${x.domain}` : ""}
                    </div>
                    {st.tone !== "good" && <div className="ms-action">{x.health.action}</div>}
                  </div>
                  <div className="ms-nums">
                    <div><b>{x.conversations}</b><span>chats</span></div>
                    <div><b>{x.bookings}</b><span>bookings</span></div>
                    <div><b>${Number(x.ai_cost).toFixed(3)}</b><span>cost</span></div>
                  </div>
                  <div className="ms-links">
                    <a href={`/dashboard/${x.slug}`}>Dashboard</a>
                    <a href={`/demo/${x.slug}`} target="_blank" rel="noreferrer">Page ↗</a>
                  </div>
                </div>
              );
            })}
            {list.length === 0 && <div className="ms-empty">No businesses yet.</div>}
          </div>
        </>
      )}

      {tab === "shareholder" && (
        !s ? <Dots /> : <Shareholder s={s} />
      )}

      {tab === "email" && <MailPanel />}
    </Shell>
  );
}

/* ── Platform mailbox ──────────────────────────────────────────────────── */
// Connects Automology's own Google Workspace mailbox (lib/gmail.ts). The
// client secret and refresh token never come back to the browser; this only
// learns whether they are set and which address sends.
type MailState = { ok: boolean; connected?: boolean; sender_email?: string | null;
  sender_name?: string; client_set?: boolean; connected_at?: string | null; redirect_uri?: string };

const MAIL_OUTCOMES: Record<string, string> = {
  connected: "Mailbox connected. Send a test to check it.",
  cancelled: "Google sign-in was cancelled.",
  bad_state: "That sign-in had expired or didn't start here. Click Connect again.",
  no_code: "Google didn't send a sign-in code back. Try again.",
  no_client: "Save the Google client ID and secret first.",
  no_refresh_token: "Google didn't grant lasting access. Remove the app at myaccount.google.com/permissions, then connect again.",
  send_permission_not_granted: "The send permission was unticked on Google's page. Connect again and leave it ticked.",
  no_verified_address: "Google didn't confirm which address signed in. Try again.",
  google_refused: "Google refused the sign-in. Check the client ID, secret and redirect URI match exactly.",
  save_failed: "Signed in, but saving failed. Try again.",
};

function MailPanel() {
  const [m, setM] = useState<MailState | null>(null);
  const [cid, setCid] = useState("");
  const [sec, setSec] = useState("");
  const [name, setName] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => fetch("/api/master/mail").then(r => r.json()).then(setM).catch(() => setM({ ok: false }));
  useEffect(() => {
    load();
    const o = new URLSearchParams(window.location.search).get("mail");
    if (o) setMsg(MAIL_OUTCOMES[o] ?? null);
  }, []);

  async function post(body: Record<string, string>, done: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/master/mail", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => null);
      const why: Record<string, string> = {
        bad_client_id: "That client ID doesn't look right. It ends in .apps.googleusercontent.com.",
        bad_client_secret: "That client secret doesn't look right.",
        bad_address: "That email address doesn't look right.",
        not_connected: "Connect the mailbox first.",
        slow_down: "That's a lot of tests. Wait a minute.",
        send_failed: `The test didn't send: ${d?.detail ?? "unknown error"}`,
      };
      setMsg(d?.ok ? done : (why[d?.reason] ?? "Something went wrong. Try again."));
      if (d?.ok) { setSec(""); load(); }
    } finally { setBusy(false); }
  }

  if (!m) return <div className="ms-quiet">Loading</div>;
  if (!m.ok) return <div className="ms-quiet">Couldn&apos;t load the mailbox settings.</div>;

  // The page's own palette after the redesign: black, white, #161616 cards,
  // pill buttons like the tabs. No blue.
  const field = { width: "100%", padding: "10px 14px", borderRadius: 14, border: "1px solid var(--line)",
                  background: "#161616", color: "inherit", marginTop: 6 } as const;
  const button = { padding: "8px 16px", borderRadius: 999, border: "1px solid #FFFFFF",
                   background: "#FFFFFF", color: "#0B0B0B", fontWeight: 600, fontSize: 14, cursor: "pointer",
                   marginTop: 10 } as const;

  return (
    <div style={{ maxWidth: 640 }}>
      <h2 className="ms-h2">Platform mailbox</h2>
      <p className="ms-sub" style={{ fontSize: 13 }}>
        {m.connected
          ? <>Sending as <b>{m.sender_email}</b> ({m.sender_name}). Welcome, booking and alert emails go from here.</>
          : <>Not connected. Emails go through Resend, which currently fails.</>}
      </p>
      {msg && <div className="ms-alert" style={{ marginTop: 14 }}><span>{msg}</span></div>}

      <h2 className="ms-h2" style={{ marginTop: 28 }}>1 · Google Cloud</h2>
      <ol className="ms-sub" style={{ fontSize: 13, lineHeight: 1.7, paddingLeft: 18 }}>
        <li>console.cloud.google.com, signed in as your automology.ai account. Create a project.</li>
        <li>APIs &amp; Services → Library → <b>Gmail API</b> → Enable.</li>
        <li>OAuth consent screen (Google Auth Platform → Branding / Audience): user type <b>Internal</b>.</li>
        <li>Credentials → Create credentials → OAuth client ID → <b>Web application</b>.</li>
        <li>Under Authorised redirect URIs, add exactly:</li>
      </ol>
      <input readOnly value={m.redirect_uri ?? ""} style={field} onFocus={e => e.currentTarget.select()} />
      <p className="ms-sub">Open this page on the address you&apos;ll keep using; the URI must match it exactly.</p>

      <h2 className="ms-h2" style={{ marginTop: 28 }}>2 · Client {m.client_set && <span className="ms-tag good">saved</span>}</h2>
      <input value={cid} onChange={e => setCid(e.target.value)} placeholder="Client ID" style={field} maxLength={120} />
      <input type="password" value={sec} onChange={e => setSec(e.target.value)} placeholder="Client secret" style={field} maxLength={64} />
      <input value={name} onChange={e => setName(e.target.value)} placeholder={`Sender name (now: ${m.sender_name ?? "Automology"})`} style={field} maxLength={80} />
      <button style={button} disabled={busy || !cid.trim() || !sec.trim()}
        onClick={() => post({ action: "save_client", client_id: cid.trim(), client_secret: sec.trim(), sender_name: name.trim() },
          "Client saved. Now connect the mailbox.")}>Save client</button>

      <h2 className="ms-h2" style={{ marginTop: 28 }}>3 · Connect {m.connected && <span className="ms-tag good">connected</span>}</h2>
      <p className="ms-sub" style={{ fontSize: 13 }}>
        Google asks for permission to send email only. It can&apos;t read or delete anything in the mailbox.
      </p>
      <a href="/api/master/mail/start" style={{ ...button, display: "inline-block", textDecoration: "none",
         opacity: m.client_set ? 1 : 0.5, pointerEvents: m.client_set ? "auto" : "none" }}>
        {m.connected ? "Reconnect Google" : "Connect Google"}
      </a>
      {m.connected && (
        <button style={{ ...button, marginLeft: 8, background: "transparent", color: "#FFFFFF",
                           border: "1px solid var(--line)" }} disabled={busy}
          onClick={() => post({ action: "disconnect" }, "Disconnected. Emails fall back to Resend.")}>Disconnect</button>
      )}

      {m.connected && (
        <>
          <h2 className="ms-h2" style={{ marginTop: 28 }}>4 · Test</h2>
          <input value={to} onChange={e => setTo(e.target.value)} placeholder="Send a test to..." style={field} maxLength={120} />
          <button style={button} disabled={busy || !to.trim()}
            onClick={() => post({ action: "test", to: to.trim() }, "Test sent. Check that inbox (and spam).")}>Send test</button>
        </>
      )}
    </div>
  );
}

function Shareholder({ s }: { s: Share }) {
  const r = s.revenue!, c = s.cost!, cu = s.customers!;
  const max = Math.max(1, ...(s.growth ?? []).map(g => g.signups));
  return (
    <>
      <div className="ms-share-head">
        <h1>Where the business stands</h1>
        <p>Growth, revenue and retention. No customer names, no conversations.</p>
      </div>

      <section className="ms-figs">
        <Fig big label="ARR" value={`RM ${Number(r.arr).toFixed(0)}`}
             sub={`RM ${Number(r.mrr).toFixed(0)} monthly`} />
        <Fig label="Paying customers" value={String(r.paying_customers)}
             sub={`RM ${Number(r.average_per_customer).toFixed(0)} each`} />
        <Fig label="Gross margin" value={c.gross_margin_pct != null
              ? `${c.gross_margin_pct}%` : "—"}
             sub={`$${c.ai_30d_usd} AI cost, 30d`} />
        <Fig label="Activation" value={`${cu.activation_pct}%`}
             sub={`${cu.active_30d} of ${cu.total} used it this month`} />
        <Fig label="Net new, 30d" value={`${cu.new_30d - cu.churned_30d >= 0 ? "+" : ""}${cu.new_30d - cu.churned_30d}`}
             sub={`${cu.new_30d} joined · ${cu.churned_30d} left`} />
      </section>

      {(s.growth ?? []).length > 0 && (
        <>
          <h2 className="ms-h2">Signups by month</h2>
          <div className="ms-chart tall">
            {(s.growth ?? []).map(g => (
              <div key={g.month} className="ms-bar" title={`${g.month}: ${g.signups}`}>
                <div style={{ height: `${(g.signups / max) * 100}%` }} />
                <span>{g.signups || ""}</span>
                <em>{g.month.split(" ")[0]}</em>
              </div>
            ))}
          </div>
        </>
      )}

      {s.caveats && (
        <div className="ms-caveats">
          <b>What these numbers do and don&apos;t include</b>
          <ul>{s.caveats.map(x => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
    </>
  );
}

function Fig({ label, value, sub, big }:
  { label: string; value: string; sub?: string; big?: boolean }) {
  return (
    <div className={`ms-fig ${big ? "big" : ""}`}>
      <div className="ms-fig-l">{label}</div>
      <div className="ms-fig-v">{value}</div>
      {sub && <div className="ms-fig-s">{sub}</div>}
    </div>
  );
}

function rank(state: string) {
  return { never_used: 4, dormant: 3, quiet: 2, active: 1 }[state] ?? 0;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ms">
      <div className="ms-wrap">{children}</div>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
*{box-sizing:border-box}
html,body{margin:0}
.ms{--ink:#070707;--mut:#B5B5B5;--fade:#A8A8A8;--line:#2B2B2B;--sig:#4ADE9B;
  min-height:100vh;background:#0B0B0B;color:#FFFFFF;
  font-family:"Outfit",system-ui,sans-serif}
.ms-wrap{max-width:1180px;margin:0 auto;padding:clamp(22px,4vw,44px) clamp(16px,4vw,36px) 90px}
.ms-quiet{padding:110px 0;text-align:center;color:var(--fade)}

.ms-head{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;
  flex-wrap:wrap;margin-bottom:30px}
.ms-logo{display:block;height:26px;width:auto}
.ms-head p{font-size:15px;color:var(--fade);margin:4px 0 0}
.ms-tabs{display:flex;gap:6px;flex-wrap:wrap}
.ms-tabs button{background:none;border:1px solid var(--line);color:var(--fade);
  border-radius:999px;padding:8px 16px;font-size:15px;cursor:pointer;font-family:inherit}
.ms-tab{border:1px solid var(--line);color:#FFFFFF;border-radius:999px;padding:8px 16px;font-size:15px;text-decoration:none}
.ms-tab:hover{border-color:#FFFFFF}
.ms-tabs button.on{background:#FFFFFF;color:#0B0B0B;border-color:#FFFFFF;font-weight:600}
.ms-out{opacity:.6}

.ms-alert{background:#2A1614;border:1px solid #5A2A22;border-radius:18px;
  padding:14px 17px;margin-bottom:22px;display:flex;flex-wrap:wrap;gap:6px 16px;
  align-items:baseline;font-size:15px;color:#F2B8AC}
.ms-alert b{color:#FF9C86}
.ms-alert span{color:#D9A79C}

.ms-figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
  gap:1px;background:var(--line);border:1px solid var(--line);border-radius:22px;
  overflow:hidden;margin-bottom:30px}
.ms-fig{background:#161616;padding:18px}
.ms-fig.big{background:#1E1E1E}
.ms-fig-l{font-size:15px;color:var(--fade);
  font-weight:600}
@media (max-width:640px){.ms-figs>:last-child:nth-child(odd){grid-column:1/-1}.ms-figs .ms-fig-v{font-size:34px;white-space:nowrap}}
.ms-fig-v{font-weight: 500;line-height:1;font-size:40px;
  letter-spacing: -.04em;margin-top:6px}
.ms-fig.big .ms-fig-v{font-size:52px;color:var(--sig)}
.ms-fig-s{font-size:15px;color:var(--fade);margin-top:4px}

.ms-h2{font-size:28px;letter-spacing:-.035em;line-height:1.05;color:#fff;
  font-weight:600;margin:0 0 16px}
.ms-chart{display:flex;gap:4px;align-items:flex-end;height:110px;
  background:#161616;border:1px solid var(--line);border-radius:18px;padding:14px;
  margin-bottom:28px}
.ms-chart.tall{height:140px}
.ms-bar{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;
  align-items:center;gap:4px;position:relative}
.ms-bar>div{width:100%;background:var(--sig);border-radius:3px 3px 0 0;
  min-height:2px;transition:height .4s ease;opacity:.85}
.ms-bar>span{font-size:14px;color:var(--fade);font-variant-numeric:tabular-nums}
.ms-bar>em{font-size:14px;color:var(--fade);font-style:normal;position:absolute;bottom:-16px}

.ms-listhead{display:flex;justify-content:space-between;align-items:center;
  gap:14px;flex-wrap:wrap;margin-bottom:12px}
.ms-listhead .ms-h2{font-size:28px;letter-spacing:-.035em;line-height:1.05;color:#fff;
  font-weight:600;margin:0 0 16px}
.ms-sort{display:flex;gap:5px}
.ms-sort button{background:none;border:1px solid var(--line);color:var(--fade);
  border-radius:999px;padding:5px 12px;font-size:15px;cursor:pointer;font-family:inherit}
.ms-sort button.on{background:#FFFFFF;color:#0B0B0B;border-color:#FFFFFF}

.ms-list{display:flex;flex-direction:column;gap:6px}
.ms-row{display:flex;align-items:center;gap:13px;background:#161616;
  border:1px solid var(--line);border-radius:18px;padding:14px 16px;flex-wrap:wrap}
.ms-dot{width:9px;height:9px;border-radius:50%;flex:none}
.ms-main{flex:1;min-width:180px}
.ms-name{font-size:17px;font-weight:600;display:flex;align-items:center;
  gap:7px;flex-wrap:wrap}
.ms-sub{font-size:15px;color:var(--fade);margin-top:3px}
.ms-action{font-size:15px;color:#E8B4A4;margin-top:5px}
.ms-tag{font-size:15px;font-weight:600;
  padding:3px 8px;border-radius:999px}
.ms-tag.good{background:#14332A;color:var(--sig)}
.ms-tag.warn{background:#33290F;color:#E8C36A}
.ms-tag.bad{background:#331714;color:#FF9C86}
.ms-tag.pay{background:#fff;color:#0B0B0B}
.ms-tag.org{background:#2B2B2B;color:#E8E8E8}
.ms-nums{display:flex;gap:18px}
.ms-nums b{display:block;font-size:15px;font-variant-numeric:tabular-nums}
.ms-nums span{font-size:15px;color:var(--fade);}
.ms-links{display:flex;flex-direction:column;gap:3px}
.ms-links a{font-size:15px;color:var(--sig);text-decoration:none}
.ms-links a:hover{text-decoration:underline}
.ms-empty{background:#161616;border:1px solid var(--line);border-radius:18px;
  padding:40px;text-align:center;color:var(--fade);font-size:15px}

.ms-share-head{margin-bottom:26px}
.ms-share-head h1{font-weight: 650;
  font-size:clamp(46px,8vw,92px);line-height:.92;letter-spacing: -.04em;margin:0}
.ms-share-head p{font-size:15px;color:var(--fade);margin:8px 0 0}
.ms-caveats{background:#161616;border:1px solid var(--line);border-radius:18px;
  padding:16px 18px;margin-top:26px}
.ms-caveats b{font-size:15px;
  color:var(--fade);font-weight:600}
.ms-caveats ul{margin:10px 0 0;padding-inline-start:18px}
.ms-caveats li{font-size:15px;color:var(--mut);line-height:1.65}

a:focus-visible,button:focus-visible{outline:2px solid var(--sig);outline-offset:3px}
@media(prefers-reduced-motion:reduce){.ms-bar>div{transition:none}}
`;
