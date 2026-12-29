"use client";

/**
 * The customer's own view: their appointments, their history, their invoices.
 *
 * Signing in is a code sent to the email already on their record — no account,
 * no password. Asking someone to register in order to see when their own
 * appointment is would lose most of them at the first step.
 *
 * The page never says a code was sent. It cannot know: saying so only when it is
 * true would tell anybody who is a customer here, and saying so always would be
 * a lie to whoever typed the wrong address. When codes can't be sent at all, it
 * says that instead of offering the form.
 */

import { BrandGround } from "@/components/BrandGround";
import { Dots } from "@/components/Dots";
import { brandVars } from "@/lib/colour";
import { useEffect, useState, useCallback } from "react";
import { WORDS, WithPhone, dirOf, fill, localWhen, useCustomerLang, type CustomerWords, type LangCode } from "@/lib/customer-words";

type Upcoming = {
  id: string; manage_token: string; status: string; when: string;
  service: string | null; price: number | null; currency: string | null;
  with: string | null;
};
type Past = { when: string; service: string | null; status: string; reviewed: boolean };
type Invoice = { number: string; amount: number; currency: string;
                 status: string; issued_on: string };
type Data = {
  ok: boolean; reason?: string;
  /** Signed out only: false when no code can be sent to anybody just now. */
  codes?: boolean;
  business?: { name: string; slug: string; color: string; phone: string | null;
               address: string | null; logo_url: string | null };
  you?: { name: string | null; phone: string | null; email: string | null;
          visits: number; since: string };
  upcoming?: Upcoming[]; past?: Past[]; invoices?: Invoice[];
};

