"use client";

/**
 * Questions and feedback on the project page. A reader writes from the button
 * that stays on screen, or from the part they are reading; the owner gets an
 * alert, and answers here. The answer waits for the reader on this same page.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export type Message = {
  id: string; kind: "question" | "feedback"; section: string | null; body: string; created_at: string;
  answer: string | null; answered_at: string | null; closed_at: string | null; name: string | null;
};

const send = (path: string, method: string, body: object) => fetch(`/api/project/${path}`, {
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}).then(r => r.json()).catch(() => ({ ok: false, reason: "unavailable" }));

const when = (iso: string) => new Date(iso).toLocaleString("en-GB",
  { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function useMessages(on: boolean) {
  const [list, setList] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const r = await fetch("/api/project/messages", { cache: "no-store" }).then(x => x.json()).catch(() => null);
    setFailed(!r?.ok);
    if (r?.ok) setList(r.messages);
  }, []);
  useEffect(() => {
    if (!on) return;
    load();
    // Coming back to the page, or tapping an alert, should show what is new.
    const back = () => { if (document.visibilityState === "visible") load(); };
    const told = (e: MessageEvent) => { if (e.data === "project-message") load(); };
    document.addEventListener("visibilitychange", back);
    navigator.serviceWorker?.addEventListener("message", told);
    return () => {
      document.removeEventListener("visibilitychange", back);
      navigator.serviceWorker?.removeEventListener("message", told);
    };
  }, [on, load]);
  return { list, failed, load };
}

/* ── writing ────────────────────────────────────────────────────────────── */

export function Ask({ about, onClose, onSent }: {
  about: { section: string | null } | null; onClose: () => void; onSent: () => Promise<void>;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<"question" | "feedback">("question");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (about && !box.current?.open) {
      setSent(false); setErr(""); box.current?.showModal();
      // autoFocus does nothing here: the box is on the page before it is shown.
      box.current?.querySelector("textarea")?.focus();
    }
    if (!about) box.current?.close();
  }, [about]);

  return (
    <dialog ref={box} className="pj-ask" aria-labelledby="pj-ask-t" onClose={onClose}
            onClick={e => { if (e.target === box.current) box.current?.close(); }}>
      {sent ? (
        <div className="pj-ask-in">
          <h2 id="pj-ask-t">Sent to Tarek</h2>
          <p>The answer will show on this page, under Your questions.</p>
          <div><button className="pj-btn solid" onClick={() => box.current?.close()}>Close</button>
            <button className="pj-btn" onClick={() => setSent(false)}>Write another</button></div>
        </div>
      ) : (
        <form className="pj-ask-in" onSubmit={async e => {
          e.preventDefault(); if (!body.trim() || busy) return;
          setBusy(true); setErr("");
          const r = await send("messages", "POST", { kind, body, section: about?.section ?? null });
          setBusy(false);
          // The text stays in the box on a failure, so nothing has to be typed twice.
          if (!r.ok) { setErr(r.reason === "too_many" ? "That is a lot in one hour. Try again a little later."
            : "That did not send. Your text is still here, so try again."); return; }
          setBody(""); setSent(true); await onSent();
        }}>
          <h2 id="pj-ask-t">Ask or tell Tarek</h2>
          {about?.section && <p>About: <b>{about.section}</b></p>}
          <div className="pj-seg" role="group" aria-label="What is it">
            {(["question", "feedback"] as const).map(k => (
              <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {k === "question" ? "Question" : "Feedback"}</button>
            ))}
          </div>
          <textarea aria-label={kind === "question" ? "Your question" : "Your feedback"} maxLength={2000}
                    placeholder={kind === "question" ? "What would you like to know?" : "What should we change or keep?"}
                    value={body} onChange={e => setBody(e.target.value)} />
          {err && <p className="pj-err" role="alert">{err}</p>}
          <div><button className="pj-btn solid" disabled={busy || !body.trim()}>{busy ? "Sending" : "Send"}</button>
            <button type="button" className="pj-btn" onClick={() => box.current?.close()}>Cancel</button></div>
        </form>
      )}
    </dialog>
  );
}

