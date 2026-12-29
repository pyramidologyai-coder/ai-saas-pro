"use client";

/**
 * What a customer sees when they tap the link in their confirmation.
 *
 * The whole design goal is that someone can cancel in about eight seconds on a
 * phone, standing up, without reading anything. Because the alternative isn't
 * a phone call — it's a no-show.
 *
 * So: the appointment first, in plain language. Two buttons. Cancelling asks
 * once for confirmation and doesn't demand a reason. Rescheduling shows real
 * free times rather than a date picker that lets them choose a closed Sunday.
 */

import { BrandGround } from "@/components/BrandGround";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { useEffect, useState, useCallback } from "react";
import { WORDS, WithPhone, dayLabel, dirOf, fill, localWhen, useCustomerLang, type CustomerWords, type LangCode } from "@/lib/customer-words";

type Booking = {
  status: string; when: string; when_iso: string; past: boolean;
  can_change: boolean; service: string | null; price: number | null;
  currency: string | null; with: string | null; customer: string;
  duration: number | null;
};
type Business = {
  name: string; slug: string; color: string; phone: string | null;
  address: string | null; logo_url: string | null; timezone: string;
};
type Slot = { local: string; label: string };

export default function ManageBooking({ params }: { params: { token: string } }) {
  const token = params.token;
  const lang = useCustomerLang();
  const [d, setD] = useState<{ ok: boolean; booking?: Booking; business?: Business;
                               reason?: string } | null>(null);
  const [view, setView] = useState<"main" | "confirm" | "move" | "done">("main");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [movedTo, setMovedTo] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`/api/manage?token=${encodeURIComponent(token)}`)
      .then(r => r.json()).then(setD).catch(() => setD({ ok: false, reason: "unavailable" }));
  }, [token]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (view !== "move" || !date) return;
    setSlots(null);
    fetch(`/api/manage?token=${encodeURIComponent(token)}&date=${date}`)
      .then(r => r.json())
      .then(r => setSlots(r.ok ? r.slots ?? [] : []))
      .catch(() => setSlots([]));
  }, [view, date, token]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/manage", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, action, ...extra }),
      });
      const r = await res.json();
      if (r.ok) {
        setMovedTo(action === "cancel" ? null : r.when);
        setView("done");
        load();
      } else {
        setErr(message(r.reason, WORDS[lang ?? "en"]));
      }
    } catch { setErr(WORDS[lang ?? "en"].offline); }
    finally { setBusy(false); }
  }

  if (!d || !lang) return <Shell lang={lang}><Dots /></Shell>;
  const t = WORDS[lang];

  if (!d.ok || !d.booking || !d.business) {
    // Told their booking can't be found when the fault is ours, a customer
    // would think it had been lost.
    const down = d.reason === "unavailable";
    return (
      <Shell lang={lang}>
        <div className="mb-card">
          <h1>{down ? t.down : t.noBooking}</h1>
          <p className="mb-lede">{down ? t.downBody : t.noBookingBody}</p>
        </div>
      </Shell>
    );
  }

  const b = d.booking, biz = d.business;
  const C = biz.color;
  const cancelled = b.status === "cancelled";

  // The next fourteen days at the business, not on the customer's device. The
  // date sent to the server and the label on the button come from the same
  // calendar date. They used to come from one local Date via toISOString(),
  // which is UTC: in Malaysia between midnight and 8am every button was a day
  // ahead of its slots, so picking Tuesday booked Monday. Found 6 Dec 2026.
  const todayAtBusiness = new Intl.DateTimeFormat("en-CA", {
    timeZone: biz.timezone || "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());                                  // "YYYY-MM-DD"
  const [ty, tm, td] = todayAtBusiness.split("-").map(Number);
  const days = Array.from({ length: 14 }, (_, i) => {
    // Calendar arithmetic in UTC, where there are no clock changes to trip on.
    const dt = new Date(Date.UTC(ty, tm - 1, td + i + 1));
    return {
      iso: dt.toISOString().slice(0, 10),
      label: dayLabel(dt.toISOString().slice(0, 10), lang),
    };
  });

  return (
    <Shell color={C} lang={lang}>
      <div className="mb-card">
        <header className="mb-head">
          {biz.logo_url
            ? <img src={biz.logo_url} alt="" className="mb-logo" />
            : <span className="mb-mark">{biz.name.charAt(0)}</span>}
          <div>
            <div className="mb-biz">{biz.name}</div>
            {biz.address && <div className="mb-addr"><bdi>{biz.address}</bdi></div>}
          </div>
        </header>

        {view === "done" ? (
          <>
            <div className="mb-tick">✓</div>
            <h1>{movedTo ? fill(t.moved, { when: localWhen(movedTo, lang) }) : t.isCancelled}</h1>
            <p className="mb-lede">
              {biz.phone ? <WithPhone text={t.elseCall} phone={biz.phone} /> : t.thanksKnow}
            </p>
          </>
        ) : (
          <>
            <div className={`mb-status ${cancelled ? "off" : ""}`}>
              {/* "Confirmed" only once the business has confirmed it. A pending
                  booking said Confirmed here while the same page, after a move,
                  said "We'll confirm shortly". */}
              {cancelled ? t.cancelled : b.past ? t.past : b.status === "confirmed" ? t.confirmed : t.booked}
            </div>

            <h1 className="mb-when">{localWhen(b.when, lang)}</h1>

            <dl className="mb-rows">
              {b.service && (
                <div><dt>{t.service}</dt><dd><bdi>{b.service}</bdi></dd></div>
              )}
              {b.with && <div><dt>{t.withWho}</dt><dd><bdi>{b.with}</bdi></dd></div>}
              {b.duration && <div><dt>{t.length}</dt><dd>{fill(t.minutes, { n: b.duration })}</dd></div>}
              {b.price != null && (
                <div><dt>{t.price}</dt><dd dir="ltr">{b.currency} {Number(b.price).toFixed(2)}</dd></div>
              )}
            </dl>

            {view === "main" && !cancelled && b.can_change && (
              <div className="mb-acts">
                <button className="mb-btn" 
                        onClick={() => setView("move")}>
                  {t.changeTime}
                </button>
                <button className="mb-btn ghost" onClick={() => setView("confirm")}>
                  {t.cancelIt}
                </button>
              </div>
            )}

            {view === "main" && !cancelled && !b.can_change && !b.past && (
              <p className="mb-note">
                {t.tooClose}
                {biz.phone && <>{" "}<WithPhone text={t.pleaseCall} phone={biz.phone} /></>}
              </p>
            )}

            {view === "confirm" && (
              <div className="mb-confirm">
                <p className="mb-lede">{t.cancelAsk}</p>
                <input value={reason} onChange={e => setReason(e.target.value)}
                       aria-label={t.reason} placeholder={t.reason} />
                <div className="mb-acts">
                  <button className="mb-btn danger" disabled={busy}
                          onClick={() => act("cancel", { reason })}>
                    {busy ? t.cancelling : t.yesCancel}
                  </button>
                  <button className="mb-btn ghost" onClick={() => setView("main")}>
                    {t.keepIt}
                  </button>
                </div>
              </div>
            )}

            {view === "move" && (
              <div className="mb-move">
                <p className="mb-lede">{t.pickDay}</p>
                <div className="mb-days">
                  {days.map(x => (
                    <button key={x.iso} onClick={() => setDate(x.iso)}
                      className={date === x.iso ? "on" : ""}
                      >
                      {x.label}
                    </button>
                  ))}
                </div>

                {date && slots === null && <p className="mb-quiet">{t.checking}</p>}
                {date && slots?.length === 0 && (
                  <p className="mb-note">{t.nothingFree}</p>
                )}
                {slots && slots.length > 0 && (
                  <div className="mb-slots">
                    {slots.map(s => (
                      <button key={s.local} disabled={busy}
                        onClick={() => act("reschedule", { when: s.local })}
                        >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}

                <button className="mb-btn ghost" onClick={() => { setView("main"); setDate(""); }}>
                  {t.back}
                </button>
              </div>
            )}

            {err && <p className="mb-err" role="alert">{err}</p>}
          </>
        )}
      </div>

      {biz.phone && view !== "done" && (
        <a className="mb-call" href={`tel:${biz.phone.replace(/\s/g,"")}`}>
          {fill(t.call, { business: biz.name })}
        </a>
      )}
      <a className="mb-all" href={`/my/${biz.slug}?lang=${lang}`}>{t.allMine}</a>
    </Shell>
  );
}

function message(reason: string | undefined, t: CustomerWords) {
  switch (reason) {
    case "too_late":      return t.whyTooLate;
    case "fully_booked":  return t.whyFull;
    // The time asked for is within the hour, or behind us.
    case "too_soon": case "in_the_past": return t.whyFull;
    case "slot_taken":    return t.whyTaken;
    case "closed_that_day": return t.whyClosed;
    case "outside_hours": return t.whyHours;
    case "not_found":     return t.noBooking;
    // already_cancelled, already_completed and so on, named after the status.
    default:              return reason?.startsWith("already_") ? t.whyDone : t.failed;
  }
}

function Shell({ children, color, lang }: { children: React.ReactNode; color?: string; lang: LangCode | null }) {
  return (
    <div className={`mb ${color ? "own" : ""}`} dir={dirOf(lang)} lang={lang ?? undefined} style={brandVars(color, "#0B0B0B") as React.CSSProperties}>
      {color && <BrandGround />}
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.mb{--ink:#0B0B0B;--mut:#575757;--fade:#767676;--line:#E8E8E8;--wash:#F5F5F5;
  --spring:cubic-bezier(.34,1.35,.64,1);--ease:cubic-bezier(.22,1,.36,1);
  min-height:100vh;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;
  background:var(--wash);
  display:flex;justify-content:center;padding:clamp(24px,6vw,64px) 16px}
.mb main{position:relative;z-index:1;width:100%;max-width:480px}
.mb-card{background:#fff;border-radius:24px;padding:clamp(22px,5vw,32px);animation:mbIn .6s var(--ease) both;
  box-shadow:0 30px 60px -30px rgba(0,0,0,.45)}
.mb-head{display:flex;align-items:center;gap:12px;padding-bottom:20px;border-bottom:1px solid var(--line);margin-bottom:22px}
.mb-logo{width:42px;height:42px;border-radius:12px;object-fit:cover}
.mb.own .mb-call{box-shadow:none}
.mb-mark{width:42px;height:42px;border-radius:12px;background:var(--c);color:var(--on);display:grid;place-items:center;font-size:18px;font-weight:650;flex:none}
.mb-biz{font-weight:700;font-size:16px;letter-spacing:-.02em}
.mb-addr{font-size:13px;color:var(--mut);margin-top:2px}
.mb-status{display:inline-flex;align-items:center;gap:8px;font-size:13.5px;font-weight:550;color:var(--ink);background:var(--wash);border-radius:99px;padding:5px 11px 5px 9px;margin-bottom:16px}
.mb-status::before{content:"";width:7px;height:7px;border-radius:50%;background:#1DB45A}
.mb-status.off{color:#D93A2B;background:#FDECEA}
.mb-status.off::before{background:#D93A2B}
.mb-when{font-weight:600;font-size:clamp(40px,10vw,54px) !important;letter-spacing:-.04em;line-height:.98;margin:0 0 22px;text-wrap:balance}
.mb h1{font-weight:650;font-size:clamp(30px,6.5vw,40px);letter-spacing:-.04em;line-height:1;margin:0 0 10px}
.mb-rows{margin:0 0 24px;border-top:1px solid var(--line)}
.mb-rows div{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid var(--line);font-size:15px}
.mb-rows dt{color:var(--mut)}
.mb-rows dd{margin:0;font-weight:650;text-align:end;font-variant-numeric:tabular-nums}
.mb-lede{font-size:16px;color:var(--mut);line-height:1.5;margin:0 0 16px}
.mb-lede a,.mb-note a{color:var(--ink);font-weight:650;text-decoration:underline;text-decoration-color:var(--c);text-decoration-thickness:2px;text-underline-offset:3px}
.mb-note{font-size:14.5px;color:var(--mut);line-height:1.55;background:var(--wash);border-radius:14px;padding:14px 16px;margin:0 0 14px}
.mb-quiet{font-size:14px;color:var(--fade)}
.mb-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.mb-btn{flex:1;min-width:140px;height:50px;padding:0 18px;border:1px solid transparent;border-radius:99px;background:var(--c);color:var(--on);
  font-size:15px;font-weight:650;cursor:pointer;font-family:inherit;transition:transform .45s var(--spring),filter .2s,border-color .2s}
.mb-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.08)}
.mb-btn:active:not(:disabled){transform:scale(.97);transition-duration:.1s}
.mb-btn:disabled{opacity:.4;cursor:default}
.mb-btn.ghost{background:#fff !important;color:var(--ink);border-color:var(--line);filter:none}
.mb-btn.ghost:hover:not(:disabled){border-color:var(--ink)}
.mb-btn.danger{background:#D93A2B !important;color:#fff}
.mb input{width:100%;height:48px;border:1px solid var(--line);border-radius:12px;padding:0 14px;font-size:16px;font-family:inherit;
  margin-bottom:12px;color:var(--ink);transition:border-color .2s,box-shadow .2s}
.mb input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 4px var(--wash)}
.mb-confirm,.mb-move{animation:mbIn .45s var(--ease) both}
.mb-days{display:flex;gap:6px;overflow-x:auto;padding:2px 22px 6px;margin:0 -22px 14px;scrollbar-width:none}
.mb-days::-webkit-scrollbar{display:none}
.mb-days button{flex:none;height:46px;padding:0 16px;border-radius:99px;border:1px solid var(--line);background:#fff;color:var(--ink);
  font-size:14px;font-weight:550;cursor:pointer;font-family:inherit;transition:border-color .2s,transform .4s var(--spring)}
.mb-days button:hover{border-color:var(--ink)}
.mb-days button.on{background:var(--c);border-color:var(--c);color:var(--on)}
.mb-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px;margin-bottom:16px}
.mb-slots button{height:46px;border-radius:99px;border:1px solid var(--line);color:var(--ink);background:#fff;font-size:14.5px;font-weight:650;cursor:pointer;
  font-family:inherit;font-variant-numeric:tabular-nums;animation:mbPop .45s var(--spring) both;transition:transform .4s var(--spring)}
.mb-slots button:hover:not(:disabled){background:var(--c);border-color:var(--c);color:var(--on);transform:translateY(-2px)}
.mb-tick{width:64px;height:64px;border-radius:50%;background:var(--c);color:var(--on);display:grid;place-items:center;font-size:28px;
  margin-bottom:22px;animation:mbPop .7s var(--spring) both}
.mb-err{font-size:14px;color:#D93A2B;background:#FDECEA;padding:10px 14px;border-radius:12px;margin:14px 0 0}
.mb-call{display:flex;align-items:center;justify-content:center;height:50px;margin-top:12px;border-radius:99px;background:#fff;color:var(--ink);
  font-weight:650;font-size:15px;text-decoration:none;box-shadow:0 0 0 1px var(--line);transition:box-shadow .2s}
.mb-call:hover{box-shadow:0 0 0 1px var(--ink)}
.mb-all{display:block;width:fit-content;margin:16px auto 0;padding:8px 4px;color:var(--mut);font-size:14px;text-underline-offset:3px}
.mb.own .mb-all{color:var(--on)}
/* Arabic letters join, so they can't be tightened, and need more height. */
.mb[dir=rtl] :is(h1,.mb-biz){letter-spacing:0;line-height:1.35}
.mb button:focus-visible,.mb a:focus-visible,.mb input:focus-visible{outline:2px solid var(--c);outline-offset:2px}
@keyframes mbIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes mbPop{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:none}}
`;