export default function Portal({ params }: { params: { slug: string } }) {
  const slug = params.slug;
  const lang = useCustomerLang();
  const [d, setD] = useState<Data | null>(null);
  const [step, setStep] = useState<"contact" | "code">("contact");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    fetch(`/api/portal?slug=${encodeURIComponent(slug)}`)
      .then(r => r.json()).then(setD).catch(() => setD({ ok: false, reason: "unavailable" }));
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  // Signed out, the portal says nothing about anyone, the business included.
  // Its name and colour are public on its own page, so they come from there:
  // a customer asked for their email address should see who is asking.
  const [who, setWho] = useState<{ name: string; color: string; logo: string | null; phone: string | null } | null>(null);
  useEffect(() => {
    fetch(`/api/widget-config?slug=${encodeURIComponent(slug)}`)
      .then(r => r.ok ? r.json() : null)
      .then(j => j?.business_name && setWho({ name: j.business_name, color: j.color, logo: j.logo_url, phone: j.phone ?? null }))
      .catch(() => {});
  }, [slug]);

  async function send(action: string, body: Record<string, unknown>) {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/portal", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, action, ...body }),
      });
      const j = await r.json();
      setBusy(false);
      return j;
    } catch {
      setBusy(false);
      return { ok: false, reason: "offline" };
    }
  }

  if (!d || !lang) return <Shell lang={lang}><Dots /></Shell>;
  const t = WORDS[lang];

  // ── signed out ───────────────────────────────────────────────────────────
  if (!d.ok || !d.you) {
    const down = d.reason === "unavailable";
    return (
      <Shell color={who?.color} lang={lang}>
        <div className="po-card po-signin">
          {who && (
            <div className="po-who">
              {who.logo
                ? <img src={who.logo} alt="" className="po-logo" />
                : <span className="po-mark">{who.name.charAt(0)}</span>}
              <span>{who.name}</span>
            </div>
          )}
          <h1>{down ? t.down : t.title}</h1>
          {down ? (
            <p className="po-lede">{t.downBody}</p>
          ) : d.codes === false ? (
            <div role="status">
              <p className="po-lede"><b>{t.cannotSend}</b> {t.cannotSendBody}</p>
              {who?.phone && <p className="po-lede"><WithPhone text={t.cannotSendCall} phone={who.phone} /></p>}
              <p className="po-lede">{t.cannotSendLink}</p>
            </div>
          ) : step === "contact" ? (
            <>
              <p className="po-lede">{t.askEmail}</p>
              <input value={contact} autoFocus type="email" inputMode="email" autoComplete="email" dir="ltr"
                     aria-label={t.emailBox}
                     onChange={e => { setContact(e.target.value); setErr(""); }}
                     onKeyDown={e => { if (e.key === "Enter") request(); }}
                     placeholder={t.emailBox} />
              <button className="po-btn" disabled={busy || contact.trim().length < 5}
                      onClick={request}>
                {busy ? t.sending : t.sendCode}
              </button>
            </>
          ) : (
            <>
              <p className="po-lede">{fill(t.codeLede, { contact: contact.trim() })}</p>
              <input value={code} autoFocus inputMode="numeric" maxLength={6} dir="ltr"
                     autoComplete="one-time-code" aria-label={t.signIn}
                     onChange={e => { setCode(e.target.value.replace(/\D/g, "")); setErr(""); }}
                     onKeyDown={e => { if (e.key === "Enter") verify(); }}
                     placeholder="000000" className="po-code" />
              <button className="po-btn" disabled={busy || code.length !== 6}
                      onClick={verify}>
                {busy ? t.signingIn : t.signIn}
              </button>
              <button className="po-link" onClick={() => { setStep("contact"); setCode(""); setErr(""); }}>
                {t.otherEmail}
              </button>
              <p className="po-help">
                {t.codeNothing}{" "}
                {who?.phone && <WithPhone text={t.codeCall} phone={who.phone} />}
              </p>
            </>
          )}
          {err && <p className="po-err" role="alert">{err}</p>}
          {!down && d.codes !== false && <p className="po-foot">{t.noAccount}</p>}
        </div>
      </Shell>
    );
  }

  // ── signed in ────────────────────────────────────────────────────────────
  const b = d.business!, you = d.you;
  const C = b.color;

  return (
    <Shell color={C} lang={lang}>
      <header className="po-head">
        <div className="po-brand">
          {b.logo_url
            ? <img src={b.logo_url} alt="" className="po-logo" />
            : <span className="po-mark" >{b.name.charAt(0)}</span>}
          <div>
            <div className="po-biz">{b.name}</div>
            <div className="po-hi">
              {you.name ? fill(t.helloName, { name: you.name }) : t.hello}
              {you.visits > 0 && ` · ${you.visits === 1 ? t.visitOne : fill(t.visitMany, { n: you.visits })}`}
            </div>
          </div>
        </div>
        <button className="po-out" onClick={async () => {
          await send("signout", {}); load();
        }}>{t.signOut}</button>
      </header>

      <section>
        <h2 className="po-h2">{t.comingUp}</h2>
        {(d.upcoming ?? []).length === 0 ? (
          <div className="po-empty">
            {t.nothingBooked}{" "}
            <a href={`/demo/${slug}`}>{t.bookOne}</a>
          </div>
        ) : (d.upcoming ?? []).map(u => (
          <div key={u.id} className="po-card po-appt">
            <div className="po-when">{localWhen(u.when, lang)}</div>
            <div className="po-rows">
              {u.service && <div><span>{t.service}</span><b><bdi>{u.service}</bdi></b></div>}
              {u.with && <div><span>{t.withWho}</span><b><bdi>{u.with}</bdi></b></div>}
              {u.price != null && (
                <div><span>{t.price}</span><b dir="ltr">{u.currency} {Number(u.price).toFixed(2)}</b></div>
              )}
              <div><span>{t.status}</span><b>{statusWord(u.status, t)}</b></div>
            </div>
            <a className="po-btn" href={`/b/${u.manage_token}?lang=${lang}`}>{t.change}</a>
          </div>
        ))}
      </section>

      {(d.past ?? []).length > 0 && (
        <section>
          <h2 className="po-h2">{t.before}</h2>
          <div className="po-card">
            {(d.past ?? []).map((p, i) => (
              <div key={i} className="po-past">
                <div>
                  <div className="po-past-s"><bdi>{p.service ?? t.visit}</bdi></div>
                  <div className="po-past-w">{localWhen(p.when, lang)}</div>
                </div>
                <span className={`po-tag ${p.status}`}>{statusWord(p.status, t)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {(d.invoices ?? []).length > 0 && (
        <section>
          <h2 className="po-h2">{t.invoices}</h2>
          <div className="po-card">
            {(d.invoices ?? []).map(inv => (
              <div key={inv.number} className="po-past">
                <div>
                  <div className="po-past-s"><bdi dir="ltr">{inv.number}</bdi></div>
                  <div className="po-past-w">{localWhen(inv.issued_on, lang)}</div>
                </div>
                <div className="po-amt">
                  <bdi dir="ltr">{inv.currency} {Number(inv.amount).toFixed(2)}</bdi>
                  <span className={`po-tag ${inv.status}`}>{statusWord(inv.status, t)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {b.phone && (
        <a className="po-call" href={`tel:${b.phone.replace(/\s/g, "")}`}>
          <span>{fill(t.call, { business: b.name })} · <bdi dir="ltr">{b.phone}</bdi></span>
        </a>
      )}
    </Shell>
  );

  async function request() {
    const j = await send("request", { contact });
    if (j?.ok) setStep("code");
    // It stopped working while the page was open: show the honest page.
    else if (j?.reason === "cannot_send") setD({ ok: false, reason: "signed_out", codes: false });
    else setErr(whyNot(j?.reason));
  }

  async function verify() {
    const j = await send("verify", { contact, code });
    if (j?.ok) { setCode(""); load(); }
    else setErr(whyNot(j?.reason));
  }

  function whyNot(reason?: string) {
    const w = WORDS[lang ?? "en"];
    switch (reason) {
      case "email_only": case "bad_contact": return w.emailOnly;
      case "bad_code":   return w.badCode;
      case "expired":    return w.codeExpired;
      case "too_many_attempts": return w.codeTries;
      case "offline":    return w.offline;
      default:           return w.failed;
    }
  }
}

/** The database's own word for a status, in the reader's. */
function statusWord(status: string, t: CustomerWords) {
  const known: Record<string, string> = {
    pending: t.booked, confirmed: t.confirmed, completed: t.completed, cancelled: t.cancelled,
    no_show: t.no_show, paid: t.paid, unpaid: t.unpaid, void: t.void, refunded: t.refunded,
  };
  return known[status] ?? status;
}

function Shell({ children, color, lang }: { children: React.ReactNode; color?: string; lang: LangCode | null }) {
  return (
    <div className={`po ${color ? "own" : ""}`} dir={dirOf(lang)} lang={lang ?? undefined} style={brandVars(color, "#0B0B0B") as React.CSSProperties}>
      {color && <BrandGround />}
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.po{--ink:#0B0B0B;--mut:#575757;--fade:#767676;--line:#E8E8E8;--wash:#F5F5F5;
  --spring:cubic-bezier(.34,1.35,.64,1);--ease:cubic-bezier(.22,1,.36,1);
  min-height:100vh;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;
  background:var(--wash);
  display:flex;justify-content:center;padding:clamp(20px,5vw,56px) 16px 64px}
.po main{position:relative;z-index:1;width:100%;max-width:480px;animation:poIn .6s var(--ease) both}
.po-quiet{text-align:center;color:var(--fade);padding:80px 0}

.po-card{background:#fff;border-radius:22px;padding:clamp(20px,5vw,28px);margin-bottom:12px;
  box-shadow:0 30px 60px -30px rgba(0,0,0,.45)}
.po-signin{margin-top:6vh;padding:clamp(24px,6vw,36px)}
.po h1{font-weight:650;font-size:clamp(36px,8vw,48px);letter-spacing:-.04em;line-height:.95;margin:0 0 12px}
.po-who{display:flex;align-items:center;gap:12px;font-size:17px;font-weight:600;letter-spacing:-.02em;margin-bottom:26px}
.po .po-signin .po-who .po-mark{background:var(--c);color:var(--on)}
.po-lede{font-size:17px;color:var(--mut);line-height:1.5;margin:0 0 22px}
.po input{width:100%;height:50px;border:1px solid var(--line);border-radius:12px;padding:0 15px;font-size:16px;font-family:inherit;
  background:#fff;color:var(--ink);margin-bottom:12px;transition:border-color .2s,box-shadow .2s}
.po input:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 4px var(--wash)}
.po-code{text-align:center;font:600 28px "Geist Mono",ui-monospace,monospace !important;letter-spacing:.4em;height:64px !important}
.po-btn{display:flex;align-items:center;justify-content:center;width:100%;height:52px;background:var(--c);color:var(--on);border:0;
  border-radius:99px;font-size:15.5px;font-weight:650;cursor:pointer;font-family:inherit;text-decoration:none;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 10px 24px -12px rgba(0,0,0,.6);transition:transform .45s var(--spring),filter .2s,opacity .2s}
.po-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.1)}
.po-btn:active:not(:disabled){transform:scale(.97);transition-duration:.1s}
.po-btn:disabled{opacity:.3;cursor:default;box-shadow:none}
.po-link{display:block;width:100%;background:none;border:0;color:var(--mut);font-size:14px;margin-top:14px;cursor:pointer;
  font-family:inherit;text-decoration:underline;text-underline-offset:3px}
.po-err{font-size:14px;color:#D93A2B;background:#FDECEA;padding:10px 14px;border-radius:12px;margin:12px 0 0}
.po-lede b{font-weight:600;color:var(--ink)}
.po-lede a,.po-help a{color:var(--ink);font-weight:650;white-space:nowrap;text-underline-offset:3px}
.po-help{font-size:14px;color:var(--mut);line-height:1.55;margin:18px 0 0}
.po-foot{font-size:13px;color:var(--fade);margin:22px 0 0;line-height:1.5;padding-top:18px;border-top:1px solid var(--line)}

.po-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:28px;flex-wrap:wrap}
.po-brand{display:flex;align-items:center;gap:12px}
.po-logo{width:44px;height:44px;border-radius:12px;object-fit:cover}
.po-mark{background:var(--c);width:44px;height:44px;border-radius:12px;color:var(--on);display:grid;place-items:center;font-size:19px;font-weight:650}
.po-biz{font-weight:650;font-size:17px;letter-spacing:-.02em}
.po-hi{font-size:13.5px;color:var(--mut);margin-top:2px}
.po-out{height:38px;background:#fff;border:1px solid var(--line);border-radius:99px;padding:0 14px;font-size:13.5px;font-weight:600;
  color:var(--ink);cursor:pointer;font-family:inherit;transition:border-color .2s}
.po-out:hover{border-color:var(--ink)}

.po section{margin-bottom:0}
.po-call{margin-top:24px}
.po-h2{font-size:26px;font-weight:600;letter-spacing:-.035em;line-height:1;margin:34px 0 14px}
.po.own .po-head,.po.own .po-h2{color:var(--on)}
.po.own .po-hi{color:inherit}
.po.own .po-mark{background:var(--on);color:var(--c)}
.po.own .po-out{border-color:transparent}
.po.own .po-call{box-shadow:none}
.po-empty a{color:var(--ct)}
.po-appt{padding-bottom:22px}
.po-when{font-weight:650;font-size:clamp(34px,9vw,44px);letter-spacing:-.04em;line-height:1;margin-bottom:18px}
.po-rows{border-top:1px solid var(--line)}
.po-rows div{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-bottom:1px solid var(--line);font-size:15px}
.po-rows span{color:var(--mut)}
.po-rows b{font-weight:600;text-align:end}
.po-appt .po-btn{margin-top:18px}

.po-past{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:13px 0;border-bottom:1px solid var(--line)}
.po-past:first-child{padding-top:0}
.po-past:last-child{border-bottom:0;padding-bottom:0}
.po-past-s{font-size:15px;font-weight:650;letter-spacing:-.01em}
.po-past-w{font-size:13px;color:var(--mut);margin-top:2px}
.po-amt{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:10px}
.po-tag{font-size:13.5px;font-weight:550;padding:4px 9px;border-radius:99px;
  background:var(--wash);color:var(--mut)}
.po-tag.completed,.po-tag.paid{background:#E6F7EC;color:#137A3D}
.po-tag.cancelled,.po-tag.no_show,.po-tag.unpaid{background:#FDECEA;color:#D93A2B}
.po-empty{background:#fff;border-radius:22px;padding:36px 24px;text-align:center;color:var(--mut);font-size:15px;margin-bottom:12px;
  box-shadow:0 0 0 1px rgba(0,0,0,.07)}
.po-empty a{text-decoration:none;font-weight:650}
.po-call{display:flex;align-items:center;justify-content:center;height:52px;border-radius:99px;background:#fff;color:var(--ink);
  font-weight:650;font-size:15px;text-decoration:none;box-shadow:0 0 0 1px var(--line);transition:box-shadow .2s}
.po-call:hover{box-shadow:0 0 0 1px var(--ink)}
.po button:focus-visible,.po a:focus-visible,.po input:focus-visible{outline:2px solid var(--c);outline-offset:2px}
/* Arabic letters join, so they can't be tightened, and need more height. */
.po[dir=rtl] :is(h1,.po-h2,.po-when,.po-biz,.po-who,.po-past-s){letter-spacing:0;line-height:1.35}
@keyframes poIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
`;
