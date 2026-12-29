"use client";

/**
 * The group view. A chain owner opens this and sees every branch at once:
 * who's busy, who needs attention, who's making money.
 *
 * Branches are separate businesses that share an owner. Each keeps its own
 * hours, diary, staff and page — clicking through opens that branch's full
 * dashboard.
 */

import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { BrushMan } from "@/components/BrushMan";
import { useEffect, useState } from "react";

type Branch = {
  name: string; slug: string; label: string; color: string;
  address: string | null; phone: string | null; agent: string | null;
  conversations: number; bookings: number; needs_you: number;
  revenue?: number;   // left out for a role that may not see money
};
type Data = {
  ok: boolean;
  organisation?: { name: string; slug: string; plan: string };
  branches?: Branch[];
  totals?: { branches: number; conversations: number; bookings: number; needs_you: number };
};

export default function Group({ params }: { params: { org: string } }) {
  const [d, setD] = useState<Data | null>(null);
  const [sort, setSort] = useState<"name" | "busy" | "attention">("name");

  useEffect(() => {
    fetch(`/api/group?org=${encodeURIComponent(params.org)}`)
      .then(r => r.json())
      .then(j => { if (j?.reason === "unauthorised") { window.location.href = "/login"; return; } setD(j); }).catch(() => setD({ ok: false }));
  }, [params.org]);

  if (!d) return <Shell><Dots /></Shell>;
  if (!d.ok || !d.organisation) {
    return <Shell><div className="gp-quiet">
      {d.ok ? "No group found." : "This didn't load. Try again in a moment."}
    </div></Shell>;
  }

  const t = d.totals!;
  const branches = [...(d.branches ?? [])].sort((a, b) =>
    sort === "busy" ? b.conversations - a.conversations :
    sort === "attention" ? b.needs_you - a.needs_you :
    a.label.localeCompare(b.label));

  return (
    <Shell>
      <header className="gp-head">
        <div>
          <h1>{d.organisation.name}</h1>
          <p>{t.branches} {t.branches === 1 ? "branch" : "branches"} · {d.organisation.plan} plan</p>
        </div>
        <button className="gp-out" onClick={async () => {
          await fetch("/api/login", { method: "DELETE" });
          window.location.href = "/login";
        }}>Sign out</button>
      </header>

      <section className="gp-totals">
        <div><b>{t.branches}</b><span>branches</span></div>
        <div><b>{t.conversations}</b><span>conversations</span></div>
        <div><b>{t.bookings}</b><span>upcoming bookings</span></div>
        <div><b className={t.needs_you > 0 ? "alert" : ""}>{t.needs_you}</b><span>need attention</span></div>
      </section>

      <div className="gp-sortrow">
        <span>Sort by</span>
        {([["name", "Name"], ["busy", "Busiest"], ["attention", "Needs attention"]] as const)
          .map(([k, label]) => (
            <button key={k} onClick={() => setSort(k)} className={sort === k ? "on" : ""}>
              {label}
            </button>
          ))}
      </div>

      <div className="gp-grid">
        {branches.map(b => (
          <a key={b.slug} href={`/dashboard/${b.slug}`} className="gp-card"
             style={brandVars(b.color) as React.CSSProperties}>
            <div className="gp-card-bar"><BrushMan /></div>
            <div className="gp-card-in">
              <div className="gp-card-top">
                <div>
                  <div className="gp-card-name">{b.label}</div>
                  <div className="gp-card-sub">
                    {b.agent ? `${b.agent} answering` : "no agent"}
                    {b.address ? ` · ${b.address}` : ""}
                  </div>
                </div>
                {b.needs_you > 0 && <span className="gp-alert">{b.needs_you}</span>}
              </div>
              <div className="gp-card-figs">
                <div><b>{b.conversations}</b><span>chats</span></div>
                <div><b>{b.bookings}</b><span>booked</span></div>
                {b.revenue !== undefined &&
                  <div><b>RM {Number(b.revenue).toFixed(0)}</b><span>collected</span></div>}
              </div>
            </div>
          </a>
        ))}
        {branches.length === 0 && (
          <div className="gp-empty">
            No branches in this group yet.
          </div>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="gp">
      <div className="gp-wrap">{children}</div>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; }
.gp { --ink:#0B0B0B; --mut:#575757; --fade:#767676; --line:#E8E8E8;
  min-height: 100vh; background: #F5F5F5; color: var(--ink);
  font-family: "Outfit", "Alexandria", system-ui, sans-serif; }
.gp-wrap { max-width: 1080px; margin: 0 auto; padding: clamp(24px,4vw,48px) clamp(18px,4vw,32px) 80px; }
.gp-quiet { padding: 100px 0; text-align: center; color: var(--mut); }

.gp-head { display: flex; justify-content: space-between; align-items: flex-start;
  gap: 16px; flex-wrap: wrap; margin-bottom: 28px; }
.gp-head h1 { font-weight: 650;
  font-size: clamp(46px,8vw,92px); line-height: .92; letter-spacing: -.04em; margin: 0; }
.gp-head p { font-size: 15px; color: var(--mut); margin: 7px 0 0; }
.gp-out { background: none; border: 1px solid var(--line); border-radius: 99px;
  padding: 9px 14px; font-size: 15px; color: var(--mut); cursor: pointer; font-family: inherit; }

.gp-totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px,1fr));
  gap: 1px; background: var(--line); border: 1px solid var(--line);
  border-radius: 22px; overflow: hidden; margin-bottom: 26px; }