/** A reader's own address for updates. Theirs to give, change or take back. */
export function MyEmail() {
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch("/api/project/mail", { cache: "no-store" }).then(r => r.json())
      .then(r => { if (r.ok) { setSaved(r.email); setEmail(r.email ?? ""); } }).catch(() => {});
  }, []);
  async function save(to: string) {
    setBusy(true); setErr("");
    const r = await send("mail", "POST", { email: to });
    setBusy(false);
    if (!r.ok) { setErr(r.reason === "bad_address" ? "That does not look like an email address. Check it and try again." : "That did not save. Try again."); return; }
    setSaved(r.email); setEmail(r.email ?? ""); setEditing(false);
  }
  // Not known yet, or it did not load: no form is better than one that says
  // there is no address when there is.
  if (saved === undefined) return null;
  return (
    <section className="pj-people" id="email">
      <h2>Updates by email</h2>
      {saved && !editing ? <>
        <p>Updates and answers go to <b>{saved}</b>.</p>
        <div className="pj-acts"><button className="pj-btn" onClick={() => setEditing(true)}>Change</button>
          <button className="pj-btn" disabled={busy} onClick={() => save("")}>Stop emails</button></div>
      </> : <>
        <p>Leave your address and Tarek can send you what changed, and answers to what you ask. Only Tarek sees it.</p>
        <form noValidate onSubmit={e => { e.preventDefault(); if (email.trim() && !busy) save(email.trim()); }}>
          <input type="email" autoComplete="email" inputMode="email" aria-label="Your email" placeholder="you@example.com"
                 value={email} onChange={e => setEmail(e.target.value)} />
          <button className="pj-btn solid" disabled={busy || !email.trim()}>{busy ? "Saving" : "Save"}</button>
          {editing && <button type="button" className="pj-btn" onClick={() => { setEditing(false); setEmail(saved ?? ""); setErr(""); }}>Cancel</button>}
        </form>
      </>}
      {err && <p className="pj-err" role="alert">{err}</p>}
    </section>
  );
}

/** A reader's own questions, with the answers. */
export function Mine({ list }: { list: Message[] | null }) {
  if (!list?.length) return null;
  return (
    <section className="pj-people" id="questions">
      <h2>Your questions</h2>
      <ul className="pj-msgs">{list.map(m => (
        <li key={m.id}>
          <span>{m.kind === "question" ? "You asked" : "You said"}{m.section ? `, about ${m.section}` : ""}, {when(m.created_at)}</span>
          <p>{m.body}</p>
          {m.answer ? <div className="pj-ans"><b>Tarek</b><p>{m.answer}</p></div>
            : <span>{m.closed_at ? "Read by Tarek" : "Waiting for an answer"}</span>}
        </li>
      ))}</ul>
    </section>
  );
}

/* ── the owner's side ───────────────────────────────────────────────────── */

export function Inbox({ list, failed, load }: { list: Message[] | null; failed: boolean; load: () => Promise<void> }) {
  const open = list?.filter(m => !m.closed_at) ?? [];
  const done = list?.filter(m => m.closed_at) ?? [];
  return (
    <section className="pj-people" id="questions">
      <h2>{open.length ? `${open.length} waiting for you` : "Questions and feedback"}</h2>
      {failed && <p className="pj-err" role="alert">The questions did not load. <button className="pj-btn" onClick={load}>Try again</button></p>}
      {!failed && list && !open.length && <p>Nothing is waiting. What people ask or say about this page shows up here.</p>}
      <ul className="pj-msgs">{open.map(m => <Item key={m.id} m={m} load={load} />)}</ul>
      {done.length > 0 && (
        <details><summary>{done.length} dealt with</summary>
          <ul className="pj-msgs">{done.map(m => <Item key={m.id} m={m} load={load} />)}</ul>
        </details>
      )}
      <Alerts />
    </section>
  );
}

