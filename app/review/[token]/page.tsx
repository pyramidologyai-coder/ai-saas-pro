"use client";

/**
 * The review page. One tap on the stars, one optional line, done.
 *
 * The order matters: score first, comment after. Asking for a comment up front
 * makes people close the tab, and a score with no comment is still useful. A
 * poor score changes the follow-up copy: an apology, not a request to post it
 * publicly. It says the business has been told, which is what happens, and not
 * that somebody will ring, which nobody here can promise for them.
 */

import { BrandGround } from "@/components/BrandGround";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { useEffect, useState } from "react";
import { WORDS, dirOf, fill, localWhen, useCustomerLang, type LangCode } from "@/lib/customer-words";

type Data = {
  ok: boolean; already?: number | null; reason?: string;
  /** With reason not_yet: the day of the visit, so the page can name it. */
  when?: string;
  business?: { name: string; color: string; logo_url: string | null };
  visit?: { service: string | null; with: string | null;
            customer: string | null; when: string };
};

export default function Review({ params }: { params: { token: string } }) {
  const token = params.token;
  const lang = useCustomerLang();
  const [d, setD] = useState<Data | null>(null);
  const [score, setScore] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState<{ score: number; followUp: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch(`/api/review?token=${encodeURIComponent(token)}`)
      .then(r => r.json()).then(setD).catch(() => setD({ ok: false, reason: "unavailable" }));
  }, [token]);

  async function submit(s: number) {
    const w = WORDS[lang ?? "en"];
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/review", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, score: s, comment }),
      });
      const j = await r.json();
      if (j.ok) setDone({ score: s, followUp: Boolean(j.follow_up) });
      else setErr(w.failed);
    } catch { setErr(w.offline); }
    finally { setBusy(false); }
  }

  if (!d || !lang) return <Shell lang={lang}><Dots /></Shell>;
  const t = WORDS[lang];
  // A visit that hasn't happened, was missed or was cancelled can't be rated.
  // Said plainly, in the business's colours, rather than as a broken link.
  if (!d.ok && d.business && ["not_yet", "cancelled", "no_show"].includes(d.reason ?? "")) {
    return <Shell color={d.business.color} lang={lang}><div className="rv-card">
      <h1 className="rv-say">{d.reason === "not_yet" ? t.notYet : d.reason === "cancelled" ? t.visitCancelled : t.visitMissed}</h1>
      <p className="rv-lede">
        {d.reason === "not_yet"
          ? `${fill(t.notYetBody, { business: d.business.name })}${d.when ? ` ${fill(t.bookedFor, { when: localWhen(d.when, lang) })}` : ""}`
          : t.nothingToRate}
      </p>
    </div></Shell>;
  }
  if (!d.ok || !d.business) {
    // Our fault and a dead link are different: only one is worth trying again.
    const down = d.reason === "unavailable";
    return <Shell lang={lang}><div className="rv-card">
      <h1 className="rv-say">{down ? t.down : t.noVisit}</h1>
      <p className="rv-lede">{down ? t.downBody : t.noVisitBody}</p>
    </div></Shell>;
  }

  const b = d.business, v = d.visit;
  const C = b.color;

  if (done || d.already) {
    const s = done?.score ?? d.already!;
    return (
      <Shell color={C} lang={lang}>
        <div className="rv-card rv-done" role="status">
          <div className="rv-tick" >✓</div>
          <h1 className="rv-say">{s >= 4 ? t.thanks : t.thanksTell}</h1>
          <p className="rv-lede">
            {done?.followUp
              ? fill(t.sorry, { business: b.name })
              : s >= 4 ? t.glad : fill(t.passedOn, { business: b.name })}
          </p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell color={C} lang={lang}>
      <div className="rv-card">
        <header className="rv-head">
          {b.logo_url
            ? <img src={b.logo_url} alt="" className="rv-logo" />
            : <span className="rv-mark" >{b.name.charAt(0)}</span>}
          <div>
            <div className="rv-biz">{b.name}</div>
            {v && <div className="rv-sub"><bdi>{v.service ?? t.yourVisit}</bdi> · <bdi>{localWhen(v.when, lang)}</bdi></div>}
          </div>
        </header>

        <h1>{t.howWasIt}</h1>
        <p className="rv-lede">
          {v?.with ? `${fill(t.youSaw, { name: v.with })} ` : ""}{t.oneTap}
        </p>

        <div className="rv-stars" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} disabled={busy}
              onMouseEnter={() => setHover(n)}
              onClick={() => { setScore(n); if (n >= 4) submit(n); }}
              aria-label={fill(t.stars, { n })}
              className={(hover || score) >= n ? "on" : ""}>
              ★
            </button>
          ))}
        </div>

        {/* Only ask why when the answer is likely to be useful. */}
        {score > 0 && score <= 3 && (
          <div className="rv-more">
            <p className="rv-lede">{t.whatWrong}</p>
            <textarea rows={3} value={comment} autoFocus
                      onChange={e => setComment(e.target.value)}
                      aria-label={t.optional} placeholder={t.optional} />
            <button className="rv-btn"  disabled={busy}
                    onClick={() => submit(score)}>
              {busy ? t.sending : t.send}
            </button>
          </div>
        )}

        {err && <p className="rv-err" role="alert">{err}</p>}
      </div>
    </Shell>
  );
}

