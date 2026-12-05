"use client";

/**
 * The index. Every business you manage, and where each one needs attention.
 * Same ledger language as the tenant dashboard: ruled rows, tabular figures.
 */

import { useEffect, useState } from "react";

type Business = {
  name: string; slug: string; vertical: string; status: string;
  color: string; wallet: number; agent: string | null;
  conversations: number; bookings: number; needs_you: number;
};

export default function Index() {
  const [list, setList] = useState<Business[] | null>(null);

  useEffect(() => {
    fetch("/api/dashboard?businesses=1")
      .then(r => r.json())
      .then(d => setList(d.businesses ?? []))
      .catch(() => setList([]));
  }, []);

  async function signOut() {
    await fetch("/api/login", { method: "DELETE" });
    window.location.href = "/login";
  }

  return (
    <div style={S.page}>
      <div style={S.sheet}>
        <div style={{ ...S.accent, background: "#3A2EFF" }} />

        <header style={S.head}>
          <div>
            <h1 style={S.h1}>Businesses</h1>
            <p style={S.sub}>Every account with an AI employee answering.</p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <a href="/master" style={S.signout as React.CSSProperties}>Platform view</a>
            <button onClick={signOut} style={S.signout}>Sign out</button>
          </div>
        </header>

        <main style={S.main}>
          {list === null && <div style={S.quiet}>Loading</div>}
          {list?.length === 0 && (
            <div style={S.quiet}>No businesses yet. Run the seed migrations.</div>
          )}

          {list?.map(b => (
            <a key={b.slug} href={`/dashboard/${b.slug}`} style={S.row}>
              <span style={{ ...S.dot, background: b.color }} />

              <span style={S.rowMain}>
                <span style={S.name}>{b.name}</span>
                <span style={S.desc}>
                  {b.agent ?? "no agent"} · {b.vertical} · {b.status}
                </span>
              </span>

              <span style={S.figs}>
                <Fig n={b.conversations} l="chats" />
                <Fig n={b.bookings} l="booked" />
                <Fig n={b.needs_you} l="needs you" alert={b.needs_you > 0} />
                <Fig n={`$${Number(b.wallet).toFixed(2)}`} l="credit" />
              </span>
            </a>
          ))}
        </main>

        <p style={S.foot}>
          The chat pages are public: <span style={S.mono}>/demo/&lt;slug&gt;</span>.
          These dashboards are not.
        </p>
      </div>
      <style>{`
        a:hover [data-name] { text-decoration: underline; }
        a:focus-visible, button:focus-visible { outline: 2px solid #3A2EFF; outline-offset: 3px; }
      `}</style>
    </div>
  );
}

function Fig({ n, l, alert }: { n: number | string; l: string; alert?: boolean }) {
  return (
    <span style={S.fig}>
      <span style={{ ...S.figN, color: alert ? "#D93A2B" : "#0B0B14" }}>{n}</span>
      <span style={S.figL}>{l}</span>
    </span>
  );
}

const MONO = "\"Geist Mono\", ui-monospace, Menlo, monospace";
const SANS = "\"Bricolage Grotesque\", system-ui, -apple-system, 'Segoe UI', sans-serif";

const S: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "#F5F5F9", fontFamily: SANS, color: "#0B0B14", paddingBottom: 60 },
  sheet: { maxWidth: 960, margin: "0 auto", background: "#FFFFFF", minHeight: "100vh", boxShadow: "0 0 0 1px #E6E6EE" },
  accent: { display: "none" },
  head: { padding: "40px 32px 28px", borderBottom: "1px solid #E6E6EE", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" },
  h1: { fontSize: 44, fontWeight: 780, letterSpacing: "-0.05em", lineHeight: 0.95, margin: 0 },
  sub: { fontSize: 13, color: "#55556A", marginTop: 7 },
  signout: { background: "none", textDecoration: "none", display: "inline-block", border: "1px solid #E6E6EE", borderRadius: 10, padding: "7px 13px", fontSize: 12.5, color: "#55556A", cursor: "pointer", fontFamily: "inherit" },
  main: { padding: "4px 32px 0" },
  quiet: { padding: "50px 0", textAlign: "center", color: "#9C9CB0", fontSize: 13.5 },
  row: { display: "flex", alignItems: "center", gap: 14, padding: "17px 0", borderBottom: "1px solid #EEEEF4", textDecoration: "none", color: "inherit", flexWrap: "wrap" },
  dot: { width: 8, height: 8, borderRadius: "50%", flexShrink: 0 },
  rowMain: { flex: 1, minWidth: 160, display: "block" },
  name: { fontSize: 16, fontWeight: 650, letterSpacing: "-0.015em", display: "block" },
  desc: { fontSize: 13.5, color: "#55556A", marginTop: 3, display: "block" },
  figs: { display: "flex", gap: 20 },
  fig: { display: "block", textAlign: "right", minWidth: 44 },
  figN: { fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", display: "block" },
  figL: { fontSize: 9.5, color: "#9C9CB0", textTransform: "uppercase", letterSpacing: ".08em", marginTop: 2, display: "block" },
  foot: { padding: "22px 28px", fontSize: 11.5, color: "#9C9CB0", lineHeight: 1.6 },
  mono: { fontFamily: MONO },
};
