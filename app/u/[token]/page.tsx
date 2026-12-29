"use client";

/**
 * The unsubscribe page. Opening it does nothing, because mail scanners open
 * links; the button is what unsubscribes. One press, no login, no "tell us why".
 */

import { BrandGround } from "@/components/BrandGround";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { useEffect, useState } from "react";
import { WORDS, dirOf, fill, useCustomerLang, type LangCode } from "@/lib/customer-words";

type Info = {
  ok: boolean; reason?: string; already?: boolean;
  business?: { name: string; color: string; logo_url: string | null };
};

export default function Unsubscribe({ params }: { params: { token: string } }) {
  const token = params.token;
  const lang = useCustomerLang();
  const [d, setD] = useState<Info | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(r => r.json()).then(setD)
      .catch(() => setD({ ok: false, reason: "unavailable" }));
  }, [token]);

  async function stop() {
    const w = WORDS[lang ?? "en"];
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/unsubscribe", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const j = await r.json();
      if (j.ok) setDone(true);
      else setErr(w.failed);
    } catch { setErr(w.offline); }
    finally { setBusy(false); }
  }

  if (!d || !lang) return <Shell lang={lang}><Dots /></Shell>;
  const t = WORDS[lang];

  if (!d.ok || !d.business) {
    const down = d.reason === "unavailable";
    return <Shell lang={lang}><div className="un-card">
      <h1>{down ? t.down : t.badLink}</h1>
      <p className="un-lede">{down ? t.downBody : t.badLinkBody}</p>
    </div></Shell>;
  }

  const b = d.business;
  return (
    <Shell color={b.color} lang={lang}>
      <div className="un-card">
        <header className="un-head">
          {b.logo_url
            ? <img src={b.logo_url} alt="" className="un-logo" />
            : <span className="un-mark">{b.name.charAt(0)}</span>}
          <div className="un-biz">{b.name}</div>
        </header>

        {done || d.already ? (
          <div role="status">
            <h1>{t.stopped}</h1>
            <p className="un-lede">{fill(t.stoppedBody, { business: b.name })}</p>
          </div>
        ) : (
          <>
            <h1>{t.stopAsk}</h1>
            {/* opted_out stops reminders too, so say so before they press it. */}
            <p className="un-lede">{fill(t.stopBody, { business: b.name })}</p>
            <button className="un-btn" disabled={busy} onClick={stop}>
              {busy ? t.stopping : t.stop}
            </button>
            {err && <p className="un-err" role="alert">{err}</p>}
          </>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children, color, lang }: { children: React.ReactNode; color?: string; lang: LangCode | null }) {
  return (
    <div className={`un ${color ? "own" : ""}`} dir={dirOf(lang)} lang={lang ?? undefined}
         style={brandVars(color, "#0B0B0B") as React.CSSProperties}>
      {color && <BrandGround />}
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.un{--ink:#0B0B0B;--mut:#575757;--line:#E8E8E8;--wash:#F5F5F5;
  --spring:cubic-bezier(.34,1.35,.64,1);--ease:cubic-bezier(.22,1,.36,1);
  min-height:100vh;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;background:var(--wash);
  display:flex;align-items:center;justify-content:center;padding:24px 18px}
.un main{position:relative;z-index:1;width:100%;max-width:440px}
.un-card{background:#fff;border-radius:24px;padding:clamp(24px,5vw,34px);animation:unIn .6s var(--ease) both;
  box-shadow:0 30px 60px -30px rgba(0,0,0,.45)}
.un-head{display:flex;align-items:center;gap:12px;padding-bottom:20px;border-bottom:1px solid var(--line);margin-bottom:24px}
.un-logo{width:42px;height:42px;border-radius:12px;object-fit:cover}
.un-mark{width:42px;height:42px;border-radius:12px;background:var(--c);color:var(--on);display:grid;place-items:center;font-size:18px;font-weight:650}
.un-biz{font-weight:700;font-size:16px;letter-spacing:-.02em}
.un h1{font-weight:650;font-size:clamp(34px,9vw,46px);letter-spacing:-.04em;line-height:1.02;margin:0 0 12px;text-wrap:balance}
.un-lede{font-size:16px;color:var(--mut);line-height:1.5;margin:0 0 22px}
.un-lede:last-child{margin-bottom:0}
.un-btn{width:100%;height:52px;background:var(--c);color:var(--on);border:0;border-radius:99px;font-size:15.5px;font-weight:650;cursor:pointer;
  font-family:inherit;transition:transform .45s var(--spring),filter .2s}
.un-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.08)}
.un-btn:disabled{opacity:.4;cursor:default}
.un-err{font-size:14px;color:#D93A2B;background:#FDECEA;padding:10px 14px;border-radius:12px;margin:14px 0 0}
/* Arabic letters join, so they can't be tightened, and need more height. */
.un[dir=rtl] :is(h1,.un-biz){letter-spacing:0;line-height:1.35}
.un button:focus-visible{outline:2px solid var(--c);outline-offset:2px}
@keyframes unIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
`;
