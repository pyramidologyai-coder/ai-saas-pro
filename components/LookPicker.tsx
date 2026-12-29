"use client";

/**
 * Choose how an AI employee looks: the drawn figure, one of the realistic
 * portraits, or a photo of your own. Used in the dashboard, and meant for the
 * signup Brand step too, so both offer exactly the same three choices.
 *
 * It only edits a value. Saving is the caller's job, because signup saves with
 * the new business and the dashboard saves one agent at a time.
 */
import { useRef, useState } from "react";
import { AgentFace } from "@/components/AgentFace";
import { PORTRAITS, photoToDataUrl, type Cover, type Figure, type Look, type LookStyle, type Trade } from "@/lib/looks";

const TABS: { id: LookStyle; label: string; note: string }[] = [
  { id: "simple", label: "Simple", note: "A drawn figure in your colour" },
  { id: "portrait", label: "Realistic", note: "A professional portrait" },
  { id: "photo", label: "Your photo", note: "Your real front-desk person" },
];

/**
 * The four people the simple figure can be. A covering belongs to one figure
 * each, which is why this is a list of pairs rather than two free choices.
 */
const PEOPLE: { figure: Figure; cover?: Cover; label: string }[] = [
  { figure: "man", label: "Man" },
  { figure: "woman", label: "Woman" },
  { figure: "man", cover: "shemagh", label: "Man, shemagh" },
  { figure: "woman", cover: "hijab", label: "Woman, hijab" },
];

/** What the simple figure carries, in words, for the note under the picker. */
const CARRIES: Record<Trade, string> = {
  clinic: "a stethoscope", salon: "scissors", kitchen: "a chef's hat",
  fitness: "a headband", support: "a headset", desk: "a name badge",
};