.gp-totals > div { background: #FFFFFF; padding: 18px; }
.gp-totals b { display: block; font-weight: 500; line-height: 1;
  font-size: 44px; letter-spacing: -.04em; }
.gp-totals b.alert { color: #D93A2B; }
.gp-totals span { font-size:15px; color: var(--mut); margin-top: 3px; display: block; }

.gp-sortrow { display: flex; align-items: center; gap: 7px; margin-bottom: 14px; flex-wrap: wrap; }
.gp-sortrow > span { font-size:15px; color: var(--mut); font-weight: 600; margin-inline-end: 4px; }
.gp-sortrow button { background: #fff; border: 1px solid var(--line); border-radius: 999px;
  padding: 7px 14px; font-size: 15px; cursor: pointer; font-family: inherit; color: var(--mut); }
.gp-sortrow button.on { background: var(--ink); border-color: var(--ink); color: #fff; font-weight: 500; }

.gp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(272px,1fr)); gap: 13px; }
.gp-card { background: #fff; border: 1px solid var(--line); border-radius: 24px;
  overflow: hidden; text-decoration: none; color: inherit; display: block;
  transition: transform .2s ease, box-shadow .2s ease; }
.gp-card:hover { transform: translateY(-3px);
  box-shadow: 0 16px 42px color-mix(in oklab, var(--c) 16%, rgba(0,0,0,.10)); }
.gp-card-bar { position: relative; height: 128px; overflow: hidden; background: var(--c); color: var(--deep); }
.gp-card-bar svg { position: absolute; height: 320%; width: auto; top: -26%; right: -6%; }
.gp-card-in { padding: 18px; }
.gp-card-top { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
.gp-card-name { font-size: 24px; font-weight: 600; letter-spacing: -.03em; }
.gp-card-sub { font-size: 15px; color: var(--mut); margin-top: 3px; line-height: 1.45; }
.gp-alert { background: #FDECEA; color: #D93A2B; font-size: 15px; font-weight: 700;
  border-radius: 999px; padding: 3px 9px; flex: none; }
.gp-card-figs { display: flex; gap: 20px; margin-top: 16px; padding-top: 14px;
  border-top: 1px solid #EFEFEF; }
.gp-card-figs b { display: block; font-size: 21px; font-weight: 550;
  font-variant-numeric: tabular-nums; }
.gp-card-figs span { font-size:15px; color: var(--mut); margin-top: 2px; display: block; }
.gp-empty { grid-column: 1/-1; background: #fff; border: 1px solid var(--line);
  border-radius: 22px; padding: 40px; text-align: center; color: var(--mut); font-size: 15px; }

a:focus-visible, button:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .gp-card:hover { transform: none; } }
`;