function Shell({ children, color, lang }: { children: React.ReactNode; color?: string; lang: LangCode | null }) {
  return (
    <div className={`rv ${color ? "own" : ""}`} dir={dirOf(lang)} lang={lang ?? undefined} style={brandVars(color, "#0B0B0B") as React.CSSProperties}>
      {color && <BrandGround />}
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.rv{--ink:#0B0B0B;--mut:#575757;--fade:#767676;--line:#E8E8E8;--wash:#F5F5F5;
  --spring:cubic-bezier(.34,1.35,.64,1);--ease:cubic-bezier(.22,1,.36,1);
  min-height:100vh;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;
  background:var(--wash);
  display:flex;align-items:center;justify-content:center;padding:24px 18px}
.rv main{position:relative;z-index:1;width:100%;max-width:440px}
.rv-quiet{text-align:center;color:var(--fade)}
.rv-card{background:#fff;border-radius:24px;padding:clamp(24px,5vw,34px);animation:rvIn .6s var(--ease) both;
  box-shadow:0 30px 60px -30px rgba(0,0,0,.45)}
.rv-head{display:flex;align-items:center;gap:12px;padding-bottom:20px;border-bottom:1px solid var(--line);margin-bottom:24px}
.rv-logo{width:42px;height:42px;border-radius:12px;object-fit:cover}
.rv-mark{background:var(--c);width:42px;height:42px;border-radius:12px;color:var(--on);display:grid;place-items:center;font-size:18px;font-weight:650}
.rv-biz{font-weight:700;font-size:16px;letter-spacing:-.02em}
.rv-sub{font-size:13px;color:var(--mut);margin-top:2px}
.rv h1{font-weight:650;font-size:clamp(48px,12vw,64px);letter-spacing:-.04em;line-height:.95;margin:0 0 12px}
/* A sentence rather than three words, and longer still in Malay. */
.rv h1.rv-say{font-size:clamp(34px,9vw,46px);line-height:1.02;text-wrap:balance}
.rv[dir=rtl] :is(h1,h1.rv-say,.rv-biz){letter-spacing:0;line-height:1.35}
.rv-lede{font-size:16px;color:var(--mut);line-height:1.5;margin:0 0 22px}
.rv-stars{display:flex;justify-content:space-between;gap:6px;margin:6px 0 2px}
.rv-stars button{color:#DEDEDE;background:none;border:0;font-size:clamp(42px,11vw,52px);line-height:1;cursor:pointer;padding:2px;
  transition:transform .45s var(--spring),color .15s}
.rv-stars button.on{color:var(--c)}
.rv-stars button:hover:not(:disabled){transform:translateY(-3px) scale(1.12)}
.rv-stars button:active:not(:disabled){transform:scale(.9)}
.rv-more{margin-top:22px;padding-top:22px;border-top:1px solid var(--line);animation:rvIn .5s var(--ease) both}
.rv textarea{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-size:16px;font-family:inherit;
  background:#fff;resize:vertical;line-height:1.5;margin-bottom:12px;transition:border-color .2s,box-shadow .2s}
.rv textarea:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 4px var(--wash)}
.rv-btn{width:100%;height:52px;background:var(--c);color:var(--on);border:0;border-radius:99px;font-size:15.5px;font-weight:650;cursor:pointer;font-family:inherit;
  transition:transform .45s var(--spring),filter .2s}
.rv-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.08)}
.rv-btn:disabled{opacity:.4;cursor:default}
.rv-done{text-align:center}
.rv-tick{width:64px;height:64px;border-radius:50%;background:var(--c);color:var(--on);display:grid;place-items:center;font-size:28px;margin:0 auto 22px;
  animation:rvPop .7s var(--spring) both}
.rv-err{font-size:14px;color:#D93A2B;background:#FDECEA;padding:10px 14px;border-radius:12px;margin:14px 0 0}
.rv button:focus-visible,.rv textarea:focus-visible{outline:2px solid var(--c);outline-offset:2px}
@keyframes rvIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes rvPop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
`;