export function LookPicker({ value, onChange, name, color, trade = "desk" }: {
  value: Look; onChange: (l: Look) => void; name: string; color: string;
  /** The business's line of work, so the preview is dressed as it will be. */
  trade?: Trade;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  // Remembered across tabs, so trying a portrait and coming back to Simple
  // does not quietly swap the woman for the man.
  const [figure, setFigure] = useState<Figure>(value.figure ?? "man");
  const [cover, setCover] = useState<Cover | undefined>(value.cover);
  // Movement is a setting of the agent, not of one look, so it survives
  // switching between Simple, a portrait and a photo.
  const still = value.still ? { still: true } : {};
  const simple = (f: Figure, c: Cover | undefined = cover): Look => ({
    style: "simple", ...(f === "woman" ? { figure: "woman" as const } : {}), ...(c ? { cover: c } : {}), ...still,
  });
  const [err, setErr] = useState("");
  const [photo, setPhoto] = useState<string | null>(value.style === "photo" ? value.src ?? null : null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr("");
    if (!file.type.startsWith("image/")) { setErr("That isn't an image. Try a JPG or PNG."); return; }
    try {
      const src = await photoToDataUrl(file);
      setPhoto(src);
      onChange({ style: "photo", src, ...still });
    } catch {
      setErr("Couldn't read that image. Try another.");
    }
  }

  return (
    <div className="lp">
      <div className="lp-tabs" role="radiogroup" aria-label="Look">
        {TABS.map(t => {
          const on = value.style === t.id;
          const sample: Look =
            t.id === "simple" ? simple(figure) :
            t.id === "portrait" ? (value.style === "portrait" ? value : { style: "portrait", src: PORTRAITS[0].key }) :
            photo ? { style: "photo", src: photo } : { style: "simple" };
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on}
              className={`lp-tab ${on ? "on" : ""}`}
              onClick={() => {
                if (t.id === "simple") onChange(simple(figure));
                else if (t.id === "portrait") onChange(value.style === "portrait" ? value : { style: "portrait", src: PORTRAITS[0].key, ...still });
                else if (photo) onChange({ style: "photo", src: photo, ...still });
                else fileRef.current?.click();
              }}>
              {t.id === "photo" && !photo
                ? <span className="lp-up" aria-hidden><svg viewBox="0 0 24 24"><path d="M12 16V5M7 10l5-5 5 5M5 19h14" /></svg></span>
                : <AgentFace look={sample} name={name} color={color} size={64} radius={18} trade={trade} />}
              <b>{t.label}</b>
              <small>{t.note}</small>
            </button>
          );
        })}
      </div>

      {value.style === "simple" && (
        <div className="lp-who" role="radiogroup" aria-label="Figure">
          {PEOPLE.map(p => {
            const on = figure === p.figure && cover === p.cover;
            return (
              <button key={p.label} type="button" role="radio" aria-checked={on}
                className={on ? "on" : ""}
                onClick={() => { setFigure(p.figure); setCover(p.cover); onChange(simple(p.figure, p.cover)); }}>
                <AgentFace look={{ ...simple(p.figure, p.cover), still: true }} name={name} color={color} size={44} radius={13} trade={trade} />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {value.style === "portrait" && (
        <div className="lp-cast">
          {PORTRAITS.map(p => (
            <button key={p.key} type="button" aria-pressed={value.src === p.key}
              className={value.src === p.key ? "on" : ""}
              onClick={() => onChange({ style: "portrait", src: p.key, ...still })}>
              <img src={`/agents/${p.key}-portrait.jpg`} alt="" />
              <span>{p.note}</span>
            </button>
          ))}
        </div>
      )}

      {value.style === "photo" && (
        <button type="button" className="lp-change" onClick={() => fileRef.current?.click()}>
          Choose a different photo
        </button>
      )}

      <label className="lp-move">
        <input type="checkbox" checked={!value.still}
               onChange={e => onChange(e.target.checked ? (({ still: _s, ...rest }) => rest)(value) : { ...value, still: true })} />
        <span className="lp-sw" aria-hidden />
        <span>
          <b>Movement</b>
          <small>{value.still
            ? "Off. The figure stands still on your page."
            : "Waves hello, reacts to the chat, and gives a small jump as customers scroll."}</small>
        </span>
      </label>

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
             onChange={e => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {err && <p className="lp-err">{err}</p>}
      <p className="lp-note">
        {value.style === "photo"
          ? "Use a photo of someone who agreed to it. It is shown to your customers as the receptionist."
          : value.style === "portrait"
            ? "The name stays yours. The portrait is only the face."
            : `Drawn in your brand colour, carrying ${CARRIES[trade]} for your line of work. It waves hello, listens while your customer types, and celebrates a booking.`}
      </p>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
.lp { display: grid; gap: 12px; }
.lp-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lp-tab {
  display: grid; justify-items: center; gap: 4px; padding: 14px 10px 12px; border-radius: 16px; cursor: pointer;
  background: #fff; border: 1px solid #E8E8E8; font-family: inherit; color: #0B0B0B; text-align: center;
  transition: border-color .2s, box-shadow .2s, transform .45s cubic-bezier(.34,1.35,.64,1);
}
.lp-tab:hover { border-color: #0B0B0B; transform: translateY(-2px); }
.lp-tab.on { border-color: #0B0B0B; box-shadow: 0 0 0 1px #0B0B0B, 0 12px 24px -16px rgba(0,0,0,.6); }
.lp-tab b { font-size: 17px; font-weight: 600; letter-spacing: -.015em; margin-top: 6px; }
.lp-tab small { font-size: 14.5px; color: #575757; line-height: 1.3; }
.lp-up { width: 64px; height: 64px; border-radius: 18px; border: 1.5px dashed #CCCCCC; display: grid; place-items: center; color: #575757; }
.lp-up svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.lp-who { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.lp-who button {
  display: flex; align-items: center; gap: 12px; padding: 8px 12px 8px 8px; border-radius: 14px; cursor: pointer;
  background: #fff; border: 1px solid #E8E8E8; font-family: inherit; font-size: 16px; font-weight: 550; color: #0B0B0B; text-align: start; line-height: 1.2;
  transition: border-color .2s, box-shadow .2s;
}
.lp-who button:hover { border-color: #0B0B0B; }
.lp-who button.on { border-color: #0B0B0B; box-shadow: 0 0 0 1px #0B0B0B; }
.lp-cast { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.lp-cast button {
  position: relative; padding: 0; border: 0; border-radius: 14px; overflow: hidden; cursor: pointer; aspect-ratio: 4/5; background: #F5F5F5;
  box-shadow: 0 0 0 1px #E8E8E8; transition: box-shadow .2s, transform .45s cubic-bezier(.34,1.35,.64,1);
}
.lp-cast button:hover { transform: translateY(-2px); }
.lp-cast button.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0B0B0B; }
.lp-cast img { width: 100%; height: 100%; object-fit: cover; object-position: center 22%; display: block; }
.lp-cast span { position: absolute; left: 6px; right: 6px; bottom: 6px; padding: 3px 6px; border-radius: 8px; background: rgba(255,255,255,.9); font-size: 14.5px; font-weight: 600; color: #0B0B0B; }
.lp-change { justify-self: start; height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid #E8E8E8; background: #fff; font-weight: 600; font-size: 13.5px; font-family: inherit; cursor: pointer; }
.lp-change:hover { border-color: #0B0B0B; }
/* Named through .lp twice over: the forms this sits in style their own labels,
   spans and inputs, and had squashed the switch to nothing. */
.lp label.lp-move { display: flex; align-items: center; gap: 12px; padding: 14px 16px; margin: 0; border: 1px solid #E8E8E8; border-radius: 16px; cursor: pointer; }
.lp label.lp-move input { position: absolute; opacity: 0; pointer-events: none; }
.lp label.lp-move .lp-sw { display: block; margin: 0; width: 44px; height: 26px; border-radius: 99px; background: #CCCCCC; position: relative; flex: none; transition: background .2s; }
.lp label.lp-move .lp-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform .3s cubic-bezier(.34,1.35,.64,1); }
.lp label.lp-move input:checked + .lp-sw { background: #0B0B0B; }
.lp label.lp-move input:checked + .lp-sw::after { transform: translateX(18px); }
.lp label.lp-move input:focus-visible + .lp-sw { outline: 2px solid #0B0B0B; outline-offset: 2px; }
.lp-move b { display: block; font-size: 16px; font-weight: 600; color: #0B0B0B; }
.lp-move small { display: block; font-size: 15px; font-weight: 400; line-height: 1.4; color: #575757; margin-top: 1px; }
.lp-err { margin: 0; font-size: 14px; color: #D93A2B; }
.lp-note { margin: 0; font-size: 14.5px; color: #575757; line-height: 1.45; }
@media (max-width: 520px) { .lp-tabs { grid-template-columns: 1fr; } .lp-tab { grid-template-columns: auto 1fr; justify-items: start; text-align: start; column-gap: 12px; } .lp-tab > :first-child { grid-row: span 2; } .lp-tab small { grid-column: 2; } .lp-cast { grid-template-columns: repeat(2, 1fr); } }
`;
