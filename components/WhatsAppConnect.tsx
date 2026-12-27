"use client";

/**
 * Connecting a business's WhatsApp number, on the Connections page.
 *
 * Separate from the other providers because it is a different thing: they store
 * one secret for later, this links a number to an agent and starts answering.
 * It talks to /api/channels, which checks the pair with Meta before saving, so
 * "connected" here means Meta accepted it and not merely that a row was written.
 *
 * The token is write-only. It goes up once and never comes back to the browser.
 */
import { useCallback, useEffect, useState } from "react";

type Connection = { id: string; provider: string; external_id: string;
                    phone_display: string | null; agent_slug: string | null;
                    status: string; token_set: boolean };

const WHY: Record<string, string> = {
  missing_fields: "Both the Phone number ID and the token are needed.",
  bad_phone_number_id:
    "That isn't a Phone number ID. It is a long number with no plus sign or spaces, shown under the phone number in Meta.",
  token_rejected: "Meta rejected that token. It may have expired — make a permanent one and try again.",
  number_not_found:
    "Meta doesn't let that token use that number. Check the ID, and that the token has both WhatsApp permissions.",
  meta_unreachable: "Couldn't reach Meta to check the number. Nothing was saved. Try again in a minute.",
  number_in_use: "That number is already connected to another business.",
  agent_not_public: "That agent can't talk to customers. Pick another.",
  unauthorised: "Your session can't do that. Try signing in again.",
  not_allowed: "That needs an owner or manager.",
};
const why = (reason: unknown) => WHY[String(reason)] ?? "Something went wrong. Nothing was changed.";

export function WhatsAppConnect({ slug, color, role, agents }:
  { slug: string; color: string; role: string; agents: { slug: string; name: string }[] }) {
  const can = role === "owner" || role === "manager";
  const [list, setList] = useState<Connection[] | null>(null);
  const [ready, setReady] = useState(true);
  const [open, setOpen] = useState(false);
  const [numberId, setNumberId] = useState("");
  const [token, setToken] = useState("");
  const [agent, setAgent] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/channels?slug=${encodeURIComponent(slug)}`);
      const j = await r.json();
      if (!j.ok) { setMsg("Couldn't load the WhatsApp connection."); return; }
      setList((j.connections as Connection[]).filter(c => c.provider === "whatsapp"));
      setReady(!!j.webhook_ready);
    } catch { setMsg("Couldn't load the WhatsApp connection."); }
  }, [slug]);
  useEffect(() => { load(); }, [load]);

  async function send(method: "POST" | "DELETE", body: Record<string, unknown>) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/channels", {
        method, headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, ...body }),
      });
      const j = await r.json();
      if (!j.ok) { setMsg(why(j.reason)); return null; }
      await load();
      return j;
    } catch { setMsg("Couldn't reach the server. Try again."); return null; }
    finally { setBusy(false); }
  }

  async function connect() {
    const j = await send("POST", {
      provider: "whatsapp", phone_number_id: numberId.trim(),
      send_token: token.trim(), agent: agent || undefined,
    });
    if (!j) return;
    setOpen(false); setNumberId(""); setToken(""); setAgent("");
    setMsg(`Connected ${j.phone_display}.${ready ? " Send it a WhatsApp message to test." : ""}`);
  }

  const nameFor = (s: string | null) =>
    s ? (agents.find(a => a.slug === s)?.name ?? s) : "your main agent";
  const connections = list ?? [];

  return (
    <div className="pf-conn">
      <div className="pf-conn-head">
        <div className="pf-row-main">
          <div className="pf-row-title">
            WhatsApp Business
            {connections.length > 0 && <span className="pf-tag public">connected</span>}
          </div>
          <div className="pf-row-sub">Customers message your number and your agent answers.</div>
        </div>
        {can && list && (
          <button className="pf-mini" onClick={() => { setOpen(!open); setMsg(""); setToken(""); }}>
            {open ? "cancel" : connections.length ? "add or replace" : "connect"}
          </button>
        )}
      </div>

      {connections.map(c => (
        <div key={c.id} className="pf-conn-head pf-conn-body">
          <div className="pf-row-main">
            <div className="pf-row-title">{c.phone_display ?? c.external_id}</div>
            <div className="pf-row-sub">Answered by {nameFor(c.agent_slug)}</div>
          </div>
          {can && (
            <button className="pf-mini" disabled={busy}
              onClick={async () => {
                if (!window.confirm("Disconnect this number? Your agent stops answering it straight away.")) return;
                if (await send("DELETE", { id: c.id })) setMsg("Disconnected.");
              }}>remove</button>
          )}
        </div>
      ))}

      {open && can && (
        <div className="pf-conn-body">
          <p className="pf-sub" style={{ marginTop: 0 }}>
            Both are in your Meta app. The Phone number ID is under WhatsApp → API
            Setup. The token is made under Business Settings → System users.
          </p>
          <div className="pf-schedrow">
            <input value={numberId} autoFocus inputMode="numeric" autoComplete="off"
              aria-label="Phone number ID" placeholder="Phone number ID"
              onChange={e => setNumberId(e.target.value)} />
            <input type="password" value={token} autoComplete="new-password"
              aria-label="Access token" placeholder="Access token"
              onChange={e => setToken(e.target.value)} />
          </div>
          <div className="pf-schedrow">
            <select value={agent} aria-label="Which agent answers"
              onChange={e => setAgent(e.target.value)}>
              <option value="">Your main agent answers</option>
              {agents.map(a => <option key={a.slug} value={a.slug}>{a.name} answers</option>)}
            </select>
            <button className="pf-btn" style={{ background: color }}
              disabled={busy || !numberId.trim() || !token.trim()} onClick={connect}>
              {busy ? "Checking with Meta…" : "Connect"}
            </button>
          </div>
        </div>
      )}

      {list && !ready && (
        <p className="pf-sub" style={{ marginBottom: 0 }}>
          Messages can&apos;t arrive yet: the platform&apos;s own WhatsApp keys
          aren&apos;t set on the server.
        </p>
      )}
      {msg && <p className="pf-sub" role="status" style={{ marginBottom: 0 }}>{msg}</p>}
    </div>
  );
}
