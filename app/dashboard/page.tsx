"use client";

/**
 * The index. Every business you manage, and where each one needs attention.
 * One row each: whose it is, who is answering, and how many people are waiting.
 */

import { useEffect, useState } from "react";
import { Dots } from "@/components/Dots";
import { Logo } from "@/components/Logo";
import { isPale } from "@/lib/colour";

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
    <div className="bz">
      <header className="bz-top">
        <a href="/" aria-label="Automology home"><Logo size={19} /></a>
        <div>
          <a className="bz-btn" href="/master">Platform view</a>
          <button className="bz-btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <main className="bz-in">
        <h1>Businesses</h1>
        <p className="bz-lede">Every account with a receptionist answering.</p>

        {list === null && <Dots />}
        {list?.length === 0 && (
          <div className="bz-none">No businesses yet. Run the seed migrations.</div>
        )}

        <div className="bz-list">
          {list?.map(b => (
            <a key={b.slug} href={`/dashboard/${b.slug}`} className="bz-row">
              <span className="bz-mark" style={{ background: b.color, color: isPale(b.color) ? "#0B0B0B" : "#fff" }}>
                {b.name.charAt(0)}
              </span>
              <span className="bz-main">
                <b>{b.name}</b>
                <span>{b.agent ?? "No agent"} · {b.vertical} · {b.status}</span>
              </span>
              <span className="bz-figs">
                <Fig n={b.conversations} l="chats" />
                <Fig n={b.bookings} l="booked" />
                <Fig n={b.needs_you} l="waiting" alert={b.needs_you > 0} />
                <Fig n={`$${Number(b.wallet).toFixed(2)}`} l="credit" />
              </span>
            </a>
          ))}
        </div>

        <p className="bz-foot">
          The chat pages are public: <code>/demo/&lt;slug&gt;</code>. These dashboards are not.
        </p>
      </main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

function Fig({ n, l, alert }: { n: number | string; l: string; alert?: boolean }) {
  return <span className={alert ? "alert" : ""}><b>{n}</b>{l}</span>;
}

const CSS = `
.bz { min-height: 100vh; background: #fff; color: #0B0B0B; }
.bz-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px clamp(16px, 4vw, 40px); border-bottom: 1px solid #E8E8E8; }
.bz-top a { color: inherit; text-decoration: none; } .bz-top div { display: flex; gap: 8px; }
.bz-btn { height: 44px; display: inline-flex; align-items: center; padding: 0 18px; border: 1px solid #E8E8E8; border-radius: 99px; background: #fff; color: inherit; font: inherit; font-size: 15.5px; font-weight: 550; cursor: pointer; transition: border-color .2s; }
.bz-btn:hover { border-color: #0B0B0B; }
.bz-in { max-width: 1120px; margin: 0 auto; padding: clamp(36px, 6vw, 80px) clamp(16px, 4vw, 40px) 90px; }
.bz h1 { margin: 0 0 0 -.03em; font-size: clamp(56px, 10vw, 120px); font-weight: 600; letter-spacing: -.045em; line-height: .9; }
.bz-lede { margin: 20px 0 40px; font-size: 19px; color: #575757; }
.bz-list { border-top: 1px solid #E8E8E8; }
.bz-row { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; padding: 20px 0; border-bottom: 1px solid #E8E8E8; color: inherit; text-decoration: none; }
.bz-row:hover .bz-main b { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
.bz-mark { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; font-size: 23px; font-weight: 600; flex: none; }
.bz-main { flex: 1; min-width: 200px; display: grid; gap: 2px; }
.bz-main b { font-size: 24px; font-weight: 600; letter-spacing: -.03em; } .bz-main span { font-size: 16px; color: #575757; }
.bz-figs { display: grid; grid-template-columns: repeat(4, minmax(66px, auto)); gap: 18px; }
.bz-figs span { font-size: 14.5px; color: #575757; } .bz-figs b { display: block; font-size: 24px; font-weight: 500; letter-spacing: -.03em; color: #0B0B0B; font-variant-numeric: tabular-nums; }
.bz-figs .alert, .bz-figs .alert b { color: #D93A2B; }
.bz-none { padding: 72px 24px; border-radius: 22px; background: #F5F5F5; text-align: center; font-size: 17px; color: #575757; }
.bz-foot { margin: 28px 0 0; font-size: 15px; color: #575757; } .bz-foot code { font-family: "Geist Mono", ui-monospace, monospace; font-size: 14px; }
.bz a:focus-visible, .bz button:focus-visible { outline: 2px solid #0B0B0B; outline-offset: 3px; border-radius: 8px; }
@media (max-width: 640px) { .bz-figs { width: 100%; grid-template-columns: repeat(4, 1fr); gap: 8px; } .bz-figs b { font-size: 21px; } }
`;
