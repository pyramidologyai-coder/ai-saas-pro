"use client";

/**
 * The platform shell. Six modules down the side, one workspace on the right.
 *
 * Design brief: a business owner opening this at 7am wants one answer — what
 * happened while I was asleep. So the shell opens on that, and every module is
 * one click away rather than buried in menus. Sidebar on desktop, a scrolling
 * rail on mobile.
 *
 * Colour: this is Automology's product, so it wears Automology's system
 * (black and white: black for actions and the current module). The
 * business's own colour is on their logo tile and the welcome band. It used to run through
 * every button, which made a pale brand colour unreadable on white and made
 * each tenant's dashboard look like a different product.
 */

import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import { Assistant } from "@/components/Assistant";
import { TeamChat, useTeamUnread } from "@/components/TeamChat";
import { inRoom } from "@/lib/team-chat";
import { brand } from "@/lib/brand";
import { AgentFace } from "@/components/AgentFace";
import { BrushMan } from "@/components/BrushMan";
import { CopyButton } from "@/components/CopyButton";
import { brandVars } from "@/lib/colour";
import { AgentCard, AGENT_CARD_CSS } from "@/components/AgentCard";
import { useBrandPair } from "@/lib/logoColour";
import { LookPicker } from "@/components/LookPicker";
import { AlertsSwitch } from "@/components/AlertsSwitch";
import { tradeFor, type Look } from "@/lib/looks";

type Agent = { slug: string; name: string; department: string | null;
               audience: string; sector_id: string; is_primary: boolean; conversations: number };
type Staff = { id: string; name: string; email: string | null; role: string;
               status: string; access_code?: string };
type Social = { id: string; platform: string; handle: string | null;
                status: string; followers: number | null };
type Post = { id: string; body: string; platforms: string[]; status: string;
              scheduled_at: string | null; published_at: string | null;
              reach: number | null; clicks: number | null };
type Invoice = { id: string; number: string; amount: number; currency: string;
                 status: string; issued_on: string; customer: string };
type Data = {
  ok: boolean; reason?: string;
  business?: { name: string; slug: string; color: string; plan: string; wallet?: number;
               domain: string | null; tagline: string | null; address: string | null;
               phone: string | null; map_url: string | null; greeting: string | null;
               branch_label: string | null; organisation: string | null;
               suggestions: string[] | null; hours: Record<string, [string,string]|null> | null;
               logo_url: string | null; access_code?: string };
  agents?: Agent[]; team?: Staff[]; social?: Social[]; posts?: Post[];
  invoices?: Invoice[]; finance?: { paid: number; unpaid: number; count: number };
  items?: Item[];
  knowledge?: Know[];
  knowledge_size?: { entries: number; words: number; tokens: number };
  billing?: Billing;
  automations?: Auto[]; broadcasts?: Cast[]; audit?: Audit[];
  domains?: Domain[]; analytics?: Stats | null;
  resources?: Resource[]; credentials?: Cred[];
  documents?: Doc[]; budget?: Budget;
  near_misses?: { id: string; service: string | null; wanted: string | null;
                  name: string | null; contact: string | null; missing: string[];
                  conversation_id: string; created_at: string }[];
  outbox?: { pending: number; sent: number; failed: number };
  stats?: { conversations: number; bookings: number; needs_you: number };
};
type Mod = "home" | "agents" | "room" | "services" | "knowledge" | "marketing" | "automations" | "connections"
         | "finance" | "insights" | "team" | "settings" | "billing" | "activity";
type Domain = { id: string; hostname: string; status: string; token: string };
type Resource = { id: string; name: string; title: string | null; bio: string | null;
                  kind: string; capacity: number; items: string[]; upcoming: number };
type Doc = { id: string; filename: string; status: string; pages: number | null;
             chunks: number; words: number; bytes: number | null;
             error: string | null; created_at: string };
type Budget = { words: number; tokens: number; entries: number; documents: number;
                cost_per_message_usd?: number; state: string; advice: string };
type Cred = { provider: string; label: string | null; status: string;
              hint: string; last_used_at: string | null };
type Stats = {
  ok: boolean; days: number; conversion: number;
  summary: { conversations: number; messages: number; bookings: number;
             escalations: number; cost?: number };
  by_day: { day: string; conversations: number; bookings: number }[];
  by_hour: { hour: number; messages: number }[];
  top_services: { name: string; n: number }[];
  escalation_reasons: { reason: string; n: number }[];
};
type Auto = { id: string; kind: string; is_on: boolean; offset_hours: number | null;
              body: string | null; channel: string; sent_count: number };
type Cast = { id: string; body: string; audience: string; status: string;
              scheduled_at: string | null; recipients: number | null };
type Audit = { actor: string; actor_role: string | null; action: string;
               target: string | null; created_at: string };
type Know = { id: string; title: string; body: string; agent_slug: string | null };
type Billing = { subscription: { plan: string; status: string; amount: number | null;
                   currency: string; trial_ends_at: string | null; period_end: string | null } | null;
                 plans: { code: string; label: string; amount: number; currency: string; features: string[] }[] };
type Item = { id: string; name: string; description: string | null;
              price: number | null; currency: string; minutes: number | null };

const PLATFORMS: Record<string, { label: string; glyph: string }> = {
  instagram: { label: "Instagram", glyph: "IG" },
  facebook: { label: "Facebook", glyph: "FB" },
  tiktok: { label: "TikTok", glyph: "TT" },
  google_business: { label: "Google Business", glyph: "GB" },
  whatsapp: { label: "WhatsApp", glyph: "WA" },
};

const SECTORS = [
  { id: "support", label: "Customer support", audience: "public" },
  { id: "hr", label: "HR", audience: "internal" },
  { id: "payroll", label: "Payroll", audience: "internal" },
  { id: "finance", label: "Finance", audience: "internal" },
];

