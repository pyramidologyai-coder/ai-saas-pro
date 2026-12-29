"use client";

/**
 * Where Automology stands: what works, what is left, and how it is built.
 *
 * Read by the owner, the team and invited guests, mostly on a phone. The words
 * come from the database, so a correction does not need a deployment. Progress
 * is written into them as `- [live] **Title.** Note`, and the counts at the top
 * are added up from those lines: nobody types a percentage.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Dots } from "@/components/Dots";
import { Logo } from "@/components/Logo";
import { Ask, Inbox, Mine, MyEmail, SendNews, useMessages } from "./Questions";

type Section = { slug: string; title: string; body: string; audience: string; updated_at: string };
type Plan = { code: string; label: string; amount: number; currency: string; features: string[] };
type Live = {
  businesses: number | null; agents: number | null; conversations: number | null;
  messages: number | null; emailsTried: number | null; emailsFailed: number | null; plans: Plan[];
};
type Data = {
  ok: boolean; reason?: string; sections: Section[]; live: Live;
  reader: { master: boolean; level: string; name: string; guide: string | null };
  designs: { slug: string; title: string; updated_at: string }[];
  agents: Kind[];
};
type Kind = {
  kind: string; agents: number; rule_words: number | null; notes: number; note_words: number;
  chats: number; replies: number; middle_ms: number | null; slow_ms: number | null; last_reply: string | null;
  list: { name: string; business: string; middle_ms: number | null; replies: number; notes: number }[] | null;
};
type Person = {
  id: string; name: string; level: string; created_at: string; last_seen_at: string | null;
  email: string | null; mailed_at: string | null;
};
type View = "all" | "left" | "done";

const STATES = {
  live:    { label: "Live",       means: "Released, after testing on the test site or the real one" },
  preview: { label: "On preview", means: "Works on the test site, not released" },
  partial: { label: "Part done",  means: "Some of it exists, or it is not fully tested" },
  blocked: { label: "Waiting",    means: "Needs an account, key or outside step" },
  decide:  { label: "Decision",   means: "Needs an answer from Tarek" },
  todo:    { label: "Not built",  means: "Nothing there yet" },
} as const;
type State = keyof typeof STATES;
const ORDER = Object.keys(STATES) as State[];
const ITEM = /^- \[(live|preview|partial|blocked|decide|todo)\] (.*)$/;

export default function ProjectPage() {
  const [d, setD] = useState<Data | null>(null);
  const [view, setView] = useState<View>("all");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<{ section: string | null } | null>(null);
  const msgs = useMessages(!!d?.ok);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/project", { cache: "no-store" });
      setD(await r.json());
    } catch { setD({ ok: false, reason: "unavailable" } as Data); }
  }, []);

  const signIn = useCallback(async (key: string) => {
    setNote("");
    const r = await fetch("/api/project", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }),
    }).then(x => x.json()).catch(() => ({ ok: false, reason: "unavailable" }));
    if (!r.ok) setNote(
      r.reason === "too_many" ? "Too many tries. Wait a few minutes, then try again." :
      r.reason === "unavailable" ? "We could not check that just now. Try again." :
      "That key does not work. It may have been replaced, so ask Tarek for a new link.");
    await load();
  }, [load]);

  useEffect(() => {
    // The key rides after the # because browsers never send that part to a
    // server, so it stays out of logs. It is cleared so that a screenshot or a
    // copied address does not hand it on.
    const useKey = () => {
      const key = new URLSearchParams(window.location.hash.slice(1)).get("k");
      if (!key) return false;
      window.history.replaceState(null, "", window.location.pathname);
      signIn(key);
      return true;
    };
    if (!useKey()) load();
    // A link opened in a tab that already shows this page changes only the part
    // after the #, and the browser does not load the page again for that.
    window.addEventListener("hashchange", useKey);
    return () => window.removeEventListener("hashchange", useKey);
  }, [load, signIn]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(ORDER.map(s => [s, 0])) as Record<State, number>;
    // "next" is a running order of things listed in the other sections, so
    // counting it would count them twice. A guide repeats them too.
    d?.sections?.filter(s => s.slug !== "next" && s.audience !== "guide").forEach(s => s.body.split("\n").forEach(l => {
      const m = ITEM.exec(l); if (m) c[m[1] as State]++;
    }));
    return c;
  }, [d]);

  if (!d) return <Shell><Dots /></Shell>;
  if (!d.ok && d.reason === "sign_in") return <Shell><Door note={note} onKey={signIn} /></Shell>;
  if (!d.ok) return (
    <Shell><div className="pj-door"><h1>Not loading</h1>
      <p>The page could not reach the database.</p>
      <button className="pj-btn" onClick={load}>Try again</button></div></Shell>
  );

  const total = ORDER.reduce((n, s) => n + counts[s], 0);
  const left = total - counts.live;
  // Somebody with a guide reads that first, and the rest of the page after it.
  const guide = d.sections.find(s => s.slug === d.reader.guide);
  const shown = d.sections.filter(s => s !== guide).map(s => ({ s, blocks: filter(parse(s.body), view) }))
    .filter(x => view === "all" || x.blocks.length > 0);
  const newest = d.sections.map(s => s.updated_at).sort().at(-1);
  const L = d.live;
  const Title = guide ? "h2" : "h1";
  // Somebody waiting comes before the figures.
  const waiting = d.reader.master && !!msgs.list?.some(m => !m.closed_at);

  return (
    <Shell reader={d.reader}>
      {guide && (
        // A task in a guide can end in a link such as [Answer](#ask:The-domain),
        // which opens the question box already about that.
        <article className="pj-guide" id={guide.slug} onClick={e => {
          const at = (e.target as HTMLElement).closest?.('a[href^="#ask:"]')?.getAttribute("href");
          if (!at) return;
          e.preventDefault();
          setAsking({ section: at.slice(5).replace(/-/g, " ") });
        }}>
          <h1>{guide.title}</h1>
          {parse(guide.body).map((b, i) => <Fragment key={i}>{draw(b)}</Fragment>)}
        </article>
      )}
      {!d.reader.master && <Mine list={msgs.list} />}
      {!d.reader.master && <MyEmail />}
      {waiting && <Inbox {...msgs} />}
      <div className={guide ? "pj-hero second" : "pj-hero"}>
        <Title>{counts.live} things live. <span>{left} left.</span></Title>
        <p>An AI receptionist for small businesses. This is everything we have built, what is still missing, and how it works.</p>
        {newest && <p className="pj-when">Text last updated {day(newest)}. Numbers are counted now.</p>}
      </div>

      <div className="pj-bar" role="img" aria-label={ORDER.map(s => `${counts[s]} ${STATES[s].label}`).join(", ")}>
        {ORDER.filter(s => counts[s]).map(s => <i key={s} className={`s-${s}`} style={{ flexGrow: counts[s] }} />)}
      </div>
      <dl className="pj-key">
        {ORDER.map(s => (
          <div key={s}><dt><i className={`s-${s}`} />{STATES[s].label} <b>{counts[s]}</b></dt><dd>{STATES[s].means}</dd></div>
        ))}
      </dl>

      <div className="pj-figs">
        <Fig n={L.businesses} l="business accounts, all demo or test" />
        <Fig n={L.agents} l="AI employees switched on" />
        <Fig n={L.conversations} l="conversations, our testing included" />
        <Fig n={L.messages} l="messages" />
        <Fig n={L.emailsTried == null || L.emailsFailed == null ? null : L.emailsTried - L.emailsFailed}
             l={`emails delivered, of ${L.emailsTried ?? "?"} tried`} />
      </div>

      {d.reader.master && !waiting && <Inbox {...msgs} />}
      {d.reader.master && <People guides={d.sections.filter(s => s.audience === "guide")} />}

      <nav className="pj-nav" aria-label="Sections">
        <div className="pj-seg" role="group" aria-label="Show">
          {([["all", "All"], ["left", "What's left"], ["done", "Done"]] as const).map(([k, l]) => (
            <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>
          ))}
        </div>
        <div className="pj-rail">
          {shown.map(({ s }) => <a key={s.slug} href={`#${s.slug}`}>{s.title}</a>)}
        </div>
      </nav>

      {shown.map(({ s, blocks }) => (
        <SectionView key={s.slug} s={s} blocks={blocks} master={d.reader.master} onSaved={load} agents={d.agents}
                     onAsk={() => setAsking({ section: s.title })}>
          {s.slug === "pricing" && view === "all" && L.plans.length > 0 && (
            <div className="pj-plans">
              {L.plans.map(p => (
                <div key={p.code}>
                  <b>{p.label}</b>
                  <strong>{Number(p.amount) ? `${p.currency === "MYR" ? "RM" : p.currency} ${Number(p.amount)}` : "Free"}</strong>
                  <span>{Number(p.amount) ? "a month" : "to try"}</span>
                  <ul>{(p.features ?? []).map(f => <li key={f}>{f}</li>)}</ul>
                </div>
              ))}
            </div>
          )}
          {s.slug === "design" && view !== "done" && d.designs?.length > 0 && (
            <div className="pj-designs">
              <p>Tap one to see every page of it, in all three themes. Inside, vote or tap a picture to leave a note, then open Our answers and press Send to Tarek.</p>
              {d.designs.map(x => {
                const v = Date.parse(x.updated_at);
                return (
                  <a key={x.slug} href={`/project/designs?v=${v}#${x.slug.slice(7)}`}>
                    <img src={`/api/project/file/${x.slug}?v=${v}`} alt="" loading="lazy" width={600} height={1298} />
                    <b>{x.title}</b>
                  </a>
                );
              })}
            </div>
          )}
        </SectionView>
      ))}
      {!d.reader.master && <>
        <button className="pj-btn solid pj-float" onClick={() => setAsking({ section: null })}>Ask a question</button>
        <Ask about={asking} onClose={() => setAsking(null)} onSent={msgs.load} />
      </>}
    </Shell>
  );
}

/* ── getting in ─────────────────────────────────────────────────────────── */