function Item({ m, load }: { m: Message; load: () => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function act(body: object) {
    setBusy(true); setErr("");
    const r = await send("messages", "POST", { id: m.id, ...body });
    setBusy(false);
    if (!r.ok) { setErr("That did not save. Try again."); return; }
    setDraft(null); await load();
  }
  return (
    <li>
      <span><b>{m.name}</b> {m.kind === "question" ? "asked" : "said"}{m.section ? `, about ${m.section}` : ""}, {when(m.created_at)}</span>
      <p>{m.body}</p>
      {m.answer && draft === null && <div className="pj-ans"><b>You</b><p>{m.answer}</p></div>}
      {draft !== null ? (
        <form onSubmit={e => { e.preventDefault(); if (draft.trim()) act({ action: "answer", answer: draft }); }}>
          <textarea aria-label={`Answer to ${m.name}`} maxLength={4000} autoFocus value={draft} onChange={e => setDraft(e.target.value)} />
          <button className="pj-btn solid" disabled={busy || !draft.trim()}>{busy ? "Saving" : "Save answer"}</button>
          <button type="button" className="pj-btn" onClick={() => setDraft(null)}>Cancel</button>
        </form>
      ) : (
        <div className="pj-acts">
          <button className="pj-btn solid" onClick={() => setDraft(m.answer ?? "")}>{m.answer ? "Change answer" : "Answer"}</button>
          {m.closed_at ? !m.answer && <button className="pj-btn" disabled={busy} onClick={() => act({ action: "open" })}>Put back</button>
            : <button className="pj-btn" disabled={busy} onClick={() => act({ action: "close" })}>No answer needed</button>}
        </div>
      )}
      {err && <p className="pj-err" role="alert">{err}</p>}
    </li>
  );
}

/** The latest news to everybody with an address. Until a mailbox is connected
 *  it opens the owner's own mail app with the same words, so nobody waits. */
export function SendNews({ people, onSent }: {
  people: { id: string; name: string; email: string | null }[]; onSent: () => Promise<void>;
}) {
  const [at, setAt] = useState<{ news: { day: string; lines: string[] } | null; connected: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const to = people.filter(p => p.email);
  async function show() {
    setSaid(""); setOpen(true);
    const r = await fetch("/api/project/mail", { cache: "no-store" }).then(x => x.json()).catch(() => null);
    if (r?.ok) setAt(r); else { setOpen(false); setSaid("That did not load. Try again."); }
  }
  if (!open) return (
    <div className="pj-alerts"><h3>Email what changed</h3>
      {to.length ? <><p>To {to.map(p => p.name).join(" and ")}.</p><button className="pj-btn solid" onClick={show}>Look before sending</button></>
        : <p>Nobody has an address yet. Add one next to a name above, or ask them to write it on their own page.</p>}
      {said && <p role="status">{said}</p>}</div>
  );
  if (!at) return <div className="pj-alerts"><h3>Email what changed</h3><p>Loading</p></div>;
  // A mail link has a length some mail apps cut off, so only the first few go in.
  const few = at.news?.lines.slice(0, 5) ?? [], rest = (at.news?.lines.length ?? 0) - few.length;
  const words = (name: string) => `Hi ${name},\n\n${note.trim() ? note.trim() + "\n\n" : ""}${few.map(l => `- ${l}`).join("\n")}${rest > 0 ? `\n- And ${rest} more on the page.` : ""}\n\nThe whole page: ${window.location.origin}/project\nIf it asks for a key, open the personal link you were sent.`;
  return (
    <div className="pj-alerts">
      <h3>Email what changed</h3>
      {!at.news ? <p>There is nothing under What changed yet.</p> : <>
        <p>This goes out, from {at.news.day}:</p>
        <ul className="pj-ul">{at.news.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <textarea aria-label="Your own words, if you like" placeholder="Add your own words, if you like" maxLength={2000}
                  value={note} onChange={e => setNote(e.target.value)} />
        <div className="pj-acts">
          {at.connected ? <button className="pj-btn solid" disabled={busy} onClick={async () => {
            setBusy(true); setSaid("");
            const r = await send("mail", "POST", { action: "send", note });
            setBusy(false);
            if (!r.ok) { setSaid("Nothing was sent. Try again."); return; }
            setSaid([r.sent.length && `Sent to ${r.sent.join(" and ")}.`, r.failed.length && `Did not reach ${r.failed.join(" and ")}. Check the address.`].filter(Boolean).join(" "));
            if (!r.failed.length) { setOpen(false); setNote(""); }
            await onSent();
          }}>{busy ? "Sending" : `Send to ${to.map(p => p.name).join(" and ")}`}</button>
            : to.map(p => <a key={p.id} className="pj-btn solid" href={`mailto:${encodeURIComponent(p.email!)}?subject=${encodeURIComponent(`Automology: what changed, ${at.news!.day}`)}&body=${encodeURIComponent(words(p.name))}`}>Write to {p.name}</a>)}
          <button className="pj-btn" onClick={() => setOpen(false)}>Close</button>
        </div>
        {!at.connected && <p>These open in your own mail app, ready to send{rest > 0 ? ", with the first few changes and a link to the rest" : ""}. Once a mailbox is connected on the Platform page, one button sends to everybody.</p>}
      </>}
      {said && <p role="status">{said}</p>}
    </div>
  );
}

/* Each browser has to agree for itself. An iPhone only offers alerts to a page
 * on the Home Screen, which is Apple's rule, so that is said and not hidden. */
type Where = "checking" | "none" | "iphone" | "blocked" | "off" | "on" | "busy";

function Alerts() {
  const [at, setAt] = useState<Where>("checking");
  const [server, setServer] = useState<{ key: string | null; email: boolean } | null>(null);
  const [note, setNote] = useState("");

  const current = async () =>
    (await navigator.serviceWorker.getRegistration("/project"))?.pushManager.getSubscription() ?? null;

  useEffect(() => { (async () => {
    const s = await fetch("/api/project/alerts").then(r => r.json()).catch(() => null);
    if (s?.ok) setServer(s);
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      return setAt(/iPhone|iPad|iPod/.test(navigator.userAgent) ? "iphone" : "none");
    }
    if (Notification.permission === "denied") return setAt("blocked");
    try {
      const sub = await current();
      // Saved again each visit: the server drops a device the alert service
      // has given up on, and the switch would otherwise still say it is on.
      setAt(sub && (await send("alerts", "POST", { subscription: sub.toJSON() })).ok ? "on" : "off");
    } catch { setAt("off"); }
  })(); }, []);

  async function turnOn() {
    setAt("busy"); setNote("");
    try {
      const reg = await navigator.serviceWorker.register("/project-sw.js", { scope: "/project" });
      const said = await Notification.requestPermission();
      if (said !== "granted") return setAt(said === "denied" ? "blocked" : "off");
      if (!server?.key) { setNote("Alerts are not set up on the server."); return setAt("off"); }
      await ready(reg);
      // One made with an older key can never be delivered to.
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(server.key) });
      if (!(await send("alerts", "POST", { subscription: sub.toJSON() })).ok) throw new Error("it was not saved");
      setAt("on");
      const t = await send("alerts", "POST", { action: "test" });
      setNote(t.ok ? "A test alert is on its way. If it does not appear, check that notifications are allowed for your browser."
        : "Alerts are on, but the test did not get through. Turn them off and on again.");
    } catch (e: any) { setNote(`That did not work: ${String(e?.message ?? e).slice(0, 120)}.`); setAt("off"); }
  }

  async function turnOff() {
    setAt("busy"); setNote("");
    try {
      const sub = await current();
      if (sub) { await send("alerts", "DELETE", { endpoint: sub.endpoint }); await sub.unsubscribe(); }
      setAt("off");
    } catch { setAt("on"); setNote("That did not turn off. Try again."); }
  }

  return (
    <div className="pj-alerts">
      <h3>Get told straight away</h3>
      {at === "off" && <button className="pj-btn solid" onClick={turnOn}>Alert me on this device</button>}
      {at === "busy" && <p>One moment</p>}
      {at === "on" && <div className="pj-acts"><b>Alerts are on for this device</b>
        <button className="pj-btn" onClick={async () => {
          setNote((await send("alerts", "POST", { action: "test" })).ok ? "Sent. It should appear in a few seconds." : "The test did not get through.");
        }}>Send a test</button>
        <button className="pj-btn" onClick={turnOff}>Turn off</button></div>}
      {at === "iphone" && <p>On an iPhone: tap Share, then Add to Home Screen. Open Automology from there, sign in, and this button appears.</p>}
      {at === "blocked" && <p>Notifications are blocked for this site. Allow them in your browser&apos;s settings, then open this page again.</p>}
      {at === "none" && <p>This browser cannot show alerts. Chrome on your phone or computer can.</p>}
      {server && <p>{server.email ? "You also get an email in the connected mailbox." : "Email alerts start once a mailbox is connected on the Platform page, under Email."}</p>}
      {note && <p role="status">{note}</p>}
    </div>
  );
}

function ready(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return Promise.resolve();
  return new Promise(done => {
    const w = reg.installing ?? reg.waiting;
    if (!w) return done();
    w.addEventListener("statechange", () => { if (w.state === "activated") done(); });
  });
}

function bytes(key: string): BufferSource {
  const s = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, c => c.charCodeAt(0)) as BufferSource;
}