export default function Platform({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const [d, setD] = useState<Data | null>(null);
  const [mod, setMod] = useState<Mod>("home");
  const railRef = useRef<HTMLElement>(null);
  // On a phone the modules are a rail wider than the screen. Without this the
  // one that is open can be off the edge, and nothing says where you are.
  useEffect(() => {
    const rail = railRef.current;
    const on = rail?.querySelector<HTMLElement>(".on");
    if (!rail || !on || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({ left: on.offsetLeft - rail.offsetLeft - (rail.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [mod]);
  const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState("owner");
  const [looks, setLooks] = useState<Record<string, Look>>({});
  // Which agent the team chat opens on, when it was opened from their card.
  const [talkTo, setTalkTo] = useState<string | null>(null);
  const [askOn, setAskOn] = useState<{ agent: string } | null>(null);
  const unread = useTeamUnread(slug, mod === "room", undefined, !!d?.ok);

  // Faces come from their own route, not platform_data, so a presentation
  // setting needed no change to the database function. A failure just leaves
  // every agent on the drawn figure.
  useEffect(() => {
    fetch(`/api/agent-look?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json()).then(j => { if (j?.ok) setLooks(j.looks ?? {}); }).catch(() => {});
  }, [slug]);

  const loaded = useRef(false);
  const load = useCallback(async () => {
    let j: any = null;
    try {
      const r = await fetch(`/api/platform?slug=${encodeURIComponent(slug)}`);
      j = await r.json();
    } catch { /* handled below, with every other answer that is not the data */ }
    if (j?.reason === "unauthorised") { window.location.href = "/login"; return; }
    if (j?.ok) {
      loaded.current = true;
      setD(j);
      if (j.role) setRole(j.role);
    } else if (loaded.current) {
      // A refresh always follows a save. Replacing a page that works with "No
      // business found" threw away whatever was still typed in it.
      setToast({ t: "Saved, but the page did not refresh. Reload it to see the change.", bad: true });
    } else setD({ ok: false, reason: j?.reason ?? "unavailable" });
  }, [slug]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!toast) return;
    const x = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(x);
  }, [toast]);

  async function act(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      // A change to somebody's access goes to the route that also knows who is
      // asking, because nobody may take away their own.
      const r = body.action === "set_staff"
        ? await fetch("/api/dashboard", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug, action: body.action, ...(body.payload as object) }),
          })
        : await fetch("/api/platform", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ slug, action: body.action, payload: body.payload ?? body }),
          });
      const j = await r.json();
      if (j.ok) { setToast({ t: ok }); await load(); return j; }

      // Say what actually went wrong. A generic "failed" hid a session bug for
      // longer than it should have.
      const why =
        j.reason === "unauthorised"
          ? "Your session can't do that. Try signing in again."
          : j.reason === "not_allowed"
            ? `Your role can't do that. You're signed in as ${j.your_role ?? role}.`
            : j.reason === "own_access"
              ? "You can't change your own access. Another owner can."
            : j.reason === "unavailable" || !j.reason
              ? "Didn't save. Try again."
            : String(j.reason).replace(/_/g, " ");
      setToast({ t: why, bad: true });
    } catch { setToast({ t: "Didn't save. Try again.", bad: true }); }
    finally { setBusy(false); }
    return null;
  }

  if (!d) return <Frame><div className="pf-quiet" role="status" aria-label="Loading"><i /><i /><i /></div></Frame>;
  if (!d.ok || !d.business) {
    // A blip on our side is not a missing business, and saying so sent people
    // looking for a wrong link.
    return <Frame><div className="pf-quiet">
      {d.reason === "unknown_tenant" ? "No business found." : <>
        The dashboard did not load.{" "}
        <button className="pf-mini" onClick={() => { setD(null); load(); }}>Try again</button>
      </>}
    </div></Frame>;
  }

  const b = d.business;
  const C: string = brand.color.accent;
  const own = b.color || brand.color.tenantDefault;

  // Money and sign-in codes are cut on the server (lib/role-view.ts), so a page
  // that would be empty for this role is left out of the menu.
  const allMods: { id: Mod; label: string; glyph: string; n?: number }[] = [
    { id: "home", label: "Overview", glyph: "◈" },
    { id: "agents", label: "AI employees", glyph: "◉", n: d.agents?.length },
    { id: "room", label: "Team chat", glyph: "◌" },
    { id: "services", label: "Services", glyph: "▦", n: d.items?.length },
    { id: "knowledge", label: "Knowledge", glyph: "❋", n: d.knowledge?.length },
    { id: "marketing", label: "Marketing", glyph: "◐", n: d.posts?.length },
    { id: "automations", label: "Automations", glyph: "⟳",
      n: (d.automations ?? []).filter(a => a.is_on).length },
    { id: "finance", label: "Finance", glyph: "▤", n: d.finance?.count },
    { id: "insights", label: "Insights", glyph: "◔" },
    { id: "team", label: "Team", glyph: "◍", n: (d.resources?.length ?? 0) + (d.team ?? []).filter(s => s.status === "active").length },
    { id: "connections", label: "Connections", glyph: "⚯",
      n: (d.credentials ?? []).filter(c => c.status === "active").length },
    { id: "settings", label: "Settings", glyph: "⚙" },
    { id: "billing", label: "Billing", glyph: "◫" },
    { id: "activity", label: "Activity", glyph: "☰" },
  ];
  const MODS = allMods.filter(m =>
    m.id === "finance" ? !!d.finance : m.id === "billing" ? !!d.billing : true);

  return (
    <Frame color={C}>
      <div className="pf">
        <aside className="pf-side">
          <div className="pf-biz">
            <span className="pf-mark" style={{ background: own, color: brandVars(own)["--on"] }}>{b.name.charAt(0)}</span>
            <div>
              <div className="pf-bizname">{b.branch_label ?? b.name}</div>
              <div className="pf-biz-plan">
              {b.plan} plan · signed in as {role}
            </div>
            </div>
          </div>

          <nav className="pf-nav" ref={railRef}>
            {MODS.map(m => (
              <button key={m.id} onClick={() => { setTalkTo(null); setMod(m.id); }}
                className={mod === m.id ? "on" : ""}
                aria-current={mod === m.id ? "page" : undefined}>
                <NavIcon id={m.id} />
                <span>{m.label}</span>
                {m.id === "room" && unread > 0
                  ? <em className="new" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</em>
                  : m.n ? <em>{m.n}</em> : null}
              </button>
            ))}
          </nav>

          <div className="pf-side-foot">
            {b.organisation && (
              <a href={`/group/${b.organisation}`}>← All branches</a>
            )}
            <a href={`/dashboard/${slug}/inbox`}>Inbox</a>
            <AlertsSwitch slug={slug} plain />
            <a href={`/dashboard/${slug}/chats`}>Chats &amp; bookings</a>
            <a href={`/demo/${slug}`} target="_blank" rel="noreferrer">Open my page ↗</a>
            <button onClick={async () => {
              await fetch("/api/login", { method: "DELETE" });
              window.location.href = "/login";
            }}>Sign out</button>
          </div>
        </aside>

        <main className="pf-work">
          {mod === "home" && <Home d={d} C={C} go={setMod} looks={looks} own={own} slug={slug} unread={unread} />}
          {mod === "agents" && <Agents d={d} C={C} slug={slug} act={act} busy={busy}
                                       looks={looks} setLooks={setLooks} own={own} role={role}
                                       onTalk={a => { setTalkTo(a); setMod("room"); }}
                                       onAsk={agent => setAskOn({ agent })} />}
          {mod === "room" && (
            <>
              <h1 className="pf-h1">Team chat</h1>
              <p className="pf-lede">Your people and your AI employees, in one group.</p>
              <TeamChat slug={slug} color={own} looks={looks} startWith={talkTo} />
            </>
          )}
          {mod === "services" && <Services d={d} C={C} act={act} busy={busy} role={role} />}
          {mod === "knowledge" && <Knowledge d={d} C={C} act={act} busy={busy}
                                             role={role} slug={slug} reload={load} />}
          {mod === "marketing" && <Marketing d={d} C={C} act={act} busy={busy} role={role} go={setMod} />}
          {mod === "automations" && <Automations d={d} C={C} act={act} busy={busy} role={role} />}
          {mod === "insights" && <Insights d={d} C={C} />}
          {mod === "activity" && <Activity d={d} C={C} />}
          {mod === "finance" && d.finance && <Finance d={d} C={C} act={act} busy={busy} />}
          {mod === "connections" && <Connections d={d} C={C} act={act} busy={busy} role={role} slug={slug} />}
          {mod === "team" && <Team d={d} C={C} act={act} busy={busy} role={role} slug={slug} />}
          {mod === "billing" && d.billing && <Billing d={d} C={C} slug={slug} />}
          {mod === "settings" && <Settings d={d} C={C} slug={slug} act={act} busy={busy} role={role} />}
        </main>
      </div>

      {/* Not over the team chat: the button would cover its Send. */}
      {mod !== "room" && ["owner", "manager"].includes(role) && (
        <Assistant slug={slug} color={C}
                   agents={(d.agents ?? []).filter(a => a.audience === "internal")} openOn={askOn} />
      )}

      {toast && (
        <div className={`pf-toast ${toast.bad ? "bad" : ""}`} role="status">
          <i aria-hidden />{toast.t}
        </div>
      )}
    </Frame>
  );
}

/* ── Overview ──────────────────────────────────────────────────────────── */
function Home({ d, C, go, looks, own, slug, unread }:
  { d: Data; C: string; go: (m: Mod) => void; looks: Record<string, Look>; own: string; slug: string; unread: number }) {
  const f = d.finance;
  const st = d.stats;
  const lead = (d.agents ?? []).find(a => a.is_primary && a.audience === "public");
  // Drawn only after the data has arrived, so this is the owner's own clock.
  const hour = new Date().getHours();
  const queued = (d.posts ?? []).filter(p => p.status === "queued").length;
  const connected = (d.social ?? []).filter(s => s.status === "connected").length;
  return (
    <>
      <div className="pf-hello" style={brandVars(own) as React.CSSProperties}>
        <BrushMan className="pf-hello-man" />
        <h1>{hour < 12 ? "Good morning." : hour < 18 ? "Good afternoon." : "Good evening."}</h1>
        <p>
          {lead ? `${lead.name} is answering. ` : ""}
          {st && (st.needs_you > 0
            ? `${st.needs_you} ${st.needs_you === 1 ? "person needs" : "people need"} you.`
            : "Nobody is waiting for you.")}
          {/* Said here as well: on a phone the menu item can be off the edge. */}
          {unread > 0 && <>{" "}<button onClick={() => go("room")}>
            {unread > 99 ? "Over 99" : unread} new in the team chat.</button></>}
        </p>
        <div className="pf-hello-acts">
          {/* Whoever needs you can be answered in the inbox; with nobody
              waiting, the diary is the likelier next stop. */}
          <a href={`/dashboard/${slug}/${st && st.needs_you > 0 ? "inbox" : "chats"}`}>
            {st && st.needs_you > 0 ? "See who" : "Chats and bookings"}
          </a>
          <a href={`/demo/${slug}`} target="_blank" rel="noreferrer" className="quiet">Open my page</a>
        </div>
      </div>

      <div className="pf-cards">
        <Card label="AI employees" value={String(d.agents?.length ?? 0)}
              sub="answering right now" onClick={() => go("agents")} C={C} />
        {f && <Card label="Paid so far" value={money(Math.round(f.paid))} prefix="RM"
              sub={`RM ${money(Math.round(f.unpaid))} outstanding`} onClick={() => go("finance")} C={C} />}
        <Card label="Posts queued" value={String(queued)}
              sub={`${connected} ${connected === 1 ? "channel" : "channels"} connected`} onClick={() => go("marketing")} C={C} />
        <Card label="Team" value={String((d.team ?? []).filter(s => s.status === "active").length)}
              sub="with access" onClick={() => go("team")} C={C} />
      </div>

      {(d.near_misses ?? []).length > 0 && (
        <>
          <h2 className="pf-h2">Nearly booked</h2>
          <p className="pf-sub" style={{ marginTop: -6, marginBottom: 12 }}>
            People who started booking and stopped. Worth a call — they were
            already interested.
          </p>
          <div className="pf-list">
            {(d.near_misses ?? []).slice(0, 5).map(n => (
              <div key={n.id} className="pf-row">
                <div className="pf-row-main">
                  <div className="pf-row-title">
                    {n.name ?? "Someone"}
                    {n.service && <span className="pf-tag">{n.service}</span>}
                  </div>
                  <div className="pf-row-sub">
                    {n.contact ?? "no contact given"}
                    {n.missing?.length ? ` · never gave: ${n.missing.join(", ")}` : ""}
                  </div>
                </div>
                <div className="pf-row-sub">
                  {new Date(n.created_at).toLocaleDateString("en-GB",
                    { day: "2-digit", month: "short" })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="pf-h2">Your AI employees</h2>
      <div className="pf-list">
        {(d.agents ?? []).map(a => (
          <div key={a.slug} className="pf-row">
            <AgentFace look={looks[a.slug]} name={a.name} color={own} size={40} radius={12} trade={tradeFor(a.sector_id)} />
            <div className="pf-row-main">
              <div className="pf-row-title">
                {a.name}
                <span className={`pf-tag ${a.audience}`}>{a.audience === "internal" ? "staff only" : "public"}</span>
              </div>
              <div className="pf-row-sub">{a.department ?? a.sector_id}</div>
            </div>
            <div className="pf-num">{a.conversations}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function Card({ label, value, sub, prefix, onClick, C }:
  { label: string; value: string; sub: string; prefix?: string; onClick: () => void; C: string }) {
  return (
    <button className="pf-card" onClick={onClick}>
      <div className="pf-card-label">{label}</div>
      <div className="pf-card-value" style={{ color: C }}>
        {prefix && <em>{prefix}</em>}{value}
      </div>
      <div className="pf-card-sub">{sub}</div>
    </button>
  );
}

/* ── AI employees ──────────────────────────────────────────────────────── */
function Agents({ d, C, slug, act, busy, looks, setLooks, own, role, onTalk, onAsk }:
  { d: Data; C: string; slug: string; act: Function; busy: boolean;
    looks: Record<string, Look>; setLooks: (f: (l: Record<string, Look>) => Record<string, Look>) => void;
    own: string; role: string; onTalk: (agent: string) => void; onAsk: (agent: string) => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Look>({ style: "simple" });
  const [saving, setSaving] = useState(false);
  const [lookMsg, setLookMsg] = useState("");
  const canEdit = role === "owner" || role === "manager";
  // The card's two colours: the business's own, and one read from its logo.
  const pair = useBrandPair(own, d.business?.logo_url);

  async function saveLook(agent: string) {
    setSaving(true); setLookMsg("");
    try {
      const r = await fetch("/api/agent-look", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, agent, look: draft }),
      });
      const j = await r.json();
      if (j.ok) { setLooks(l => ({ ...l, [agent]: j.look })); setEditing(null); }
      else setLookMsg(j.reason === "not_allowed" ? "Only an owner or manager can change this."
        : j.reason === "photo_not_accepted" ? "That photo is too large or not a JPG or PNG."
        : "Didn't save. Try again.");
    } catch { setLookMsg("Didn't save. Try again."); }
    finally { setSaving(false); }
  }
  const [sector, setSector] = useState("support");
  const [name, setName] = useState("");
  const [knows, setKnows] = useState("");
  const chosen = SECTORS.find(s => s.id === sector)!;

  return (
    <>
      <div className="pf-head-row">
        <div>
          <h1 className="pf-h1">AI employees</h1>
          <p className="pf-lede">
            One for your customers, more for your staff. Each has its own rules.
          </p>
        </div>
        {/* The server allows the owner only; anybody else filled in the form
            and was refused at the end. */}
        {role === "owner" && <button className="pf-btn" style={{ background: C }} onClick={() => setOpen(o => !o)}>
          {open ? "Cancel" : "+ Hire one"}
        </button>}
      </div>

      {open && (
        <div className="pf-panel">
          <label>What should it do?
            <div className="pf-chips">
              {SECTORS.map(s => (
                <button key={s.id} onClick={() => setSector(s.id)}
                  className={s.id === sector ? "on" : ""}
                  style={s.id === sector ? { background: C, borderColor: C } : undefined}>
                  {s.label}
                </button>
              ))}
            </div>
          </label>

          <p className={`pf-hint ${chosen.audience}`}>
            {chosen.audience === "internal"
              ? "Staff only. Sits behind your access code, and never quotes anyone's personal figures — it explains policy and points to the right person."
              : "Public. Anyone on your page can talk to it. It only knows your published services and prices."}
          </p>

          <label>Give it a name
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Maya" />
          </label>

          {chosen.audience === "internal" && (
            <label>What should it know?
              <textarea rows={5} value={knows} onChange={e => setKnows(e.target.value)}
                placeholder={"- Annual leave: 16 days per year\n- Apply through the HR portal, 3 days ahead\n- Notice period: 1 month after probation"} />
              <span className="pf-sub">
                Policies and processes only. Never anyone&apos;s personal records.
              </span>
            </label>
          )}

          <button className="pf-btn" style={{ background: C }} disabled={busy}
            onClick={async () => {
              const r = await act({ action: "add_agent",
                payload: { sector, agent: name || null, knows: knows || null } },
                "Hired. Your new AI employee is ready.");
              if (r?.ok) { setOpen(false); setName(""); setKnows(""); }
            }}>
            {busy ? "Hiring…" : "Hire"}
          </button>
        </div>
      )}

      <div className="ac-grid">
        {(d.agents ?? []).map(a => (
          <Fragment key={a.slug}>
            <AgentCard agent={a} biz={d.business!} pair={pair} look={looks[a.slug]}
                       trade={tradeFor(a.sector_id)} canEdit={canEdit && editing !== a.slug}
                       // Payroll, finance and insights are not in the team chat, so
                       // whoever may ask them does it in the private window.
                       onTalk={inRoom(a) ? () => onTalk(a.slug) : canEdit ? () => onAsk(a.slug) : undefined}
                       onEditLook={() => { setEditing(a.slug); setDraft(looks[a.slug] ?? { style: "simple" }); setLookMsg(""); }} />
            {editing === a.slug && (
              <div className="pf-lookedit">
                <LookPicker value={draft} onChange={setDraft} name={a.name} color={own} trade={tradeFor(a.sector_id)} />
                {lookMsg && <p className="pf-sub" style={{ color: "#D93A2B" }}>{lookMsg}</p>}
                <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                  <button className="pf-btn" style={{ background: C }} disabled={saving}
                          onClick={() => saveLook(a.slug)}>
                    {saving ? "Saving…" : `Save ${a.name}'s look`}
                  </button>
                  <button className="pf-btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            )}
          </Fragment>
        ))}
      </div>
      <style dangerouslySetInnerHTML={{ __html: AGENT_CARD_CSS }} />
    </>
  );
}


/* ── Services ──────────────────────────────────────────────────────────── */
function Services({ d, C, act, busy, role }:
  { d: Data; C: string; act: Function; busy: boolean; role: string }) {
  const can = ["owner", "manager"].includes(role);
  const [draft, setDraft] = useState({ name: "", price: "", minutes: "", description: "" });
  const [edits, setEdits] = useState<Record<string, string>>({});

  return (
    <>
      <h1 className="pf-h1">Services</h1>
      <p className="pf-lede">
        Your AI quotes these exactly. It never invents a price or a service that
        isn&apos;t here.
      </p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{role}</b>. Changing these needs owner or manager.
        </p>
      )}

      {can && (
        <div className="pf-panel">
          <div className="pf-schedrow">
            <input value={draft.name} onChange={e => setDraft(x => ({ ...x, name: e.target.value }))}
                   placeholder="Service name" />
            <input value={draft.price} onChange={e => setDraft(x => ({ ...x, price: e.target.value }))}
                   placeholder="Price" inputMode="decimal" style={{ maxWidth: 100 }} />
            <input value={draft.minutes} onChange={e => setDraft(x => ({ ...x, minutes: e.target.value }))}
                   placeholder="Mins" inputMode="numeric" style={{ maxWidth: 80 }} />
            <button className="pf-btn" style={{ background: C }}
              disabled={busy || !draft.name.trim()}
              onClick={async () => {
                const r = await act({ action: "save_item", payload: draft }, "Added. Your AI knows about it now.");
                if (r?.ok) setDraft({ name: "", price: "", minutes: "", description: "" });
              }}>Add</button>
          </div>
          <input value={draft.description}
                 onChange={e => setDraft(x => ({ ...x, description: e.target.value }))}
                 placeholder="Short description — optional" style={{ marginTop: 8 }} />
        </div>
      )}

      <div className="pf-list">
        {(d.items ?? []).map(it => {
          const dirty = edits[it.id] !== undefined;
          return (
            <div key={it.id} className="pf-row">
              <div className="pf-row-main">
                <div className="pf-row-title">{it.name}</div>
                <div className="pf-row-sub">
                  {it.description ?? "no description"}
                  {it.minutes ? ` · ${it.minutes} min` : ""}
                </div>
              </div>
              <div className="pf-priceedit">
                <span>{it.currency}</span>
                <input type="number" step="0.01" min="0" disabled={!can}
                  value={dirty ? edits[it.id] : (it.price ?? "")}
                  onChange={e => setEdits(x => ({ ...x, [it.id]: e.target.value }))}
                  style={{ borderBottomColor: dirty ? C : "#E8E8E8", color: dirty ? C : undefined }} />
                {dirty && (
                  <button className="pf-mini on" style={{ borderColor: C, color: C }}
                    onClick={async () => {
                      const r = await act({ action: "price",
                        payload: { id: it.id, price: Number(edits[it.id]) } },
                        `Saved. Quoted at ${it.currency} ${Number(edits[it.id]).toFixed(2)} from the next message.`);
                      if (r?.ok) setEdits(x => { const n = { ...x }; delete n[it.id]; return n; });
                    }}>Save</button>
                )}
              </div>
              {can && !dirty && (
                <button className="pf-mini"
                  onClick={() => act({ action: "remove_item", payload: { id: it.id } }, "Removed.")}>
                  Remove
                </button>
              )}
            </div>
          );
        })}
        {(d.items ?? []).length === 0 && <div className="pf-empty">Nothing listed yet.</div>}
      </div>
    </>
  );
}

/* ── Marketing ─────────────────────────────────────────────────────────── */
/**
 * What a datetime-local box holds, as a real moment. The box gives "09:00" with
 * no time zone and the database reads that as UTC, so a post for nine in the
 * morning in Kuala Lumpur was stored for five in the afternoon.
 */
function instant(local: string): string | null {
  const at = new Date(local);
  return local && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
}
const isPast = (local: string) => !!local && new Date(local).getTime() <= Date.now();

function Marketing({ d, C, act, busy, role, go }:
  { d: Data; C: string; act: Function; busy: boolean; role: string; go: (m: Mod) => void }) {
  const can = ["owner", "manager"].includes(role);
  const [body, setBody] = useState("");
  const [when, setWhen] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (p: string) =>
    setPicked(x => x.includes(p) ? x.filter(y => y !== p) : [...x, p]);

  return (
    <>
      <h1 className="pf-h1">Marketing</h1>
      <p className="pf-lede">Write once, schedule everywhere.</p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{role}</b>. Changing these needs owner or manager.
        </p>
      )}

      <h2 className="pf-h2">Your channels</h2>
      <div className="pf-channels">
        {(d.social ?? []).map(s => {
          const meta = PLATFORMS[s.platform] ?? { label: s.platform, glyph: "??" };
          return (
            <div key={s.id} className={`pf-chan ${s.status}`}>
              <span className="pf-chan-g">{meta.glyph}</span>
              <div>
                <div className="pf-chan-name">{meta.label}</div>
                <div className="pf-chan-st">
                  {s.status === "connected" ? (s.handle ?? "connected") : "not connected"}
                </div>
              </div>
              <button className="pf-chan-btn" style={{ borderColor: C, color: C }} onClick={() => go("connections")}>
                {s.status === "connected" ? "Manage" : "Connect"}
              </button>
            </div>
          );
        })}
      </div>
      <p className="pf-note">
        Connecting a channel needs approval from each platform — that&apos;s their
        process, not ours, and it takes a few weeks. Posts you write now are saved
        with their date, but nothing is published from here yet.
      </p>

      {can && <><h2 className="pf-h2">Write a post</h2>
      <div className="pf-panel">
        <textarea rows={4} value={body} onChange={e => setBody(e.target.value)}
          placeholder="Flu jabs are RM 85 this month. Walk in, or book through our page." />
        <div className="pf-picks">
          {Object.entries(PLATFORMS).map(([k, v]) => (
            <button key={k} onClick={() => toggle(k)}
              className={picked.includes(k) ? "on" : ""}
              style={picked.includes(k) ? { background: C, borderColor: C } : undefined}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="pf-schedrow">
          <label className="pf-inline">Schedule
            <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} />
          </label>
          <button className="pf-btn" style={{ background: C }}
            disabled={busy || !body.trim() || isPast(when)}
            onClick={async () => {
              const r = await act({ action: "save_post",
                payload: { body, platforms: picked, scheduled_at: instant(when) } },
                when ? "Scheduled." : "Saved as a draft.");
              if (r?.ok) { setBody(""); setWhen(""); setPicked([]); }
            }}>
            {when ? "Schedule" : "Save draft"}
          </button>
        </div>
        {isPast(when) && <span className="pf-sub">That time has already passed. Choose a later one.</span>}
      </div></>}

      <h2 className="pf-h2">Posts</h2>
      <div className="pf-list">
        {(d.posts ?? []).length === 0 && <div className="pf-empty">Nothing yet.</div>}
        {(d.posts ?? []).map(p => (
          <div key={p.id} className="pf-row">
            <div className="pf-row-main">
              <div className="pf-row-title pf-clip">{p.body}</div>
              <div className="pf-row-sub">
                {p.platforms.map(x => PLATFORMS[x]?.label ?? x).join(" · ") || "no channel"}
                {p.scheduled_at && ` · ${new Date(p.scheduled_at).toLocaleString("en-GB", {
                  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`}
              </div>
            </div>
            <span className={`pf-tag ${p.status}`}>{p.status}</span>
            {can && ["draft", "queued"].includes(p.status) && (
              <button className="pf-mini" disabled={busy}
                onClick={() => act({ action: "set_post_status", id: p.id, status: "cancelled" }, "Cancelled.")}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* ── Finance ───────────────────────────────────────────────────────────── */
function Finance({ d, C, act, busy }: { d: Data; C: string; act: Function; busy: boolean }) {
  const f = d.finance!;
  return (
    <>
      <h1 className="pf-h1">Finance</h1>
      <p className="pf-lede">Invoices come straight off your bookings, so the figures are real.</p>

      <div className="pf-cards">
        <div className="pf-card static">
          <div className="pf-card-label">Paid</div>
          <div className="pf-card-value" style={{ color: C }}><em>RM</em>{money(f.paid)}</div>
        </div>
        <div className="pf-card static">
          <div className="pf-card-label">Outstanding</div>
          <div className="pf-card-value" style={{ color: "#D93A2B" }}><em>RM</em>{money(f.unpaid)}</div>
        </div>
        <div className="pf-card static">
          <div className="pf-card-label">Invoices</div>
          <div className="pf-card-value">{f.count}</div>
        </div>
      </div>

      <h2 className="pf-h2">Invoices</h2>
      <div className="pf-list">
        {(d.invoices ?? []).length === 0 && (
          <div className="pf-empty">
            No invoices yet. Confirm a booking and raise one from there.
          </div>
        )}
        {(d.invoices ?? []).map(i => (
          <div key={i.id} className="pf-row">
            <span className="pf-inv">{i.number}</span>
            <div className="pf-row-main">
              <div className="pf-row-title">{i.customer}</div>
              <div className="pf-row-sub">{i.issued_on}</div>
            </div>
            <div className="pf-amt">{i.currency} {Number(i.amount).toFixed(2)}</div>
            {i.status === "unpaid" ? (
              <button className="pf-mini on" style={{ borderColor: C, color: C }} disabled={busy}
                onClick={() => act({ action: "invoice_status", id: i.id, status: "paid" }, "Marked paid.")}>
                Mark paid
              </button>
            ) : <span className={`pf-tag ${i.status}`}>{i.status}</span>}
          </div>
        ))}
      </div>
    </>
  );
}

/* ── Team ──────────────────────────────────────────────────────────────── */
function StaffRow({ s, C, act, busy, can, you, roles }:
  { s: Staff; C: string; act: Function; busy: boolean; can: boolean; you: boolean; roles: string[] }) {
  // Asked in the row rather than in a browser dialog: on a phone the name being
  // removed stays in view above the button.
  const [asking, setAsking] = useState(false);
  const gone = s.status !== "active";
  const set = (payload: Record<string, string>, ok: string) =>
    act({ action: "set_staff", payload: { id: s.id, ...payload } }, ok);
  return (
    <div className="pf-row">
      <span className="pf-avatar" style={{ background: C }}>{s.name.charAt(0)}</span>
      <div className="pf-row-main">
        <div className="pf-row-title">{s.name}{you ? " (you)" : ""}</div>
        <div className="pf-row-sub">{s.email ?? "no email"}</div>
      </div>
      {!gone && s.access_code && <code className="pf-key">{s.access_code}</code>}
      {(!can || gone) && <span className="pf-tag role">{s.role}</span>}
      {can && gone && (
        <div className="pf-staffacts">
          <button className="pf-mini" disabled={busy}
            onClick={() => set({ status: "active" }, `${s.name} can sign in again.`)}>
            Give access back
          </button>
        </div>
      )}
      {can && !gone && !asking && (
        <div className="pf-staffacts">
          <select aria-label={`Role for ${s.name}`} value={s.role} disabled={busy}
            onChange={e => set({ role: e.target.value }, `${s.name} is now ${e.target.value}.`)}>
            {roles.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <button className="pf-mini" disabled={busy} onClick={() => setAsking(true)}>Remove</button>
        </div>
      )}
      {can && !gone && asking && (
        <div className="pf-staffask">
          <span>Remove {s.name}? They are signed out and their key stops working.</span>
          <div className="pf-staffacts">
            <button className="pf-mini danger" disabled={busy}
              onClick={async () => {
                await set({ status: "suspended" }, `${s.name} can't sign in any more.`);
                setAsking(false);
              }}>Yes, remove</button>
            <button className="pf-mini" disabled={busy} onClick={() => setAsking(false)}>Keep</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Team({ d, C, act, busy, role: mine, slug }:
  { d: Data; C: string; act: Function; busy: boolean; role: string; slug: string }) {
  const can = mine === "owner";
  const team = d.team ?? [];
  const removed = team.filter(s => s.status !== "active");
  // Your own row has no buttons. If this does not load they show, and the
  // server refuses.
  const [you, setYou] = useState<string[]>([]);
  useEffect(() => {
    fetch(`/api/dashboard?slug=${encodeURIComponent(slug)}&me=1`)
      .then(r => r.json()).then(j => { if (j?.ok) setYou(j.you ?? []); }).catch(() => {});
  }, [slug]);
  const [name, setName] = useState("");
  const [role, setRole] = useState("staff");
  const [rName, setRName] = useState("");
  const [rTitle, setRTitle] = useState("");
  const [rBio, setRBio] = useState("");
  const ROLES = [
    ["owner", "Everything, including billing and team"],
    ["manager", "Prices, marketing, finance, bookings"],
    ["staff", "Chats and bookings"],
    ["viewer", "Read only"],
  ];
  return (
    <>
      <h1 className="pf-h1">Team</h1>
      <p className="pf-lede">
        Two different things here. Who customers get booked with, and who can
        sign in to this dashboard.
      </p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{mine}</b>. Only an owner can change this.
        </p>
      )}

      <h2 className="pf-h2">Who takes appointments</h2>
      <p className="pf-sub" style={{ marginTop: -6, marginBottom: 14 }}>
        Add everyone who sees customers. Bookings are spread across them, so two
        people can be booked at the same time without clashing. Your AI knows
        who they are and what they do.
      </p>

      {can && <div className="pf-panel">
        <div className="pf-schedrow">
          <input value={rName} onChange={e => setRName(e.target.value)} placeholder="Dr Lim" />
          <input value={rTitle} onChange={e => setRTitle(e.target.value)}
                 placeholder="Family physician" />
          <button className="pf-btn" style={{ background: C }} disabled={busy || !rName.trim()}
            onClick={async () => {
              const r = await act({ action: "save_resource",
                payload: { name: rName, title: rTitle, bio: rBio } },
                "Added. Bookings can go to them now.");
              if (r?.ok) { setRName(""); setRTitle(""); setRBio(""); }
            }}>Add</button>
        </div>
        <input value={rBio} onChange={e => setRBio(e.target.value)} style={{ marginTop: 8 }}
               placeholder="One line your AI can tell customers — optional" />
      </div>}

      <div className="pf-list" style={{ marginBottom: 8 }}>
        {(d.resources ?? []).length === 0 && (
          <div className="pf-empty">
            Nobody added. Right now only one appointment can be held per time slot.
          </div>
        )}
        {(d.resources ?? []).map(r => (
          <div key={r.id} className="pf-row">
            <span className="pf-avatar" style={{ background: C }}>{r.name.charAt(0)}</span>
            <div className="pf-row-main">
              <div className="pf-row-title">{r.name}</div>
              <div className="pf-row-sub">{r.title ?? "no title"}{r.bio ? ` · ${r.bio}` : ""}</div>
            </div>
            <div className="pf-row-right">
              <div className="pf-num">{r.upcoming}</div>
              <div className="pf-row-sub">upcoming</div>
            </div>
            {can && <button className="pf-mini" disabled={busy}
              onClick={() => act({ action: "remove_resource", payload: { id: r.id } }, "Removed.")}>
              Remove
            </button>}
          </div>
        ))}
      </div>

      <h2 className="pf-h2">Who can sign in</h2>

      {can && <div className="pf-panel">
        <div className="pf-schedrow">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Their name" />
          <select value={role} onChange={e => setRole(e.target.value)}>
            {ROLES.map(([r]) => <option key={r} value={r}>{r}</option>)}
          </select>
          <button className="pf-btn" style={{ background: C }} disabled={busy || !name.trim()}
            onClick={async () => {
              const r = await act({ action: "add_staff", payload: { name, role } }, "Added. Give them their key.");
              if (r?.ok) setName("");
            }}>Add</button>
        </div>
        <div className="pf-roles">
          {ROLES.map(([r, what]) => (
            <div key={r}><b>{r}</b><span>{what}</span></div>
          ))}
        </div>
      </div>}

      <div className="pf-list">
        {team.length === removed.length && <div className="pf-empty">Nobody added yet.</div>}
        {team.filter(s => s.status === "active").map(s => (
          <StaffRow key={s.id} s={s} C={C} act={act} busy={busy} you={you.includes(s.id)}
                    can={can && !you.includes(s.id)} roles={ROLES.map(([r]) => r)} />
        ))}
      </div>

      {removed.length > 0 && (
        <>
          <h2 className="pf-h2">Removed</h2>
          <p className="pf-sub" style={{ marginTop: -6, marginBottom: 14 }}>
            They can&apos;t sign in. What they did stays in your records.
          </p>
          <div className="pf-list">
            {removed.map(s => (
              <StaffRow key={s.id} s={s} C={C} act={act} busy={busy} can={can} you={false} roles={ROLES.map(([r]) => r)} />
            ))}
          </div>
        </>
      )}
    </>
  );
}


/* ── Knowledge ─────────────────────────────────────────────────────────── */
function Knowledge({ d, C, act, busy, role, slug, reload }:
  { d: Data; C: string; act: Function; busy: boolean; role: string;
    slug: string; reload: () => void }) {
  const can = role === "owner";
  const b = d.budget;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [up, setUp] = useState<{ name: string; state: string; detail?: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Which agent new knowledge belongs to. Default to the customer-facing
  // receptionist, because most of what a business adds (a price list, an FAQ)
  // is for customers; a staff handbook is re-pointed at the HR agent, and
  // "Everyone" (empty) shares it with every assistant.
  const agents = d.agents ?? [];
  const [target, setTarget] = useState<string>(
    (agents.find(a => a.audience === "public" && a.is_primary)
      ?? agents.find(a => a.audience === "public")
      ?? agents[0])?.slug ?? "");
  const nameFor = (s: string | null) =>
    s ? (agents.find(a => a.slug === s)?.name ?? s) : "Everyone";

  async function upload(file: File) {
    setUp({ name: file.name, state: "reading" });
    const fd = new FormData();
    fd.append("slug", slug);
    fd.append("file", file);
    fd.append("agent", target);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const r = await res.json();
      if (r.ok) {
        setUp({ name: file.name, state: "done",
                detail: `${r.chunks} section${r.chunks === 1 ? "" : "s"}, ${r.words} words` });
        reload();
        setTimeout(() => setUp(null), 6000);
      } else {
        setUp({ name: file.name, state: "failed",
                detail: r.detail ?? String(r.reason ?? "").replace(/_/g, " ") });
      }
    } catch {
      setUp({ name: file.name, state: "failed", detail: "Upload didn't complete." });
    }
  }

  return (
    <>
      <h1 className="pf-h1">Knowledge</h1>
      <p className="pf-lede">
        Everything your AI should know that isn&apos;t a price. Upload what you
        already have, or type it in. It reads all of this before every reply.
      </p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{role}</b>. Only an owner can change this.
        </p>
      )}

      {can && agents.length > 0 && (
        <label className="pf-kb-target">
          <span>Who is this for?</span>
          <select value={target} onChange={e => setTarget(e.target.value)}>
            {agents.map(a => (
              <option key={a.slug} value={a.slug}>
                {a.name} — {a.audience === "internal" ? "staff only" : "customers"}
              </option>
            ))}
            <option value="">Everyone (all assistants)</option>
          </select>
          <small>
            {target === ""
              ? "Shared with every assistant, including the one customers talk to."
              : agents.find(a => a.slug === target)?.audience === "internal"
                ? "Only this staff assistant sees it — customers never will."
                : "This assistant uses it when answering customers."}
          </small>
        </label>
      )}

      {can && (
        <>
          <h2 className="pf-h2">Upload a document</h2>
          <div className="pf-drop"
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) upload(f);
            }}
            onClick={() => fileRef.current?.click()}>
            <input ref={fileRef} type="file" hidden
              accept=".pdf,.docx,.txt,.md,.csv"
              onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
            <div className="pf-drop-in">
              <div className="pf-drop-icon" style={{ background: C }}>↑</div>
              <div>
                <div className="pf-row-title">Drop a file, or click to choose</div>
                <div className="pf-row-sub">
                  PDF, Word, or plain text · up to 8 MB · your policy sheet, FAQ, price list
                </div>
              </div>
            </div>
          </div>

          {up && (
            <div className={`pf-upstat ${up.state}`}>
              <b>{up.name}</b>
              {up.state === "reading" && <span> — reading…</span>}
              {up.state === "done" && <span> — added, {up.detail}</span>}
              {up.state === "failed" && <span> — {up.detail}</span>}
            </div>
          )}
        </>
      )}

      {(d.documents ?? []).length > 0 && (
        <>
          <h2 className="pf-h2">Documents</h2>
          <div className="pf-list">
            {(d.documents ?? []).map(doc => (
              <div key={doc.id} className="pf-row">
                <span className="pf-doc" style={{ borderColor: C, color: C }}>
                  {(doc.filename.split(".").pop() ?? "?").slice(0, 4).toUpperCase()}
                </span>
                <div className="pf-row-main">
                  <div className="pf-row-title">{doc.filename}</div>
                  <div className="pf-row-sub">
                    {doc.chunks} section{doc.chunks === 1 ? "" : "s"} · {doc.words} words
                    {doc.pages ? ` · ${doc.pages} pages` : ""}
                  </div>
                </div>
                {can && (
                  <button className="pf-mini"
                    onClick={() => act({ action: "remove_document", payload: { id: doc.id } },
                      "Removed, along with everything it taught your AI.")}>
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {can && (
        <>
          <h2 className="pf-h2">Or type something in</h2>
          <div className="pf-panel">
            <label>Title
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Parking" />
            </label>
            <label>What should it know?
              <textarea rows={4} value={body} onChange={e => setBody(e.target.value)}
                placeholder={"Free parking behind the building. Enter from Jalan SS15/4.\nSpaces are limited after 10am."} />
            </label>
            <button className="pf-btn" style={{ background: C }} disabled={busy || !body.trim()}
              onClick={async () => {
                const r = await act({ action: "save_knowledge", payload: { title, body, agent_slug: target } },
                  "Saved. Your AI knows this from the next message.");
                if (r?.ok) { setTitle(""); setBody(""); }
              }}>{busy ? "Saving…" : "Add"}</button>
          </div>
        </>
      )}

      {b && b.entries > 0 && (
        <div className={`pf-budget ${b.state}`}>
          <div className="pf-budget-top">
            <span>{b.entries} entries · {b.words} words</span>
            {b.cost_per_message_usd != null &&
              <span className="pf-mono">${b.cost_per_message_usd.toFixed(5)} per message</span>}
          </div>
          <div className="pf-budget-bar">
            <div style={{ width: `${Math.min(100, (b.words / 6000) * 100)}%`,
                          background: b.state === "heavy" ? "#D93A2B" : C }} />
          </div>
          <p>{b.advice}</p>
        </div>
      )}

      <h2 className="pf-h2">Typed entries</h2>
      <div className="pf-list">
        {(d.knowledge ?? []).filter(k => !(d.documents ?? []).some(doc =>
            k.title.startsWith(doc.filename))).length === 0 && (
          <div className="pf-empty">Nothing typed in yet.</div>
        )}
        {(d.knowledge ?? []).map(k => (
          <div key={k.id} className="pf-row">
            <div className="pf-row-main">
              <div className="pf-row-title">
                {k.title}
                <span className="pf-kb-scope">for {nameFor(k.agent_slug)}</span>
              </div>
              <div className="pf-row-sub pf-clip">{k.body}</div>
            </div>
            {can && (
              <button className="pf-mini"
                onClick={() => act({ action: "remove_knowledge", payload: { id: k.id } }, "Removed.")}>
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* ── Billing ───────────────────────────────────────────────────────────── */
function Billing({ d, C, slug }: { d: Data; C: string; slug: string }) {
  const bill = d.billing;
  const sub = bill?.subscription;
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  const daysLeft = sub?.trial_ends_at
    ? Math.max(0, Math.ceil((new Date(sub.trial_ends_at).getTime() - Date.now()) / 86400000))
    : null;

  async function subscribe(plan: string) {
    setBusy(plan); setMsg("");
    try {
      const r = await fetch("/api/billing", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, plan }),
      });
      const j = await r.json();
      if (j.ok && j.url) { window.location.href = j.url; return; }
      setMsg(j.reason === "not_configured"
        ? "Card payments aren't switched on yet on this deployment."
        : j.reason === "unauthorised" ? "You have been signed out. Sign in again to choose a plan."
        : j.reason === "not_allowed" ? "Only an owner or manager can choose a plan."
        : "Couldn't start checkout. Try again in a moment.");
    } catch { setMsg("Couldn't reach the payment provider."); }
    finally { setBusy(null); }
  }

  return (
    <>
      <h1 className="pf-h1">Billing</h1>
      <p className="pf-lede">
        {sub?.status === "trialing" && daysLeft !== null
          ? `You're on the free trial — ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left.`
          : `You're on the ${sub?.plan ?? "trial"} plan.`}
      </p>

      <div className="pf-plans">
        {(bill?.plans ?? []).map(p => {
          const current = sub?.plan === p.code;
          return (
            <div key={p.code} className={`pf-plan ${current ? "cur" : ""}`}
                 style={current ? { borderColor: C } : undefined}>
              {current && <span className="pf-plan-badge">Current</span>}
              <div className="pf-plan-name">{p.label}</div>
              <div className="pf-plan-cost" style={{ color: C }}>
                {p.amount > 0 ? <><em>{p.currency}</em>{p.amount}<i>/mo</i></> : "Free"}
              </div>
              <ul>{p.features.map(f => <li key={f}>{f}</li>)}</ul>
              {!current && p.amount > 0 && (
                <button className="pf-btn" style={{ background: C, width: "100%", marginTop: 14 }}
                  disabled={busy === p.code} onClick={() => subscribe(p.code)}>
                  {busy === p.code ? "Opening…" : "Choose"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {msg && <p className="pf-note">{msg}</p>}
    </>
  );
}


/* ── Automations ───────────────────────────────────────────────────────── */
const AUTO_COPY: Record<string, { label: string; what: string; when: string }> = {
  booking_reminder: { label: "Appointment reminder",
    what: "Nudges customers before they're due in. The cheapest way to cut no-shows.",
    when: "hours before the appointment" },
  no_show_followup: { label: "Missed appointment",
    what: "Follows up when someone doesn't turn up, and offers to rebook.",
    when: "hours after they missed it" },
  win_back: { label: "Win back",
    what: "Reaches customers who haven't been in for a while.",
    when: "hours since their last visit" },
  review_request: { label: "Ask for a review",
    what: "Asks after a good visit, while it's fresh.",
    when: "hours after the appointment" },
};

const AUDIENCES: [string, string][] = [
  ["all", "Everyone"], ["recent", "Been in the last 90 days"],
  ["lapsed", "Not seen in 6 months"], ["no_show", "Missed an appointment"],
];

function Automations({ d, C, act, busy, role }:
  { d: Data; C: string; act: Function; busy: boolean; role: string }) {
  const can = ["owner", "manager"].includes(role);
  const [body, setBody] = useState("");
  const [aud, setAud] = useState("all");
  const [when, setWhen] = useState("");

  return (
    <>
      <h1 className="pf-h1">Automations</h1>
      <p className="pf-lede">
        Things that happen without anyone pressing anything. Reminders alone
        usually pay for the whole thing.
      </p>

      {!can && <p className="pf-note">Your role can see these but not change them.</p>}

      {(d.automations ?? []).map(a => {
        const meta = AUTO_COPY[a.kind] ?? { label: a.kind, what: "", when: "hours" };
        return (
          <div key={a.id} className={`pf-auto ${a.is_on ? "on" : ""}`}
               style={a.is_on ? { borderColor: C } : undefined}>
            <div className="pf-auto-head">
              <div>
                <div className="pf-row-title">{meta.label}</div>
                <div className="pf-row-sub">{meta.what}</div>
              </div>
              <label className="pf-switch">
                <input type="checkbox" checked={a.is_on} disabled={!can || busy}
                  onChange={e => act({ action: "set_automation",
                    payload: { kind: a.kind, is_on: e.target.checked } },
                    e.target.checked ? `${meta.label} is on.` : `${meta.label} is off.`)} />
                <span style={a.is_on ? { background: C } : undefined} />
              </label>
            </div>
            {a.is_on && (
              <div className="pf-auto-body">
                <div className="pf-auto-timing">
                  <input type="number" defaultValue={Math.abs(a.offset_hours ?? 24)}
                    disabled={!can}
                    onBlur={e => act({ action: "set_automation",
                      payload: { kind: a.kind,
                        offset_hours: a.kind === "booking_reminder"
                          ? -Math.abs(Number(e.target.value))
                          : Math.abs(Number(e.target.value)) } }, "Timing saved.")} />
                  <span>{meta.when}</span>
                </div>
                <textarea rows={2} defaultValue={a.body ?? ""} disabled={!can}
                  onBlur={e => act({ action: "set_automation",
                    payload: { kind: a.kind, body: e.target.value } }, "Message saved.")} />
                {a.sent_count > 0 && <span className="pf-sub">{a.sent_count} sent so far</span>}
              </div>
            )}
          </div>
        );
      })}

      <h2 className="pf-h2">Send a broadcast</h2>
      <div className="pf-panel">
        <p className="pf-sub" style={{ marginTop: 0 }}>
          A one-off message to a group of your customers. Use it for an offer,
          a closure, or a new service.
        </p>
        <textarea rows={3} value={body} onChange={e => setBody(e.target.value)}
          placeholder="Flu jabs are RM 85 this month. Book through our page or call us." />
        <div className="pf-chips">
          {AUDIENCES.map(([k, label]) => (
            <button key={k} onClick={() => setAud(k)} className={aud === k ? "on" : ""}
              style={aud === k ? { background: C, borderColor: C } : undefined}>{label}</button>
          ))}
        </div>
        <div className="pf-schedrow">
          <label className="pf-inline">Send at
            <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} />
          </label>
          <button className="pf-btn" style={{ background: C }}
            disabled={!can || busy || !body.trim() || isPast(when)}
            onClick={async () => {
              const r = await act({ action: "save_broadcast",
                payload: { body, audience: aud, scheduled_at: instant(when) } },
                when ? "Scheduled." : "Saved as a draft.");
              if (r?.ok) {
                setBody(""); setWhen("");
              }
            }}>{when ? "Schedule" : "Save draft"}</button>
        </div>
        {isPast(when) && <span className="pf-sub">That time has already passed. Choose a later one.</span>}
      </div>

      {(d.broadcasts ?? []).length > 0 && (
        <>
          <h2 className="pf-h2">Broadcasts</h2>
          <div className="pf-list">
            {(d.broadcasts ?? []).map(b => (
              <div key={b.id} className="pf-row">
                <div className="pf-row-main">
                  <div className="pf-row-title pf-clip">{b.body}</div>
                  <div className="pf-row-sub">
                    {AUDIENCES.find(([k]) => k === b.audience)?.[1] ?? b.audience}
                    {b.recipients != null && ` · ${b.recipients} people`}
                  </div>
                </div>
                <span className={`pf-tag ${b.status}`}>{b.status}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="pf-note">
        Sending runs on a schedule that isn&apos;t switched on yet — messages are
        queued and counted, not delivered. Email needs a verified sending domain
        first; WhatsApp needs a Business API number.
      </p>
    </>
  );
}


/* ── Insights ──────────────────────────────────────────────────────────── */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The days arrive as "29 Nov" and sorted as text, which puts 1 December before
 *  29 November. They carry no year; none is ahead of tomorrow. */
function inOrder<T extends { day: string }>(rows: T[]): T[] {
  const now = new Date();
  const at = (day: string) => {
    const [n, m] = day.split(" ");
    const t = new Date(now.getFullYear(), MONTHS.indexOf(m), Number(n)).getTime();
    return t > now.getTime() + 86_400_000 ? new Date(now.getFullYear() - 1, MONTHS.indexOf(m), Number(n)).getTime() : t;
  };
  return [...rows].sort((x, y) => at(x.day) - at(y.day));
}

function Insights({ d, C }: { d: Data; C: string }) {
  const a = d.analytics;
  // The database always answers with thirty days of zeros, so a new business saw
  // an empty chart instead of this sentence.
  if (!a?.ok || (a.summary.conversations === 0 && a.summary.bookings === 0)) return (<><h1 className="pf-h1">Insights</h1>
    <div className="pf-empty">Not enough yet. Come back after a few conversations.</div></>);

  const s = a.summary;
  const days = inOrder(a.by_day);
  const maxDay = Math.max(1, ...days.map(x => Math.max(x.conversations, x.bookings)));
  const maxHour = Math.max(1, ...a.by_hour.map(x => x.messages));
  const busiest = [...a.by_hour].sort((x, y) => y.messages - x.messages)[0];

  return (
    <>
      <h1 className="pf-h1">Insights</h1>
      <p className="pf-lede">The last {a.days} days.</p>

      <div className="pf-cards">
        <div className="pf-card static">
          <div className="pf-card-label">Conversations</div>
          <div className="pf-card-value" style={{ color: C }}>{s.conversations}</div>
        </div>
        <div className="pf-card static">
          <div className="pf-card-label">Turned into bookings</div>
          <div className="pf-card-value" style={{ color: C }}>{a.conversion}<em style={{ marginInlineStart: 3 }}>%</em></div>
        </div>
        <div className="pf-card static">
          <div className="pf-card-label">Handed to a human</div>
          <div className="pf-card-value">{s.escalations}</div>
          <div className="pf-card-sub">
            {s.conversations > 0
              ? `${Math.round(100 * s.escalations / s.conversations)}% of conversations`
              : ""}
          </div>
        </div>
        {s.cost != null && <div className="pf-card static">
          <div className="pf-card-label">AI cost</div>
          <div className="pf-card-value"><em>$</em>{Number(s.cost).toFixed(2)}</div>
          <div className="pf-card-sub">
            {s.bookings > 0 ? `$${(Number(s.cost) / s.bookings).toFixed(3)} per booking` : ""}
          </div>
        </div>}
      </div>

      <h2 className="pf-h2">Day by day</h2>
      <div className="pf-chart">
        {days.map(x => (
          <div key={x.day} className="pf-bar" title={`${x.day}: ${x.conversations} chats, ${x.bookings} booked`}>
            <div className="pf-bar-stack">
              <div className="pf-bar-fill" style={{
                height: `${(x.conversations / maxDay) * 100}%`,
                background: `color-mix(in oklab, ${C} 26%, transparent)` }} />
              <div className="pf-bar-fill on" style={{
                height: `${(x.bookings / maxDay) * 100}%`, background: C }} />
            </div>
          </div>
        ))}
      </div>
      <div className="pf-legend">
        <span><i style={{ background: `color-mix(in oklab, ${C} 26%, transparent)` }} />conversations</span>
        <span><i style={{ background: C }} />bookings</span>
      </div>

      {a.by_hour.length > 0 && (
        <>
          <h2 className="pf-h2">When people message you</h2>
          <div className="pf-chart hours">
            {Array.from({ length: 24 }, (_, h) => {
              const found = a.by_hour.find(x => x.hour === h);
              const n = found?.messages ?? 0;
              return (
                <div key={h} className="pf-bar" title={`${h}:00 — ${n} messages`}>
                  <div className="pf-bar-stack">
                    <div className="pf-bar-fill on" style={{
                      height: `${(n / maxHour) * 100}%`, background: C }} />
                  </div>
                  {h % 6 === 0 && <span className="pf-bar-label">{h}</span>}
                </div>
              );
            })}
          </div>
          {busiest && (
            <p className="pf-sub">
              Busiest around {busiest.hour}:00. Worth knowing when you&apos;re deciding
              who&apos;s on the desk.
            </p>
          )}
        </>
      )}

      {a.top_services.length > 0 && (
        <>
          <h2 className="pf-h2">Most booked</h2>
          <div className="pf-list">
            {a.top_services.map(x => (
              <div key={x.name} className="pf-row">
                <div className="pf-row-main"><div className="pf-row-title">{x.name}</div></div>
                <div className="pf-num">{x.n}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {a.escalation_reasons.length > 0 && (
        <>
          <h2 className="pf-h2">Why it handed over</h2>
          <div className="pf-list">
            {a.escalation_reasons.map(x => (
              <div key={x.reason} className="pf-row">
                <div className="pf-row-main">
                  <div className="pf-row-title">{x.reason.replace(/_/g, " ")}</div>
                </div>
                <div className="pf-num">{x.n}</div>
              </div>
            ))}
          </div>
          <p className="pf-sub">
            A reason showing up often is usually something to add to Knowledge.
          </p>
        </>
      )}
    </>
  );
}

/* ── Activity ──────────────────────────────────────────────────────────── */
function Activity({ d, C }: { d: Data; C: string }) {
  return (
    <>
      <h1 className="pf-h1">Activity</h1>
      <p className="pf-lede">
        Everything anyone has done here, including us. If Automology support
        opens your account, it shows up in this list like anyone else.
      </p>

      <div className="pf-list">
        {(d.audit ?? []).length === 0 && (
          <div className="pf-empty">Nothing recorded yet.</div>
        )}
        {(d.audit ?? []).map((a, i) => (
          <div key={i} className="pf-row">
            <span className="pf-avatar" style={{
              background: a.actor === "platform" ? "#D93A2B" : C, fontSize: 13,
            }}>{a.actor === "platform" ? "A" : a.actor.charAt(0).toUpperCase()}</span>
            <div className="pf-row-main">
              <div className="pf-row-title">
                {(t => t.charAt(0).toUpperCase() + t.slice(1))(a.action.replace(/_/g, " "))}
                {a.actor === "platform" && <span className="pf-tag internal">Automology</span>}
              </div>
              <div className="pf-row-sub">{a.actor}{a.actor_role && a.actor_role !== a.actor ? ` · ${a.actor_role}` : ""}</div>
            </div>
            <div className="pf-row-sub">
              {new Date(a.created_at).toLocaleString("en-GB", {
                day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}


/* ── Connections ───────────────────────────────────────────────────────── */
const PROVIDERS: { id: string; label: string; what: string; where: string }[] = [
  { id: "whatsapp", label: "WhatsApp Business",
    what: "Send reminders and confirmations on WhatsApp instead of email.",
    where: "Meta Business → WhatsApp → API Setup → permanent token" },
  { id: "google_calendar", label: "Google Calendar",
    what: "Bookings appear in the calendar your team already uses.",
    where: "Google Cloud Console → Credentials → OAuth client" },
  { id: "instagram", label: "Instagram",
    what: "Publish the posts you schedule here.",
    where: "Meta Business → Instagram → access token" },
  { id: "facebook", label: "Facebook",
    what: "Publish to your page.", where: "Meta Business → page access token" },
  { id: "tiktok", label: "TikTok",
    what: "Publish to TikTok.", where: "TikTok for Developers → app → access token" },
  { id: "google_business", label: "Google Business Profile",
    what: "Keep your hours and replies in sync with Google.",
    where: "Google Cloud Console → Business Profile API" },
  { id: "smtp", label: "Your own email sender",
    what: "Send from your own address rather than ours.",
    where: "Your email provider → SMTP credentials" },
];

function Connections({ d, C, act, busy, role, slug }:
  { d: Data; C: string; act: Function; busy: boolean; role: string; slug: string }) {
  const can = role === "owner";
  const have = new Map((d.credentials ?? []).map(c => [c.provider, c]));
  const [open, setOpen] = useState<string | null>(null);
  const [secret, setSecret] = useState("");

  return (
    <>
      <h1 className="pf-h1">Connections</h1>
      <p className="pf-lede">
        Plug in your own accounts. Your keys stay on your business — we never
        show them again once saved, and nothing is shared with other businesses.
      </p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{role}</b>, which can view these but not change
          them. An owner key can.
        </p>
      )}

      <MessagingChannels slug={slug} C={C} role={role} />

      <h2 className="pf-h2">Keys</h2>
      <div className="pf-list">
        {PROVIDERS.map(p => {
          const c = have.get(p.id);
          const isOpen = open === p.id;
          return (
            <div key={p.id} className="pf-conn">
              <div className="pf-conn-head">
                <div className="pf-row-main">
                  <div className="pf-row-title">
                    {p.label}
                    {c && <span className="pf-tag public">connected ····{c.hint}</span>}
                  </div>
                  <div className="pf-row-sub">{p.what}</div>
                </div>
                {can && (
                  <button className="pf-mini"
                    onClick={() => { setOpen(isOpen ? null : p.id); setSecret(""); }}>
                    {c ? "Replace" : "Connect"}
                  </button>
                )}
                {can && c && (
                  <button className="pf-mini"
                    onClick={() => act({ action: "remove_credential", payload: { provider: p.id } },
                      "Disconnected.")}>Remove</button>
                )}
              </div>

              {isOpen && can && (
                <div className="pf-conn-body">
                  <p className="pf-sub" style={{ marginTop: 0 }}>Where to find it: {p.where}</p>
                  <div className="pf-schedrow">
                    <input type="password" value={secret} autoFocus
                      onChange={e => setSecret(e.target.value)}
                      placeholder="Paste your key or token" />
                    <button className="pf-btn" style={{ background: C }}
                      disabled={busy || !secret.trim()}
                      onClick={async () => {
                        const r = await act({ action: "save_credential",
                          payload: { provider: p.id, secret } },
                          `${p.label} connected.`);
                        if (r?.ok) { setOpen(null); setSecret(""); }
                      }}>Save</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="pf-note">
        Saving a key stores it — it doesn&apos;t switch the channel on yet. Sending
        through WhatsApp and publishing to social still need the delivery side
        built, and each platform has its own approval process before they let
        anyone post through an API.
      </p>
    </>
  );
}

/* ── Messaging channels ────────────────────────────────────────────────── */
// Live channels, as opposed to the stored keys below: these go through
// /api/channels, which checks the credentials with the platform before saving.
// Tokens and secrets are never sent back to the browser.
type Conn = { id: string; provider: string; phone_display: string | null;
              status: string; token_set: boolean;
              webhook?: { callback_url: string; verify_token: string | null } };

const CHANNEL_ERRORS: Record<string, Record<string, string>> = {
  telegram: {
    bad_token: "That doesn't look like a bot token. It's the long line BotFather sends, with a colon in it.",
    token_rejected_by_telegram: "Telegram didn't accept that token. Check it, or make a new one with /token in BotFather.",
    number_in_use: "That bot is already connected to another business.",
    not_configured: "Telegram isn't switched on for the platform yet (the server key is missing).",
    webhook_rejected_by_telegram: "Telegram refused our webhook address. Try again in a minute.",
  },
  whatsapp: {
    missing_fields: "Fill in the phone number ID, the access token and the app secret.",
    bad_phone_number_id: "The phone number ID is a long number from WhatsApp → API Setup, not the phone number itself.",
    bad_token: "That doesn't look like a Meta access token.",
    bad_app_secret: "The app secret is 32 letters and numbers, from App settings → Basic.",
    bad_waba_id: "The WhatsApp Business Account ID should be a long number.",
    rejected_by_meta: "Meta didn't accept that token for this number. Check both, and that the token hasn't expired.",
    subscribe_rejected_by_meta: "Meta wouldn't link your app to that WhatsApp Business Account. Check the ID, or leave it empty.",
    number_in_use: "That number is already connected to another business.",
  },
};
/** 4,380 rather than 4380.00: sen only when there are any. */
function money(n: number): string {
  return n.toLocaleString("en-MY", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

const COMMON_ERRORS: Record<string, string> = {
  not_allowed: "Only an owner or manager can connect a channel.",
};

function MessagingChannels({ slug, C, role }: { slug: string; C: string; role: string }) {
  const can = role === "owner" || role === "manager";
  const [conns, setConns] = useState<Conn[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/channels?slug=${encodeURIComponent(slug)}`);
    const d = await r.json().catch(() => null);
    setConns(d?.ok ? d.connections : []);
  }, [slug]);
  useEffect(() => { load(); }, [load]);

  const of = (p: string) => (conns ?? []).filter(c => c.provider === p);
  const set = (k: string) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));
  const toggle = (p: string) => { setOpen(open === p ? null : p); setF({}); setMsg(null); };

  async function connect(provider: string, body: Record<string, string>) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/channels", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, provider, ...body }),
      });
      const d = await r.json().catch(() => null);
      if (d?.ok) {
        setOpen(null); setF({});
        setMsg(provider === "whatsapp"
          ? "WhatsApp saved. One step left: paste the callback URL and verify token below into your Meta app."
          : "Telegram connected.");
        await load();
      } else {
        setMsg(CHANNEL_ERRORS[provider]?.[d?.reason] ?? COMMON_ERRORS[d?.reason]
          ?? "Couldn't connect just now. Try again in a minute.");
      }
    } finally { setBusy(false); }
  }

  const tags = (p: string) => of(p).map(c => (
    <span key={c.id} className="pf-tag public">{c.phone_display ?? "connected"}</span>
  ));

  return (
    <>
      <h2 className="pf-h2">Messaging channels</h2>
      <div className="pf-list">
        <div className="pf-conn">
          <div className="pf-conn-head">
            <div className="pf-row-main">
              <div className="pf-row-title">Telegram {tags("telegram")}</div>
              <div className="pf-row-sub">
                Customers message your bot on Telegram and your agent answers, the
                same as on your page.
              </div>
            </div>
            {can && (
              <button className="pf-mini" onClick={() => toggle("telegram")}>
                {of("telegram").length ? "Replace" : "Connect"}
              </button>
            )}
          </div>
          {open === "telegram" && can && (
            <div className="pf-conn-body">
              <p className="pf-sub" style={{ marginTop: 0 }}>
                In Telegram, message @BotFather, send /newbot, choose a name, and paste
                the token it gives you here.
              </p>
              <div className="pf-schedrow">
                <input type="password" value={f.bot_token ?? ""} autoFocus maxLength={100}
                  onChange={set("bot_token")} placeholder="123456789:AA..." />
                <button className="pf-btn" style={{ background: C }}
                  disabled={busy || !(f.bot_token ?? "").trim()}
                  onClick={() => connect("telegram", { bot_token: (f.bot_token ?? "").trim() })}>
                  {busy ? "Connecting..." : "Connect"}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="pf-conn">
          <div className="pf-conn-head">
            <div className="pf-row-main">
              <div className="pf-row-title">WhatsApp {tags("whatsapp")}</div>
              <div className="pf-row-sub">
                Customers message your WhatsApp Business number and your agent answers.
              </div>
            </div>
            {can && (
              <button className="pf-mini" onClick={() => toggle("whatsapp")}>
                {of("whatsapp").length ? "Replace" : "Connect"}
              </button>
            )}
          </div>
          {open === "whatsapp" && can && (
            <div className="pf-conn-body">
              <p className="pf-sub" style={{ marginTop: 0 }}>
                In developers.facebook.com, open your app (add the WhatsApp product if it
                isn&apos;t there). Phone number ID and Business Account ID are on
                WhatsApp → API Setup. Use a permanent token from Business Settings →
                System users; the one on API Setup expires after a day. The app secret is
                on App settings → Basic.
              </p>
              <div className="pf-schedrow">
                <input value={f.phone_number_id ?? ""} autoFocus maxLength={32}
                  onChange={set("phone_number_id")} placeholder="Phone number ID" />
                <input value={f.waba_id ?? ""} maxLength={32}
                  onChange={set("waba_id")} placeholder="Business Account ID (optional)" />
              </div>
              <div className="pf-schedrow">
                <input type="password" value={f.send_token ?? ""} maxLength={1024}
                  onChange={set("send_token")} placeholder="Permanent access token" />
                <input type="password" value={f.app_secret ?? ""} maxLength={64}
                  onChange={set("app_secret")} placeholder="App secret" />
              </div>
              <div className="pf-schedrow">
                <button className="pf-btn" style={{ background: C }}
                  disabled={busy || !(f.phone_number_id ?? "").trim()
                    || !(f.send_token ?? "").trim() || !(f.app_secret ?? "").trim()}
                  onClick={() => connect("whatsapp", {
                    phone_number_id: (f.phone_number_id ?? "").trim(),
                    waba_id: (f.waba_id ?? "").trim(),
                    send_token: (f.send_token ?? "").trim(),
                    app_secret: (f.app_secret ?? "").trim(),
                  })}>
                  {busy ? "Checking with Meta..." : "Connect"}
                </button>
              </div>
            </div>
          )}
          {can && of("whatsapp").map(c => c.webhook && (
            <div key={c.id} className="pf-conn-body">
              <p className="pf-sub" style={{ marginTop: 0 }}>
                In your Meta app: WhatsApp → Configuration → Webhook → Edit. Paste these,
                verify, then subscribe to the <b>messages</b> field.
              </p>
              <div className="pf-row-sub">Callback URL</div>
              <input readOnly value={c.webhook.callback_url}
                onFocus={e => e.currentTarget.select()} style={{ width: "100%" }} />
              <div className="pf-row-sub" style={{ marginTop: 8 }}>Verify token</div>
              <input readOnly value={c.webhook.verify_token ?? "(server key missing)"}
                onFocus={e => e.currentTarget.select()} style={{ width: "100%" }} />
            </div>
          ))}
        </div>
      </div>
      {msg && <p className="pf-note">{msg}</p>}
    </>
  );
}

/* ── Settings ──────────────────────────────────────────────────────────── */
const DAYS: [string, string][] = [
  ["mon","Monday"],["tue","Tuesday"],["wed","Wednesday"],["thu","Thursday"],
  ["fri","Friday"],["sat","Saturday"],["sun","Sunday"],
];
// Same set as signup, so a business sees the colour it picked there.
const SWATCHES = brand.swatches;

function Settings({ d, C, slug, act, busy, role }:
  { d: Data; C: string; slug: string; act: Function; busy: boolean; role: string }) {
  const b = d.business!;
  const can = role === "owner";
  const url = typeof window !== "undefined" ? `${window.location.origin}/demo/${slug}` : "";

  const [f, setF] = useState({
    name: b.name, color: b.color, tagline: b.tagline ?? "", address: b.address ?? "",
    phone: b.phone ?? "", greeting: b.greeting ?? "", agent: d.agents?.[0]?.name ?? "",
    logo_url: b.logo_url ?? "",
  });
  const [sugg, setSugg] = useState<string[]>(b.suggestions ?? ["", "", ""]);
  const [dom, setDom] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const embedSnippet =
    `<script src="${origin}/api/embed?slug=${slug}" async></script>`;
  const [hours, setHours] = useState(b.hours ?? {});

  const set = (k: string, v: string) => setF(x => ({ ...x, [k]: v }));

  return (
    <>
      <h1 className="pf-h1">Settings</h1>
      <p className="pf-lede">This is your page. Change anything here and it updates live.</p>

      {!can && (
        <p className="pf-note">
          You&apos;re signed in as <b>{role}</b>, which can view these but not change
          them. An owner key can.
        </p>
      )}

      <h2 className="pf-h2">Your link</h2>
      <div className="pf-panel">
        <div className="pf-linkbox">
          <code>{url}</code>
          <CopyButton style={{ background: C }} text={url} />
        </div>
        <span className="pf-sub">Put this on your website, your Instagram bio, or send it to a customer.</span>
      </div>

      <h2 className="pf-h2">Your brand</h2>
      <div className="pf-panel">
        <label>Business name
          <input value={f.name} disabled={!can} onChange={e => set("name", e.target.value)} />
        </label>
        <label>Your AI&apos;s name
          <input value={f.agent} disabled={!can} onChange={e => set("agent", e.target.value)} />
        </label>
        <label>Brand colour
          <div className="pf-swatches">
            {SWATCHES.map(([c, colour]) => (
              <button key={c} disabled={!can} style={{ background: c }}
                className={c === f.color ? "on" : ""} onClick={() => set("color", c)} aria-label={colour} title={colour} />
            ))}
            <input type="color" value={f.color} disabled={!can}
                   onChange={e => set("color", e.target.value)} aria-label="Custom colour" />
          </div>
        </label>
        <label>Tagline
          <input value={f.tagline} disabled={!can} onChange={e => set("tagline", e.target.value)}
                 placeholder="A family clinic. Walk in, or book ahead." />
        </label>
        <label>First thing your AI says
          <input value={f.greeting} disabled={!can} onChange={e => set("greeting", e.target.value)}
                 placeholder="Hello! How can I help?" />
        </label>
        <label>Three suggested questions
          {sugg.slice(0, 3).map((q, i) => (
            <input key={i} value={q} disabled={!can} style={{ marginTop: 7 }}
              onChange={e => setSugg(x => x.map((y, j) => j === i ? e.target.value : y))} />
          ))}
        </label>
        <div className="pf-schedrow">
          <label className="pf-inline">Phone
            <input value={f.phone} disabled={!can} onChange={e => set("phone", e.target.value)} />
          </label>
          <label className="pf-inline">Address
            <input value={f.address} disabled={!can} onChange={e => set("address", e.target.value)} />
          </label>
        </div>
        {can && (
          <button className="pf-btn" style={{ background: C }} disabled={busy}
            onClick={() => act({ action: "branding",
              payload: { ...f, suggestions: sugg.filter(x => x.trim()) } },
              "Saved. Your page is updated.")}>
            {busy ? "Saving…" : "Save brand"}
          </button>
        )}
      </div>

      <h2 className="pf-h2">Opening hours</h2>
      <div className="pf-panel">
        {DAYS.map(([k, label]) => {
          const h = (hours as any)[k];
          return (
            <div key={k} className="pf-day">
              <label className="pf-toggle">
                <input type="checkbox" checked={!!h} disabled={!can}
                  onChange={e => setHours((x: any) => ({ ...x, [k]: e.target.checked ? ["09:00","18:00"] : null }))} />
                <span>{label}</span>
              </label>
              {h ? (
                <div className="pf-times">
                  <input type="time" value={h[0]} disabled={!can}
                    onChange={e => setHours((x: any) => ({ ...x, [k]: [e.target.value, h[1]] }))} />
                  <em>to</em>
                  <input type="time" value={h[1]} disabled={!can}
                    onChange={e => setHours((x: any) => ({ ...x, [k]: [h[0], e.target.value] }))} />
                </div>
              ) : <span className="pf-closed">Closed</span>}
            </div>
          );
        })}
        {can && (
          <button className="pf-btn" style={{ background: C, marginTop: 16 }} disabled={busy}
            onClick={() => act({ action: "hours", payload: { hours } },
              "Hours saved. Your AI quotes these now and won't book outside them.")}>
            Save hours
          </button>
        )}
        <span className="pf-sub">
          Your AI reads these. It refuses bookings outside them and tells customers when you next open.
        </span>
      </div>

      <h2 className="pf-h2">Put it on your website</h2>
      <div className="pf-panel">
        <p className="pf-sub" style={{ marginTop: 0 }}>
          Paste this one line before the closing &lt;/body&gt; tag of your site.
          A chat button appears in the corner of every page.
        </p>
        <pre className="pf-code">{embedSnippet}</pre>
        <CopyButton className="pf-btn" style={{ background: C }} text={embedSnippet} label="Copy the code" />
        <span className="pf-sub">
          Works on WordPress, Wix, Squarespace, Shopify — anywhere you can add
          HTML. Send it to whoever looks after your website if that isn&apos;t you.
        </span>
      </div>

      <h2 className="pf-h2">Your own domain</h2>
      <div className="pf-panel">
        {(d.domains ?? []).map(dom => (
          <div key={dom.id} className="pf-domrow">
            <div>
              <div className="pf-row-title">
                {dom.hostname}
                <span className={`pf-tag ${dom.status === "live" ? "public" : "queued"}`}>
                  {dom.status === "live" ? "live" : "waiting for DNS"}
                </span>
              </div>
              {dom.status !== "live" && (
                <div className="pf-dns">
                  Add this record with your domain provider, then wait a few minutes:
                  <div className="pf-dnsrow">
                    <span>Type</span><code>CNAME</code>
                    <span>Name</span><code>{dom.hostname.split(".")[0]}</code>
                    <span>Value</span><code>cname.vercel-dns.com</code>
                  </div>
                </div>
              )}
            </div>
            {can && (
              <button className="pf-mini"
                onClick={() => act({ action: "remove_domain", payload: { id: dom.id } }, "Removed.")}>
                Remove
              </button>
            )}
          </div>
        ))}
        {can && (d.domains ?? []).length === 0 && (
          <>
            <div className="pf-domain">
              <input placeholder="chat.yourbusiness.com" value={dom}
                     onChange={e => setDom(e.target.value)} />
              <button className="pf-btn" style={{ background: C }} disabled={busy || !dom.trim()}
                onClick={async () => {
                  const r = await act({ action: "claim_domain", payload: { hostname: dom } },
                    "Claimed. Add the DNS record and it goes live within minutes.");
                  if (r?.ok) setDom("");
                }}>Claim</button>
            </div>
            <span className="pf-sub">
              Your customers see your domain, not ours. We handle the certificate.
            </span>
          </>
        )}
      </div>

      {b.access_code && <>
      <h2 className="pf-h2">Owner key</h2>
      <div className="pf-panel">
        <div className="pf-keyrow">
          <span>Owner key</span>
          <code className="pf-key">{b.access_code}</code>
        </div>
        <span className="pf-sub">
          Keep this private — anyone with it can change your prices. Give staff their own
          keys in Team rather than sharing this one.
        </span>
      </div>
      </>}
    </>
  );
}

/* ── Frame ─────────────────────────────────────────────────────────────── */
function Frame({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <div style={{ "--c": color ?? brand.color.accent } as React.CSSProperties}>
      {children}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

/** Line icons for the sidebar. Drawn on a 20px grid, 1.6 stroke, so they sit
 *  with the type rather than the emoji-like glyphs they replace. */
const ICON: Record<string, string> = {
  home: "M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z",
  agents: "M10 3.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM4 16.5c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5",
  services: "M4 4h12v12H4zM4 8h12M8 8v8",
  knowledge: "M4 4.5h4.5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 0-1.5-1.5H4zM16 4.5h-4.5A1.5 1.5 0 0 0 10 6v10a1.5 1.5 0 0 1 1.5-1.5H16z",
  marketing: "M4 8v4h3l5 3.5v-11L7 8zM15 7.5a3.5 3.5 0 0 1 0 5",
  automations: "M15.5 7A6 6 0 0 0 4.5 8M4.5 13a6 6 0 0 0 11-1M15.5 3.5V7H12M4.5 16.5V13H8",
  finance: "M3.5 6h13v9h-13zM3.5 9h13M6.5 12.5h3",
  insights: "M4 16V10M8 16V5M12 16v-7M16 16v-4",
  team: "M7.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 16c.4-2.6 2.2-4 4.5-4s4.1 1.4 4.5 4M13 5a2.3 2.3 0 0 1 0 4.5M14.5 12c1.4.4 2.3 1.7 2.5 4",
  connections: "M8 12a3 3 0 0 0 4.2.3l2.3-2.3a3 3 0 0 0-4.2-4.2L9.5 6.6M12 8a3 3 0 0 0-4.2-.3L5.5 10a3 3 0 0 0 4.2 4.2l.8-.8",
  settings: "M10 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4",
  billing: "M5 3.5h10v13l-2-1.3-1.5 1.3-1.5-1.3-1.5 1.3-1.5-1.3-2 1.3zM7.5 7.5h5M7.5 10.5h5",
  activity: "M3 10h3l2-5 4 10 2-5h3",
  room: "M3.5 4.5h13v9H9l-3.5 3v-3h-2zM7 9h.01M10 9h.01M13 9h.01",
};

function NavIcon({ id }: { id: string }) {
  return (
    <svg className="pf-ico" viewBox="0 0 20 20" aria-hidden>
      <path d={ICON[id] ?? ICON.home} />
    </svg>
  );
}

const CSS = `
html, body { margin: 0; background: #fff; }
.pf-quiet { min-height: 100vh; display: flex; align-items: center; justify-content: center; gap: 6px; }
.pf-quiet i { width: 8px; height: 8px; border-radius: 50%; background: #767676; animation: pfBob 1.1s infinite; }
.pf-quiet i:nth-child(2) { animation-delay: .15s; } .pf-quiet i:nth-child(3) { animation-delay: .3s; }

.pf {
  --ink: #0B0B0B; --mut: #575757; --fade: #767676; --line: #E8E8E8; --wash: #F5F5F5; --b: #0B0B0B; --tint: #EFEFEF;
  --ok: #137A3D; --ok-bg: #E6F7EC; --bad: #D93A2B; --bad-bg: #FDECEA; --warn: #8A5A00; --warn-bg: #FFF4DC;
  --ease: cubic-bezier(.22,1,.36,1); --spring: cubic-bezier(.34,1.35,.64,1);
  display: grid; grid-template-columns: 1fr; min-height: 100vh; align-content: start; color: var(--ink);
  font-family: "Outfit", "Alexandria", system-ui, -apple-system, sans-serif;
}
@media (min-width: 860px) { .pf { grid-template-columns: 256px 1fr; align-content: stretch; } }

/* sidebar */
.pf-side {
  background: var(--wash); border-inline-end: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px;
  padding: 18px 12px; position: sticky; top: 0; height: 100vh; overflow-y: auto;
}
@media (max-width: 859px) { .pf-side { position: static; height: auto; border-inline-end: 0; border-bottom: 1px solid var(--line); } }
.pf-biz { display: flex; align-items: center; gap: 11px; padding: 6px 8px 14px; border-bottom: 1px solid var(--line); }
.pf-mark { width: 42px; height: 42px; border-radius: 13px; display: grid; place-items: center; font-size: 17px; font-weight: 650; flex: none; box-shadow: inset 0 0 0 1px rgba(0,0,0,.06); }
.pf-bizname { font-weight: 650; font-size: 16px; letter-spacing: -.025em; line-height: 1.15; }
/* Not .pf-plan: that is the Billing plan card, defined later, and it won. */
.pf-biz-plan { font-size: 14px; color: var(--mut); margin-top: 2px; }
/* Only the first letter: capitalize made it "Trial Plan · Signed In As Owner". */
.pf-biz-plan::first-letter { text-transform: uppercase; }
.pf-nav { display: flex; flex-direction: column; gap: 1px; }
@media (max-width: 859px) {
  /* The rail stays under the thumb while the page scrolls. */
  .pf-side { padding: 14px 0 0; gap: 10px; display: contents; }
  .pf-biz { padding: 14px 18px; background: #fff; }
  .pf-nav { position: sticky; top: 0; z-index: 20; flex-direction: row; gap: 4px; overflow-x: auto; padding: 8px 14px; background: rgba(255,255,255,.94); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border-bottom: 1px solid var(--line); scrollbar-width: none; min-width: 0; }
  .pf-nav::-webkit-scrollbar { display: none; }
  .pf-side .pf-nav button { width: auto; flex: none; border-radius: 99px; height: 44px; padding: 0 16px; }
}
.pf-nav button {
  display: flex; align-items: center; gap: 11px; width: 100%; background: none; border: 0; height: 42px; padding: 0 12px;
  border-radius: 12px; font-size: 16px; font-weight: 500; cursor: pointer; font-family: inherit; color: var(--mut);
  text-align: start; white-space: nowrap; transition: background .2s, color .2s;
}
.pf-nav button:hover { background: rgba(0,0,0,.05); color: var(--ink); }
.pf-nav button.on { background: var(--ink); color: #fff; font-weight: 550; }
.pf-ico { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.pf-nav em { margin-inline-start: auto; font-size: 14px; font-weight: 500; font-style: normal; font-variant-numeric: tabular-nums; color: var(--fade); }
.pf-nav button.on em { color: rgba(255,255,255,.7); }
.pf-nav em.new { min-width: 22px; padding: 0 7px; border-radius: 99px; background: var(--bad); color: #fff; font-size: 13.5px; font-weight: 600; line-height: 22px; text-align: center; }
.pf-side-foot { margin-top: auto; display: flex; flex-direction: column; gap: 4px; padding-top: 14px; border-top: 1px solid var(--line); }
@media (max-width: 859px) { .pf-side-foot { order: 9; flex-direction: row; flex-wrap: wrap; align-items: center; margin: 0; padding: 14px 8px 92px; } }
.pf-side-foot a, .pf-side-foot button {
  font-size: 14.5px; font-weight: 550; color: var(--mut); text-decoration: none; background: none; border: 0; border-radius: 10px;
  padding: 9px 10px; cursor: pointer; font-family: inherit; text-align: start; transition: background .2s, color .2s;
}
.pf-side-foot a:hover, .pf-side-foot button:hover { background: rgba(0,0,0,.05); color: var(--ink); }

/* workspace */
.pf-work { min-width: 0; padding: clamp(18px, 3vw, 40px) clamp(16px, 4vw, 56px) 96px; max-width: 1120px; width: 100%; animation: pfIn .5s var(--ease) both; }
.pf-h1 { font-weight: 600; font-size: clamp(46px, 6vw, 76px); letter-spacing: -.04em; line-height: .95; margin: 0; }
.pf-hello {
  position: relative; overflow: hidden; margin-bottom: 14px; padding: clamp(24px, 3vw, 38px); min-height: 300px; border-radius: 28px;
  background: var(--c); color: var(--on); display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start;
}
.pf-hello-man { position: absolute; height: 230%; width: auto; top: -22%; inset-inline-end: -2%; color: var(--deep); }
.pf-hello > :not(.pf-hello-man) { position: relative; }
.pf-hello h1 { margin: 0 0 0 -.03em; font-size: clamp(50px, 7.2vw, 92px); font-weight: 600; letter-spacing: -.045em; line-height: .9; }
.pf-hello p { margin: 16px 0 24px; font-size: 19px; line-height: 1.35; }
.pf-hello p button { background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer; text-align: start; text-decoration: underline; text-underline-offset: 3px; }
.pf-hello-acts { display: flex; gap: 8px; flex-wrap: wrap; }
.pf-hello-acts a { height: 48px; display: inline-flex; align-items: center; padding: 0 22px; border-radius: 99px; background: var(--on); color: var(--c); font-size: 16px; font-weight: 600; text-decoration: none; transition: transform .45s var(--spring); }
.pf-hello-acts a.quiet { background: transparent; color: var(--on); box-shadow: inset 0 0 0 1.5px var(--on); }
.pf-hello-acts a:hover { transform: translateY(-2px); }
.pf-hello-acts a:focus-visible { outline-color: var(--on) !important; }
.pf-lede { font-size: 18px; color: var(--mut); margin: 12px 0 32px; line-height: 1.5; max-width: 56ch; }
.pf-h2 { font-size: 26px; font-weight: 600; letter-spacing: -.035em; line-height: 1.05; color: var(--ink); margin: 48px 0 16px; }
.pf-head-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
@media (max-width: 859px) { .pf-head-row { gap: 0; margin-bottom: 20px; } .pf-head-row .pf-lede { margin-bottom: 18px; } }
.pf-note { font-size: 15px; color: var(--warn); background: var(--warn-bg); border-radius: 12px; padding: 12px 14px; line-height: 1.5; margin: 12px 0 0; }
.pf-sub { font-size: 14.5px; color: var(--mut); display: block; margin-top: 8px; line-height: 1.5; }
.pf-empty { padding: 56px 24px; text-align: center; color: var(--mut); font-size: 16px; background: var(--wash); border-radius: 22px; }

/* cards: one strip divided by rules, not floating tiles */
.pf-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px; border: 1px solid var(--line); border-radius: 22px; overflow: hidden; background: var(--line); }
.pf-card {
  background: #fff; border: 0; padding: 20px 20px 22px; text-align: start; cursor: pointer;
  font-family: inherit; color: inherit; position: relative; transition: background .25s;
}
.pf-card:hover { background: var(--wash); }
.pf-card::after { content: "→"; position: absolute; top: 18px; inset-inline-end: 18px; color: var(--fade); opacity: 0; transform: translateX(-4px); transition: opacity .25s, transform .35s var(--spring); }
.pf-card:hover::after { opacity: 1; transform: none; }
.pf-card.static { cursor: default; }
.pf-card.static:hover { background: #fff; }
.pf-card.static::after { display: none; }
.pf-card-label { font-size:14.5px;font-weight:550; color: var(--mut); }
.pf-card-value { font-weight: 500; font-size: 52px; letter-spacing: -.04em; line-height: 1; margin-top: 14px; font-variant-numeric: tabular-nums; color: var(--ink) !important; }
.pf-card-value em { font-style: normal; font-size: 16px; font-weight: 600; color: var(--fade); letter-spacing: -.01em; margin-inline-end: 4px; }
@media (max-width: 859px) {
  .pf-card-value { font-size: 42px; }
  /* An odd one out takes the row, rather than leaving a grey hole beside it. */
  .pf-card:last-child:nth-child(odd) { grid-column: 1 / -1; }
}
.pf-card-sub { font-size: 14px; color: var(--mut); margin-top: 8px; }

/* rows: a ruled list */
.pf-list { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 22px; overflow: hidden; background: #fff; }
.pf-row { display: flex; align-items: center; gap: 14px; padding: 16px 18px; flex-wrap: wrap; border-bottom: 1px solid var(--line); transition: background .2s; }
.pf-row:last-child { border-bottom: 0; }
.pf-row:hover { background: #FAFAFA; }
.pf-lookedit { flex-basis: 100%; padding: 16px 0 6px; margin-top: 4px; border-top: 1px solid var(--line); animation: pfIn .4s var(--ease) both; }
.pf-avatar { width: 36px; height: 36px; border-radius: 11px; color: #fff; display: grid; place-items: center; font-weight: 650; font-size: 16px; flex: none; background: var(--ink) !important; }
.pf-row-main { flex: 1; min-width: 140px; }
.pf-row-title { font-size: 16px; font-weight: 620; letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pf-row-sub { font-size: 14px; color: var(--mut); margin-top: 2px; }
.pf-clip { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 46ch; }
.pf-row-right { text-align: end; }
.pf-num { font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.pf-link { font-size: 14px; font-weight: 600; text-decoration: none; display: block; margin-top: 2px; }
.pf-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.pf-amt { font-variant-numeric: tabular-nums; font-weight: 700; font-size: 16px; }
.pf-inv { font-size: 14.5px; color: var(--mut); }
.pf-key { font: 500 13px "Geist Mono", ui-monospace, monospace; background: var(--wash); padding: 5px 10px; border-radius: 8px; letter-spacing: .04em; }

.pf-tag { font-size:14.5px;font-weight:550; padding: 4px 8px; border-radius: 99px; background: var(--wash); color: var(--mut); }
.pf-tag.internal { background: var(--bad-bg); color: var(--bad); }
.pf-tag.public, .pf-tag.published, .pf-tag.paid { background: var(--ok-bg); color: var(--ok); }
.pf-tag.pri, .pf-tag.role { background: var(--tint); color: var(--b); }
.pf-tag.queued { background: var(--warn-bg); color: var(--warn); }

/* panels and forms */
.pf-panel { background: #fff; border: 1px solid var(--line); border-radius: 18px; padding: 22px; margin-bottom: 14px; animation: pfIn .4s var(--ease) both; }
.pf-panel label { display: block; font-size: 15px; font-weight: 600; margin-bottom: 16px; }
.pf-panel input, .pf-panel textarea, .pf-panel select {
  width: 100%; margin-top: 8px; border: 1px solid var(--line); border-radius: 12px; padding: 0 14px; height: 46px;
  font-size: 16px; font-family: inherit; color: var(--ink); background: #fff; transition: border-color .2s, box-shadow .2s;
}
.pf-panel select, .pf select {
  appearance: none; -webkit-appearance: none; padding-inline-end: 40px;
  background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' fill='none' stroke='%230B0B0B' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1.5 1.5 6 6l4.5-4.5'/%3E%3C/svg%3E") no-repeat right 15px center;
}
[dir=rtl] .pf select { background-position: left 15px center; }
.pf-panel textarea { resize: vertical; line-height: 1.5; padding: 12px 14px; height: auto; }
.pf-panel input:hover, .pf-panel textarea:hover, .pf-panel select:hover { border-color: #CCCCCC; }
.pf-panel input:focus, .pf-panel textarea:focus, .pf-panel select:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.pf-panel input[type=checkbox], .pf-panel input[type=color] { height: auto; }
.pf-chips, .pf-picks { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.pf-chips button, .pf-picks button {
  background: #fff; border: 1px solid var(--line); border-radius: 99px; padding: 8px 13px; font-size: 15px; font-weight: 550;
  cursor: pointer; font-family: inherit; color: var(--mut); transition: border-color .2s, color .2s;
}
.pf-chips button:hover, .pf-picks button:hover { border-color: var(--ink); color: var(--ink); }
.pf-chips button.on, .pf-picks button.on { color: #fff; }
.pf-hint { font-size: 15px; line-height: 1.5; border-radius: 12px; padding: 12px 14px; margin: 0 0 16px; }
.pf-hint.internal { background: var(--bad-bg); color: #9E2A1E; }
.pf-hint.public { background: var(--ok-bg); color: var(--ok); }
.pf-schedrow { display: flex; gap: 8px; align-items: flex-end; flex-wrap: wrap; margin-top: 12px; }
.pf-schedrow input, .pf-schedrow select { flex: 1; min-width: 130px; margin-top: 0; }
/* In a column, flex: 1 on the field means its height, which collapsed it. */
.pf-schedrow .pf-inline input, .pf-schedrow .pf-inline select { flex: none; width: 100%; min-width: 0; margin-top: 8px; }
.pf-inline { display: flex !important; flex-direction: column; margin: 0 !important; flex: 1; }
.pf-btn {
  height: 44px; color: #fff; border: 0; border-radius: 99px; padding: 0 20px; font-size: 15.5px; font-weight: 650; letter-spacing: -.01em;
  cursor: pointer; font-family: inherit; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 10px 22px -12px rgba(0,0,0,.7);
  transition: transform .45s var(--spring), filter .2s, opacity .2s;
}
.pf-btn:hover:not(:disabled) { transform: translateY(-2px); filter: brightness(1.1); }
.pf-btn:active:not(:disabled) { transform: scale(.97); transition-duration: .1s; }
.pf-btn:disabled { opacity: .35; cursor: default; box-shadow: none; }
.pf-btn.ghost { background: #fff !important; color: var(--ink); border: 1px solid var(--line); box-shadow: none; }
.pf-btn.ghost:hover:not(:disabled) { border-color: var(--ink); filter: none; }
.pf-mini { height: 38px; background: #fff; border: 1px solid var(--line); border-radius: 99px; padding: 0 15px; font-size: 15px; font-weight: 550; color: var(--mut); cursor: pointer; font-family: inherit; transition: border-color .2s, color .2s; }
.pf-mini:hover { border-color: var(--ink); color: var(--ink); }
.pf-mini.on { font-weight: 650; }
.pf-mini.danger { background: var(--bad); border-color: var(--bad); color: #fff; }
.pf-mini:disabled { opacity: .45; cursor: default; }
.pf-staffacts { display: flex; gap: 8px; align-items: center; }
.pf-staffacts select { height: 38px; border: 1px solid var(--line); border-radius: 99px; padding: 0 38px 0 14px; font-size: 15px; font-weight: 550; font-family: inherit; color: var(--ink); background-color: #fff; }
.pf-staffask { flex-basis: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px 14px; flex-wrap: wrap; font-size: 15px; line-height: 1.45; }
/* Thumb-sized on a phone, and 16px so iOS does not zoom into the picker. */
@media (max-width: 859px) {
  .pf-staffacts { flex: 1 1 100%; }
  .pf-staffacts > * { flex: 1; }
  .pf-staffacts .pf-mini, .pf-staffacts select { height: 44px; font-size: 16px; }
}
.pf-roles { display: grid; gap: 8px; margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line); }
.pf-roles div { display: flex; gap: 12px; font-size: 15px; }
.pf-roles b { min-width: 70px; text-transform: capitalize; }
.pf-roles span { color: var(--mut); }

/* channels */
.pf-channels { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
.pf-chan { display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 14px; transition: border-color .2s; }
.pf-chan:hover { border-color: #CCCCCC; }
.pf-chan-g { width: 38px; height: 38px; border-radius: 11px; background: var(--wash); display: grid; place-items: center; font-size: 14px; font-weight: 600; color: var(--mut); flex: none; }
.pf-chan.connected .pf-chan-g { background: var(--ink); color: #fff; }
.pf-chan-name { font-size: 16px; font-weight: 650; letter-spacing: -.01em; }
.pf-chan-st { font-size: 14px; color: var(--mut); }
.pf-chan-btn { margin-inline-start: auto; height: 38px; background: #fff; border: 1px solid; border-radius: 99px; padding: 0 12px; font-size: 14px; cursor: pointer; font-family: inherit; font-weight: 600; }

/* settings */
.pf-linkbox { display: flex; gap: 8px; align-items: center; }
.pf-linkbox code { flex: 1; font: 13px "Geist Mono", ui-monospace, monospace; background: var(--wash); padding: 0 14px; height: 44px; display: flex; align-items: center; border-radius: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mut); }
.pf-linkbox button { height: 44px; color: #fff; border: 0; border-radius: 99px; padding: 0 18px; font-size: 15px; font-weight: 650; cursor: pointer; font-family: inherit; }
.pf-domain { display: flex; gap: 8px; }
.pf-domain input { flex: 1; margin-top: 0 !important; }
.pf-keyrow { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.pf-keyrow span { font-size:14.5px;font-weight:550; color: var(--mut); }
.pf-brandrow { display: flex; align-items: center; gap: 14px; }
.pf-swatch { width: 46px; height: 46px; border-radius: 14px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
.pf-priceedit { display: flex; align-items: baseline; gap: 7px; }
.pf-priceedit span { font-size: 15px; color: var(--fade); }
.pf-priceedit input { width: 90px; border: 0; border-bottom: 2px solid; background: transparent; padding: 4px 0; font-size: 17px; text-align: end; font-variant-numeric: tabular-nums; font-weight: 700; font-family: inherit; margin: 0 !important; height: auto; letter-spacing: -.02em; transition: border-color .2s, color .2s; }
.pf-priceedit input:focus { outline: none; }
.pf-swatches { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; align-items: center; }
.pf-swatches button { width: 40px; height: 40px; border-radius: 50%; border: 0; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); transition: transform .4s var(--spring), box-shadow .2s; }
.pf-swatches button:hover { transform: translateY(-2px); }
.pf-swatches button.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--ink); }
/* Any other colour: a wheel, so it does not read as one more swatch. */
.pf-swatches input[type=color] { width: 38px !important; height: 38px !important; padding: 0 !important; margin: 0 !important; border: 0 !important; border-radius: 50% !important; cursor: pointer; appearance: none; -webkit-appearance: none; background: conic-gradient(#F5554A, #FFC629, #35B56A, #2F9BD6, #8A55E0, #F06FA8, #F5554A) !important; }
.pf-swatches input[type=color]::-webkit-color-swatch-wrapper { padding: 0; } .pf-swatches input[type=color]::-webkit-color-swatch { opacity: 0; } .pf-swatches input[type=color]::-moz-color-swatch { opacity: 0; }
.pf-day { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.pf-toggle { display: flex !important; align-items: center; gap: 10px; margin: 0 !important; cursor: pointer; font-size: 15.5px; font-weight: 600; }
.pf-toggle input { width: 18px !important; height: 18px !important; accent-color: var(--ink); margin: 0 !important; }
.pf-times { display: flex; align-items: center; gap: 8px; }
.pf-times input { width: 110px !important; margin: 0 !important; height: 40px !important; padding: 0 10px !important; font-size: 16px !important; font-variant-numeric: tabular-nums; }
.pf-times em { font-style: normal; color: var(--fade); font-size: 14px; }
@media (max-width: 480px) { .pf-day { gap: 8px; } .pf-times { gap: 5px; } .pf-times input { width: 90px !important; padding: 0 5px !important; font-size: 15px !important; } .pf-day label { font-size: 15px; letter-spacing: -.02em; } }
.pf-closed { font-size: 15px; color: var(--fade); }

/* billing plans */
.pf-plans { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; }
.pf-plan { background: #fff; border-inline-end: 1px solid var(--line); padding: 26px 24px; position: relative; }
.pf-plan:last-child { border-inline-end: 0; }
.pf-plan.cur { background: var(--ink); color: #fff; border-color: var(--ink) !important; }
.pf-plan.cur .pf-plan-name, .pf-plan.cur li { color: rgba(255,255,255,.7); }
.pf-plan.cur .pf-plan-cost { color: #fff !important; }
.pf-plan-badge { position: absolute; top: 24px; inset-inline-end: 22px; background: #fff; color: var(--ink); font-size:14.5px;font-weight:550; padding: 4px 9px; border-radius: 99px; }
.pf-plan-name { font-size: 16px; color: var(--mut); font-weight: 650; }
.pf-plan-cost { font-weight: 650; font-size: 44px; letter-spacing: -.04em; margin: 10px 0 18px; line-height: 1; color: var(--ink) !important; }
.pf-plan-cost em, .pf-plan-cost i { font-style: normal; font-size: 16px; font-weight: 500; opacity: .55; letter-spacing: 0; margin-inline-end: 3px; }
.pf-plan ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.pf-plan li { font-size: 15px; color: var(--mut); padding-inline-start: 20px; position: relative; }
.pf-plan li::before { content: ""; position: absolute; inset-inline-start: 2px; top: 5px; width: 9px; height: 5px; border-left: 2px solid var(--b); border-bottom: 2px solid var(--b); transform: rotate(-45deg); }
.pf-plan.cur li::before { border-color: #fff; }

/* automations */
.pf-auto { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 18px 20px; margin-bottom: 10px; transition: border-color .25s, box-shadow .25s; }
.pf-auto.on { box-shadow: 0 0 0 1px var(--b); border-color: var(--b) !important; }
.pf-auto-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; }
.pf-auto-body { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--line); animation: pfIn .35s var(--ease) both; }
.pf-auto-body textarea { width: 100%; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; font-size: 16px; font-family: inherit; background: #fff; resize: vertical; line-height: 1.5; }
.pf-auto-body textarea:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.pf-auto-timing { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.pf-auto-timing input { width: 72px; height: 40px; border: 1px solid var(--line); border-radius: 10px; padding: 0 10px; font-size: 16px; font-family: inherit; text-align: center; font-variant-numeric: tabular-nums; }
.pf-auto-timing span { font-size: 15px; color: var(--mut); }
.pf-switch { position: relative; width: 40px; height: 24px; flex: none; cursor: pointer; }
.pf-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
.pf-switch span { position: absolute; inset: 0; background: #D4D4D4; border-radius: 99px; transition: background .25s; }
.pf-switch span::after { content: ""; position: absolute; top: 3px; inset-inline-start: 3px; width: 18px; height: 18px; background: #fff; border-radius: 50%; transition: transform .45s var(--spring); box-shadow: 0 1px 3px rgba(0,0,0,.25); }
.pf-switch input:checked + span::after { transform: translateX(16px); }
[dir="rtl"] .pf-switch input:checked + span::after { transform: translateX(-16px); }

/* charts */
.pf-chart { display: flex; gap: 3px; align-items: flex-end; height: 160px; background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 18px 18px 26px; }
.pf-chart.hours { height: 120px; }
.pf-bar { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; position: relative; min-width: 4px; }
.pf-bar-stack { position: relative; height: 100%; display: flex; align-items: flex-end; }
.pf-bar-fill { width: 100%; border-radius: 4px 4px 1px 1px; transition: height .6s var(--ease); }
.pf-bar-fill.on { position: absolute; bottom: 0; inset-inline-start: 0; }
.pf-bar-label { position: absolute; bottom: -18px; inset-inline-start: 0; font-size: 12px; color: var(--fade); }
.pf-legend { display: flex; gap: 18px; margin-top: 12px; }
.pf-legend span { display: flex; align-items: center; gap: 7px; font-size: 14px; color: var(--mut); }
.pf-legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }

/* domains and connections */
.pf-domrow { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; padding-bottom: 12px; }
.pf-dns { font-size: 15px; color: var(--mut); margin-top: 10px; line-height: 1.5; }
.pf-dnsrow { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin-top: 10px; align-items: center; }
.pf-dnsrow span { font-size:14.5px;font-weight:550; color: var(--mut); }
.pf-dnsrow code { font: 13px "Geist Mono", ui-monospace, monospace; background: var(--wash); padding: 6px 10px; border-radius: 8px; }
.pf-conn { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px; margin-bottom: 8px; }
.pf-list .pf-conn { border: 0; border-bottom: 1px solid var(--line); border-radius: 0; margin: 0; padding: 18px; }
.pf-list .pf-conn:last-child { border-bottom: 0; }
.pf-conn-head { display: flex; align-items: flex-start; gap: 12px; }
.pf-conn-body { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
.pf-conn-body input { margin-top: 0 !important; height: 44px; border: 1px solid var(--line); border-radius: 12px; padding: 0 14px; font-size: 16px; font-family: inherit; background: #fff; flex: 1; }
.pf-conn-body input:focus { outline: none; border-color: var(--b); box-shadow: 0 0 0 4px var(--tint); }
.pf-code { background: var(--ink); color: #E8E8E8; border-radius: 14px; padding: 16px 18px; font: 13px/1.55 "Geist Mono", ui-monospace, monospace; overflow-x: auto; margin: 0 0 12px; white-space: pre-wrap; word-break: break-all; }

/* knowledge upload */
.pf-drop { border: 1.5px dashed #CCCCCC; border-radius: 18px; padding: 28px; cursor: pointer; background: var(--wash); transition: border-color .2s, background .2s; }
.pf-drop:hover { border-color: var(--b); background: var(--tint); }
.pf-drop-in { display: flex; align-items: center; gap: 16px; }
.pf-drop-icon { width: 44px; height: 44px; border-radius: 13px; color: #fff; display: grid; place-items: center; font-size: 19px; flex: none; transition: transform .45s var(--spring); }
.pf-drop:hover .pf-drop-icon { transform: translateY(-3px); }
.pf-upstat { margin-top: 10px; font-size: 15px; padding: 12px 14px; border-radius: 12px; background: var(--wash); color: var(--mut); }
.pf-upstat.done { background: var(--ok-bg); color: var(--ok); }
.pf-upstat.failed { background: var(--bad-bg); color: var(--bad); }
.pf-kb-target { display: block; margin: 8px 0 22px; }
.pf-kb-target > span { display: block; font-size: 14px; font-weight: 600; color: var(--ink); margin-bottom: 6px; }
.pf-kb-target select { width: 100%; max-width: 380px; height: 46px; border: 1px solid var(--line); border-radius: 12px; padding: 0 12px; font-weight: 400; font-size: 16px; font-family: inherit; background: #fff; color: var(--ink); }
.pf-kb-target small { display: block; margin-top: 7px; font-size: 14px; color: var(--mut); line-height: 1.5; }
.pf-kb-scope { display: inline-block; margin-left: 8px; font-size: 14px; font-weight: 600; color: var(--mut); background: var(--wash); border-radius: 999px; padding: 2px 9px; vertical-align: middle; }
.pf-doc { width: 40px; height: 40px; border-radius: 11px; border: 1.5px solid; display: grid; place-items: center; font-size: 12px; font-weight: 600; flex: none; }
.pf-budget { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px; margin: 16px 0; }
.pf-budget.heavy { border-color: #F3C4BE; background: #FFF8F7; }
.pf-budget-top { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; color: var(--mut); flex-wrap: wrap; }
.pf-budget-bar { height: 6px; background: var(--wash); border-radius: 99px; overflow: hidden; margin: 12px 0 10px; }
.pf-budget-bar div { height: 100%; border-radius: 99px; transition: width .6s var(--ease); }
.pf-budget p { font-size: 15px; color: var(--mut); margin: 0; line-height: 1.5; }
.pf-mono { font-family: "Geist Mono", ui-monospace, monospace; }

.pf-toast {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 80; display: flex; align-items: center; gap: 10px;
  background: var(--ink, #0B0B0B); color: #fff; border-radius: 14px; padding: 13px 18px; font: 550 14.5px "Outfit", "Alexandria", system-ui, sans-serif;
  box-shadow: 0 20px 40px -16px rgba(0,0,0,.6); max-width: min(92vw, 480px); animation: pfToast .5s cubic-bezier(.34,1.35,.64,1) both;
}
/* On a phone the two meet in the corner, and the Ask button hid the message. */
@media (max-width: 859px) { .pf-toast { bottom: 88px; } }
.pf-toast i { width: 8px; height: 8px; border-radius: 50%; background: #4ADE9B; flex: none; }
.pf-toast.bad i { background: #FF6B5E; }

.pf button:focus-visible, .pf a:focus-visible, .pf input:focus-visible, .pf textarea:focus-visible, .pf select:focus-visible { outline: 2px solid #0B0B0B; outline-offset: 2px; }
@keyframes pfIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes pfToast { from { opacity: 0; transform: translate(-50%, 16px) scale(.96); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes pfBob { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
`;