function Door({ note, onKey }: { note: string; onKey: (k: string) => Promise<void> }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="pj-door" onSubmit={async e => {
      e.preventDefault(); if (!key.trim()) return;
      setBusy(true); await onKey(key); setBusy(false);
    }}>
      <h1>Project status</h1>
      <p>This page is private. Open the link you were sent, or type your key.</p>
      <label htmlFor="pj-k">Your key</label>
      <input id="pj-k" value={key} onChange={e => setKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX"
             autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      {note && <p className="pj-err" role="alert">{note}</p>}
      <button className="pj-btn solid" disabled={busy}>{busy ? "Checking" : "Open"}</button>
      <a href="/login?next=/project">Owner sign in</a>
    </form>
  );
}

/* ── people, owner only ─────────────────────────────────────────────────── */

const manage = (body: object) => fetch("/api/project/manage", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}).then(r => r.json()).catch(() => ({ ok: false }));

function People({ guides }: { guides: Section[] }) {
  const [list, setList] = useState<Person[] | null>(null);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("team");
  const [guide, setGuide] = useState("");
  const [fresh, setFresh] = useState<{ name: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [mailing, setMailing] = useState<{ id: string; email: string } | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(() => fetch("/api/project/manage").then(r => r.json())
    .then(r => setList(r.people ?? [])).catch(() => setErr("The list did not load.")), []);
  useEffect(() => { load(); }, [load]);

  async function act(body: object, who?: string) {
    setErr("");
    const r = await manage(body);
    if (!r.ok) { setErr("That did not save. Try again."); return false; }
    if (r.key) {
      setFresh({ name: who ?? "", link: `${window.location.origin}/project#k=${r.key}` });
      setCopied(false);
    }
    setAsking(null);
    await load();
    return true;
  }

  async function saveEmail(id: string, email: string) {
    setErr("");
    const r = await fetch("/api/project/mail", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, email }),
    }).then(x => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) { setErr(r.reason === "bad_address" ? "That does not look like an email address." : "That did not save. Try again."); return; }
    setMailing(null);
    await load();
  }

  return (
    <section className="pj-people" aria-labelledby="pj-share">
      <h2 id="pj-share">Share this page</h2>
      <p>Add a person and send them their link. It opens the page straight away, with nothing to install and no password.</p>
      <form onSubmit={async e => {
        e.preventDefault(); if (!name.trim()) return;
        if (await act({ action: "add", name, level, guide }, name.trim())) setName("");
      }}>
        <input aria-label="Name" placeholder="Name" value={name} onChange={e => setName(e.target.value)} />
        <select aria-label="What they can see" value={level} onChange={e => setLevel(e.target.value)}>
          <option value="team">Team: everything</option>
          <option value="guest">Guest: not the team-only part</option>
        </select>
        {guides.length > 0 && (
          <select aria-label="What they read first" value={guide} onChange={e => setGuide(e.target.value)}>
            <option value="">Starts with the full page</option>
            {guides.map(g => <option key={g.slug} value={g.slug}>Starts with: {g.title}</option>)}
          </select>
        )}
        <button className="pj-btn solid">Make a link</button>
      </form>
      {err && <p className="pj-err" role="alert">{err}</p>}

      {fresh && (
        <div className="pj-fresh">
          <b>Link for {fresh.name}</b>
          <code>{fresh.link}</code>
          <div>
            <button className="pj-btn solid" onClick={async () => {
              try { await navigator.clipboard.writeText(fresh.link); setCopied(true); }
              catch { setErr("Copying is blocked here. Press and hold the link instead."); }
            }}>{copied ? "Copied" : "Copy link"}</button>
            <a className="pj-btn" target="_blank" rel="noreferrer"
               href={`https://wa.me/?text=${encodeURIComponent(`Automology project page: ${fresh.link}`)}`}>WhatsApp</a>
            <a className="pj-btn" href={`mailto:?subject=${encodeURIComponent("Automology: your link to the project page")}&body=${encodeURIComponent(`Hi ${fresh.name},\n\nThis is our live project page. It shows what works, what is left and what comes next:\n${fresh.link}\n\nThe link is yours, so please do not forward it. If anything is unclear, press Ask a question on the page and I will answer there.`)}`}>Email</a>
          </div>
          <p>Shown once. If it gets lost, make a new link for them. Anyone holding this link can read the page.</p>
        </div>
      )}

      {list && list.length > 0 && (
        <ul className="pj-list">
          {list.map(p => (
            <li key={p.id}>
              <div><b>{p.name}</b><span>{p.last_seen_at ? `Last opened ${day(p.last_seen_at)}` : "Not opened yet"}</span>
                <span>{p.email ? `${p.email}${p.mailed_at ? `, last emailed ${day(p.mailed_at)}` : ""}` : "No email address"}</span></div>
              {mailing?.id === p.id ? (
                <form noValidate onSubmit={e => { e.preventDefault(); saveEmail(p.id, mailing.email); }}>
                  <input type="email" inputMode="email" autoComplete="off" aria-label={`Email for ${p.name}`} placeholder="name@example.com"
                         value={mailing.email} onChange={e => setMailing({ id: p.id, email: e.target.value })} />
                  <button className="pj-btn solid">Save</button>
                  <button type="button" className="pj-btn" onClick={() => setMailing(null)}>Cancel</button>
                </form>
              ) : asking === p.id ? (
                <div className="pj-acts">
                  <span>Their link stops working.</span>
                  <button className="pj-btn danger" onClick={() => act({ action: "remove", id: p.id })}>Remove {p.name}</button>
                  <button className="pj-btn" onClick={() => setAsking(null)}>Keep</button>
                </div>
              ) : (
                <div className="pj-acts">
                  <select aria-label={`What ${p.name} can see`} value={p.level}
                          onChange={e => act({ action: "level", id: p.id, level: e.target.value })}>
                    <option value="team">Team</option><option value="guest">Guest</option>
                  </select>
                  <button className="pj-btn" onClick={() => setMailing({ id: p.id, email: p.email ?? "" })}>{p.email ? "Change email" : "Add email"}</button>
                  <button className="pj-btn" onClick={() => act({ action: "new_key", id: p.id }, p.name)}>New link</button>
                  <button className="pj-btn" onClick={() => setAsking(p.id)}>Remove</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {list && list.length > 0 && <SendNews people={list} onSent={load} />}
    </section>
  );
}

/* ── one section ────────────────────────────────────────────────────────── */

function SectionView({ s, blocks, master, onSaved, agents, onAsk, children }: {
  s: Section; blocks: Block[]; master: boolean; onSaved: () => Promise<void>; agents?: Kind[]; onAsk: () => void;
  children?: React.ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [err, setErr] = useState("");
  return (
    <section id={s.slug} className="pj-sec">
      <header>
        <h2>{s.title}</h2>
        {s.audience === "team" && <span className="pj-lock">Team only</span>}
        {s.audience === "guide" && <span className="pj-lock">A guide, read first by some people</span>}
        {!master && <button className="pj-btn" onClick={onAsk} aria-label={`Ask about ${s.title}`}>Ask about this</button>}
        {master && draft === null && <button className="pj-btn" onClick={() => setDraft(s.body)}>Edit</button>}
      </header>
      {draft === null ? <>{children}{blocks.map((b, i) => <Fragment key={i}>{
        b.t === "table" && b.rows[0][0] === "AI employee" ? <Agents rows={b.rows} kinds={agents ?? []} /> : draw(b)
      }</Fragment>)}</> : (
        <div className="pj-edit">
          <p>Start a line with <code>- [live]</code>, and change the word to move it: {ORDER.join(", ")}.</p>
          <textarea aria-label={`Text of ${s.title}`} value={draft} onChange={e => setDraft(e.target.value)} />
          {err && <p className="pj-err" role="alert">{err}</p>}
          <button className="pj-btn solid" onClick={async () => {
            const r = await manage({ action: "save", slug: s.slug, body: draft });
            if (!r.ok) { setErr("That did not save. Your text is still here, so try again."); return; }
            setErr(""); await onSaved(); setDraft(null);
          }}>Save</button>
          <button className="pj-btn" onClick={() => { setDraft(null); setErr(""); }}>Cancel</button>
        </div>
      )}
    </section>
  );
}

/* ── the AI employees ────────────────────────────────────────────────────────
 * The words are a table in the section's text, so they can be edited like the
 * rest. The numbers are joined on by the name in the first column: rename one
 * here too, or its card loses its numbers.
 */

const KINDS: Record<string, string> = {
  clinic: "Clinic receptionist", salon: "Salon receptionist", fitness: "Gym receptionist",
  restaurant: "Restaurant front of house", general: "General receptionist", support: "Customer support",
  hr: "HR assistant", owner: "Business insights", payroll: "Payroll assistant", finance: "Finance assistant",
};
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const many = (n: number, one: string, more = one + "s") => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;

function Agents({ rows, kinds }: { rows: string[][]; kinds: Kind[] }) {
  return (
    <div className="pj-agents">
      {rows.slice(1).map(([name, knows, done]) => {
        const k = kinds.find(x => KINDS[x.kind] === name);
        return (
          <article key={name}>
            <h4>{name}</h4>
            {k && k.middle_ms != null
              ? <p className="pj-time"><strong>{secs(k.middle_ms)}</strong> usual answer time, over {many(k.replies, "reply", "replies")}
                  {k.replies >= 20 && k.slow_ms != null && <>. One in ten takes longer than {secs(k.slow_ms)}</>}
                  {k.replies < 20 && <>. Too few to rely on yet</>}.</p>
              : <p className="pj-time"><strong className="none">Not measured</strong> {k ? "No timed replies yet." : "No business has one yet."}</p>}
            <h5>What it knows</h5>
            <p>{inline(knows ?? "")}</p>
            {k && <p className="pj-small">{k.rule_words ? `${many(k.rule_words, "word")} of built-in rules. ` : ""}
              {k.notes ? `${many(k.notes, "note")} added by businesses, ${many(k.note_words, "word")} in all.` : "No business has added its own notes yet."}</p>}
            <h5>What was done</h5>
            <p>{inline(done ?? "")}</p>
            {k?.list && (
              <details>
                <summary>{many(k.agents, "agent")}, {many(k.chats, "chat")}</summary>
                <ul>{k.list.map((a, i) => (
                  <li key={i}><b>{a.name}</b>, {a.business}
                    <span>{a.middle_ms != null ? `${secs(a.middle_ms)} over ${many(a.replies, "reply", "replies")}` : "not measured"}, {a.notes ? many(a.notes, "note") : "no notes"}</span></li>
                ))}</ul>
              </details>
            )}
          </article>
        );
      })}
    </div>
  );
}

/* ── the text ───────────────────────────────────────────────────────────────
 * A small part of Markdown, drawn as React elements. Nothing is ever put on the
 * page as HTML, so text saved here cannot carry a script.
 */

type Block =
  | { t: "h" | "p"; text: string }
  | { t: "ul"; items: string[] }
  | { t: "state"; items: { state: State; text: string }[] }
  | { t: "table"; rows: string[][] };

function parse(body: string): Block[] {
  const out: Block[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim(), last = out[out.length - 1];
    if (!line) continue;
    const m = ITEM.exec(line);
    if (m) {
      const item = { state: m[1] as State, text: m[2] };
      if (last?.t === "state") last.items.push(item); else out.push({ t: "state", items: [item] });
    } else if (line.startsWith("- ")) {
      if (last?.t === "ul") last.items.push(line.slice(2)); else out.push({ t: "ul", items: [line.slice(2)] });
    } else if (line.startsWith("|")) {
      if (/^[|\s:-]+$/.test(line)) continue;
      const row = line.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      if (last?.t === "table") last.rows.push(row); else out.push({ t: "table", rows: [row] });
    } else if (line.startsWith("## ")) out.push({ t: "h", text: line.slice(3) });
    else out.push({ t: "p", text: line });
  }
  return out;
}

/** For "left" and "done": only matching items, under the headings they belong to. */
function filter(blocks: Block[], view: View): Block[] {
  if (view === "all") return blocks;
  const out: Block[] = [];
  let heading: Block | null = null;
  for (const b of blocks) {
    if (b.t === "h") heading = b;
    if (b.t !== "state") continue;
    const items = b.items.filter(i => (i.state === "live") === (view === "done"));
    if (!items.length) continue;
    if (heading) { out.push(heading); heading = null; }
    out.push({ t: "state", items });
  }
  return out;
}

function inline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https:\/\/|\/|#)[^)\s]+\))/).map((x, i) => {
    if (x.startsWith("**")) return <b key={i}>{x.slice(2, -2)}</b>;
    if (x.startsWith("`")) return <code key={i}>{x.slice(1, -1)}</code>;
    const a = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x);
    if (a?.[2].startsWith("#")) return <a key={i} href={a[2]}>{a[1]}</a>;
    return a ? <a key={i} href={a[2]} target="_blank" rel="noreferrer">{a[1]}</a> : x;
  });
}

function draw(b: Block) {
  if (b.t === "h") return <h3>{inline(b.text)}</h3>;
  if (b.t === "p") return <p>{inline(b.text)}</p>;
  if (b.t === "ul") return <ul className="pj-ul">{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>;
  if (b.t === "state") return (
    <ul className="pj-items">
      {b.items.map((x, i) => (
        <li key={i}><span className={`pj-tag s-${x.state}`}>{STATES[x.state].label}</span><div>{inline(x.text)}</div></li>
      ))}
    </ul>
  );
  if (b.t !== "table") return null;
  const [head, ...rows] = b.rows;
  return (
    <div className="pj-table"><table>
      <thead><tr>{head.map((c, i) => <th key={i}>{inline(c)}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-l={head[j]}>{inline(c)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

/* ── frame ──────────────────────────────────────────────────────────────── */

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function Fig({ n, l }: { n: number | null; l: string }) {
  return <div><b>{n == null ? "–" : n.toLocaleString("en-GB")}</b><span>{l}</span></div>;
}

function Shell({ children, reader }: { children: React.ReactNode; reader?: Data["reader"] }) {
  return (
    <div className="pj">
      {/* Asked for here because the released version of the app still loads an
          older typeface, and this page has to read the same on both. */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Geist+Mono:wght@400;500&display=swap" />
      <header className="pj-top">
        <Logo size={19} />
        {reader?.master && <a className="pj-btn" href="/master">Platform</a>}
        {reader && !reader.master && (
          <button className="pj-btn" onClick={async () => {
            await fetch("/api/project", { method: "DELETE" }); window.location.reload();
          }}>Sign out</button>
        )}
      </header>
      <main>{children}</main>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.pj{--ink:#0B0B0B;--mut:#575757;--line:#E8E8E8;--shade:#F5F5F5;min-height:100vh;background:#fff;color:var(--ink);font-family:"Outfit",system-ui,sans-serif;font-size:17px;line-height:1.5}
.pj *{box-sizing:border-box}
.pj-top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px clamp(16px,4vw,40px);border-bottom:1px solid var(--line);min-height:69px}
.pj main{max-width:1000px;margin:0 auto;padding:0 clamp(16px,4vw,40px) 100px}
.pj a{color:inherit;text-underline-offset:4px}
.pj code{font-family:"Geist Mono",ui-monospace,monospace;font-size:.86em;background:var(--shade);padding:2px 5px;border-radius:5px;overflow-wrap:anywhere}
.pj-btn{min-height:44px;display:inline-flex;align-items:center;justify-content:center;padding:0 18px;border:1px solid #C9C9C9;border-radius:99px;background:#fff;color:var(--ink);font:inherit;font-size:16px;font-weight:550;cursor:pointer;text-decoration:none;white-space:nowrap}
.pj-btn:hover{border-color:var(--ink)}
.pj-btn.solid{background:var(--ink);color:#fff;border-color:var(--ink)}
.pj-btn.danger{background:#C5281A;color:#fff;border-color:#C5281A;white-space:normal}
.pj-btn:disabled{opacity:.6}
.pj :is(a,button,input,select,textarea):focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.pj :is(input,select,textarea){font:inherit;font-size:17px;min-height:48px;border:1px solid #9A9A9A;border-radius:14px;padding:0 14px;background:#fff;color:var(--ink);max-width:100%}
.pj-err{color:#B3261A;font-weight:550}

.pj-hero{padding:clamp(40px,7vw,80px) 0 32px}
.pj-hero h1{margin:0;font-size:clamp(46px,9vw,88px);font-weight:600;letter-spacing:-.045em;line-height:.98;text-wrap:balance}
.pj-hero h1 span{color:#767676}
.pj-hero p{margin:22px 0 0;font-size:19px;color:var(--mut);max-width:58ch}
.pj-hero .pj-when{margin-top:10px;font-size:16px}

.s-live{--c:#0E6B3B;--t:#E3F4EA}.s-preview{--c:#0F5FA8;--t:#E4F0FA}.s-partial{--c:#7A5200;--t:#FBF0D6}
.s-blocked{--c:#A83A0B;--t:#FDEBE1}.s-decide{--c:#6D28D9;--t:#F0E9FD}.s-todo{--c:#575757;--t:#EDEDED}
.pj-bar{display:flex;gap:3px;height:18px}.pj-bar i{background:var(--c);flex-basis:0;min-width:4px}
.pj-bar i:first-child{border-radius:6px 0 0 6px}.pj-bar i:last-child{border-radius:0 6px 6px 0}
.pj-key{display:grid;grid-template-columns:repeat(3,1fr);gap:16px 24px;margin:20px 0 40px}
.pj-key dt{display:flex;align-items:center;gap:8px;font-weight:600}.pj-key dt i{width:11px;height:11px;border-radius:3px;background:var(--c);flex:none}
.pj-key dt b{font-weight:600;color:var(--mut);font-variant-numeric:tabular-nums}.pj-key dd{margin:2px 0 0;font-size:15.5px;color:var(--mut)}

.pj-figs{display:grid;grid-template-columns:repeat(5,1fr);gap:20px;padding:26px 0;border-block:1px solid var(--line)}
.pj-figs b{display:block;font-size:38px;font-weight:550;letter-spacing:-.04em;line-height:1.05;font-variant-numeric:tabular-nums}
.pj-figs span{display:block;margin-top:6px;font-size:15.5px;line-height:1.35;color:var(--mut)}

.pj-people{margin:40px 0 0;padding:clamp(20px,4vw,32px);background:var(--shade);border-radius:22px}
.pj-people h2{margin:0;font-size:28px;font-weight:600;letter-spacing:-.03em}
.pj-people>p{margin:8px 0 18px;color:var(--mut);max-width:60ch}.pj-people>.pj-err{color:#B3261A}
.pj-people form{display:flex;gap:10px;flex-wrap:wrap}.pj-people form input{flex:1 1 180px}.pj-people form select{flex:1 1 220px}.pj-people form .pj-btn{min-height:48px}
.pj-fresh{margin-top:18px;padding:18px;background:#fff;border:1px solid var(--ink);border-radius:16px;display:grid;gap:12px}
.pj-fresh code{padding:10px 12px;font-size:15px}.pj-fresh div{display:flex;gap:10px;flex-wrap:wrap}.pj-fresh p{margin:0;font-size:15.5px;color:var(--mut)}
.pj-list{list-style:none;margin:20px 0 0;padding:0}
.pj-list li{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 0;border-top:1px solid #DCDCDC}
.pj-list b{display:block;font-weight:600;overflow-wrap:anywhere}.pj-list span{display:block;font-size:15.5px;color:var(--mut)}
.pj-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.pj-acts select{min-height:44px;font-size:16px}

.pj-guide{padding:clamp(40px,7vw,80px) 0 20px}.pj-guide h1{margin:0 0 20px;font-size:clamp(42px,7vw,68px);font-weight:600;letter-spacing:-.045em;line-height:1;text-wrap:balance}
.pj-guide h3{margin:38px 0 8px;font-size:26px;font-weight:600;letter-spacing:-.03em}.pj-guide p{margin:0 0 14px;max-width:62ch;font-size:18.5px}.pj-guide .pj-ul{font-size:18.5px;max-width:62ch}
.pj-hero h2{margin:0;font-size:clamp(36px,6vw,56px);font-weight:600;letter-spacing:-.045em;line-height:1}.pj-hero h2 span{color:#767676}.pj-hero.second{border-top:1px solid var(--line);margin-top:28px;padding-top:44px}
.pj-people .pj-msgs{list-style:none;margin:0;padding:0}.pj-msgs li{padding:18px 0;border-top:1px solid #DCDCDC}.pj-msgs li:first-child{border-top:0}.pj-msgs span{font-size:15.5px;color:var(--mut)}
.pj-msgs p{margin:4px 0 10px;max-width:62ch;white-space:pre-wrap;overflow-wrap:anywhere}.pj-ans{background:#fff;border-radius:16px;padding:14px 16px;margin-bottom:12px}.pj-ans p{margin:2px 0 0}
.pj-msgs form textarea{flex:1 1 100%;min-height:110px;padding:12px 14px}.pj-people details{margin-top:12px}.pj-people summary{cursor:pointer;min-height:44px;padding:10px 0;font-weight:550}
.pj-alerts{margin-top:20px;padding-top:20px;border-top:1px solid #DCDCDC}.pj-alerts h3{margin:0 0 10px;font-size:20px;font-weight:600}.pj-alerts textarea{display:block;width:100%;min-height:90px;padding:12px 14px;margin:0 0 12px}.pj-alerts>.pj-btn{margin-top:12px}.pj-alerts p{margin:10px 0 0;color:var(--mut);max-width:60ch}
.pj-float{position:fixed;right:16px;bottom:max(16px,env(safe-area-inset-bottom));z-index:6;min-height:52px;padding:0 24px;border:2px solid #fff}
.pj-ask{border:0;padding:0;border-radius:24px;width:min(520px,calc(100vw - 24px));color:var(--ink);background:#fff}.pj-ask::backdrop{background:rgba(0,0,0,.5)}
.pj-ask-in{padding:26px 22px;display:grid;gap:16px}.pj-ask h2{margin:0;font-size:30px;font-weight:600;letter-spacing:-.035em}.pj-ask p{margin:0}.pj-ask textarea{width:100%;min-height:150px;padding:14px;line-height:1.45}.pj-ask-in>div:last-child{display:flex;gap:10px;flex-wrap:wrap}.pj-ask .pj-seg{justify-self:start}

.pj-nav{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid var(--line);margin-top:40px;padding:12px 0;display:flex;gap:16px;align-items:center}
.pj-seg{display:flex;flex:none;border:1px solid #C9C9C9;border-radius:99px;padding:3px}
.pj-seg button{min-height:40px;border:0;background:none;border-radius:99px;padding:0 15px;font:inherit;font-size:16px;font-weight:550;color:var(--mut);cursor:pointer}
.pj-seg button[aria-pressed=true]{background:var(--ink);color:#fff}
.pj-rail{display:flex;gap:20px;overflow-x:auto;min-width:0;scrollbar-width:none}.pj-rail::-webkit-scrollbar{display:none}
.pj-rail a{white-space:nowrap;font-size:16px;color:var(--mut);text-decoration:none;padding:11px 0}.pj-rail a:hover{color:var(--ink);text-decoration:underline}

.pj-sec{padding:56px 0 0;scroll-margin-top:60px}
.pj-sec>header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.pj-sec h2{margin:0;font-size:clamp(32px,5vw,44px);font-weight:600;letter-spacing:-.04em;line-height:1.05}
.pj-sec>header .pj-btn{margin-left:auto}
.pj-lock{font-size:15px;font-weight:600;padding:4px 10px;border-radius:99px;background:var(--ink);color:#fff}
.pj-sec h3{margin:34px 0 8px;font-size:22px;font-weight:600;letter-spacing:-.025em}
.pj-sec p{margin:0 0 14px;max-width:68ch}
.pj-ul{margin:0 0 16px;padding-left:20px;max-width:68ch}.pj-ul li{margin:6px 0}
.pj-items{list-style:none;margin:0 0 16px;padding:0;border-top:1px solid var(--line)}
.pj-items li{display:grid;grid-template-columns:112px 1fr;gap:18px;padding:13px 0;border-bottom:1px solid var(--line);align-items:start}
.pj-items li>div{max-width:68ch;overflow-wrap:anywhere}
.pj-tag{justify-self:start;font-size:14.5px;font-weight:600;line-height:1.3;padding:3px 9px;border-radius:7px;background:var(--t);color:var(--c);white-space:nowrap}
.pj-table{margin:6px 0 20px}.pj-table table{width:100%;border-collapse:collapse}
.pj-table :is(th,td){text-align:left;vertical-align:top;padding:12px 18px 12px 0;border-bottom:1px solid var(--line)}
.pj-table th{font-size:15.5px;font-weight:600;color:var(--mut)}.pj-table td{overflow-wrap:anywhere}.pj-table td:first-child{font-weight:600}
.pj-plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:6px 0 28px}
.pj-plans>div{border:1px solid #C9C9C9;border-radius:20px;padding:22px}
.pj-plans b{display:block;font-weight:600}.pj-plans strong{font-size:40px;font-weight:600;letter-spacing:-.04em;line-height:1.2}.pj-plans span{color:var(--mut);margin-left:7px}
.pj-plans ul{margin:12px 0 0;padding-left:18px;font-size:16px;color:var(--mut)}
.pj-agents{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:6px 0 28px;align-items:start}
.pj-agents article{border:1px solid #C9C9C9;border-radius:20px;padding:22px}
.pj-agents h4{margin:0;font-size:22px;font-weight:600;letter-spacing:-.025em}.pj-agents h5{margin:16px 0 2px;font-size:16px;font-weight:600}
.pj-agents p{margin:0}.pj-agents .pj-time{margin-top:6px;color:var(--mut)}
.pj-time strong{display:block;font-size:38px;font-weight:550;letter-spacing:-.04em;line-height:1.15;color:var(--ink);font-variant-numeric:tabular-nums}.pj-time .none{font-size:24px;line-height:1.6;letter-spacing:-.025em}
.pj-agents .pj-small{margin-top:6px;font-size:15.5px;color:var(--mut)}
.pj-agents details{margin-top:14px;border-top:1px solid var(--line)}.pj-agents summary{cursor:pointer;padding:12px 0;min-height:44px;font-weight:550}
.pj-agents ul{list-style:none;margin:0;padding:0}.pj-agents li{padding:9px 0;border-top:1px solid var(--line)}.pj-agents li b{font-weight:600}.pj-agents li span{display:block;font-size:15.5px;color:var(--mut)}
.pj-designs{display:grid;grid-template-columns:repeat(5,1fr);gap:18px 14px;margin:6px 0 32px}
.pj-designs p{grid-column:1/-1;margin:0}
.pj-designs a{display:block;text-decoration:none}.pj-designs img{display:block;width:100%;height:auto;border:1px solid #C9C9C9;border-radius:16px;background:var(--shade)}
.pj-designs b{display:block;margin-top:8px;font-weight:600;line-height:1.3}.pj-designs a:hover img{border-color:var(--ink)}.pj-designs a:hover b{text-decoration:underline}
.pj-edit textarea{display:block;width:100%;min-height:380px;padding:14px;font-family:"Geist Mono",ui-monospace,monospace;font-size:16px;line-height:1.5;margin-bottom:12px}
.pj-edit .pj-btn{margin-right:8px}

.pj-door{max-width:430px;margin:0 auto;padding:clamp(56px,14vh,130px) 0;display:grid;gap:12px;justify-items:start}
.pj-door h1{margin:0;font-size:52px;font-weight:600;letter-spacing:-.045em;line-height:1}
.pj-door p{margin:0 0 8px;color:var(--mut)}.pj-door p.pj-err{color:#B3261A;margin:0}.pj-door label{font-weight:600}
.pj-door input{width:100%;font-family:"Geist Mono",ui-monospace,monospace}.pj-door .solid{width:100%;min-height:50px}.pj-door a{padding:10px 0}

@media (max-width:720px){
  .pj-key{grid-template-columns:1fr 1fr;gap:14px 16px}.pj-figs{grid-template-columns:1fr 1fr}
  .pj-nav{flex-direction:column;align-items:stretch;gap:4px;padding:10px 0 4px}.pj-seg button{flex:1;padding:0 6px}
  .pj-sec{scroll-margin-top:118px}
  .pj-items li{grid-template-columns:1fr;gap:7px}
  .pj-table thead{display:none}.pj-table tr{display:block;padding:12px 0;border-bottom:1px solid var(--line)}
  .pj-table td{display:block;border:0;padding:2px 0}
  .pj-table td:not(:first-child)::before{content:attr(data-l) ": ";color:var(--mut)}
  .pj-people form>*{flex:1 1 100%}
  .pj-designs{grid-template-columns:1fr 1fr}.pj-agents{grid-template-columns:1fr}
}
`;
