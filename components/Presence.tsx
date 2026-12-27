"use client";

/**
 * The receptionist, large. Each of the three looks is its own scene rather
 * than three pictures dropped into the same frame:
 *
 *   simple    a poster: the business's colour, one disc in its second colour,
 *             and the figure sitting on the desk that carries its name
 *   portrait  the photograph, edge to edge, reacting to the conversation
 *   photo     the business's own person in an arch, over a nameplate, the way
 *             a front desk introduces its staff. The frame does the work, so
 *             an ordinary phone picture still looks looked-after.
 *
 * Colours come from the page: --c, --c2, --desk, --desk-ink and --fig.
 */

import { Guide, useMoodPose, type Mood } from "@/components/Guide";
import { LiveFace } from "@/components/LiveFace";
import { tradeFor, lookImage, type Look } from "@/lib/looks";

export function SeatedFigure({ look, mood, sector, height }: {
  look?: Look; mood: Mood; sector?: string; height: number;
}) {
  const pose = useMoodPose(mood, look?.still);
  return (
    <span className={`ps-sit ${look?.still ? "gd-quiet" : ""}`} style={{ "--h": `${height}px` } as React.CSSProperties} aria-hidden>
      <Guide seated pose={pose} color="var(--fig)" accent="var(--prop)" height={height}
             figure={look?.figure} cover={look?.cover} trade={tradeFor(sector)} />
    </span>
  );
}

export function Presence({ look, mood, name, business, sector, note, figureHeight = 250, className }: {
  look?: Look; mood: Mood; name: string; business: string; sector?: string;
  /** The line under the name. */
  note?: string;
  figureHeight?: number; className?: string;
}) {
  const kind = lookImage(look) ? look!.style : "simple";
  const plate = (
    <div className="ps-plate">
      <b>{name}</b>
      <small><i className={mood === "thinking" ? "busy" : ""} />{note ?? business}</small>
    </div>
  );
  return (
    <div className={`ps ps-${kind} ${className ?? ""}`}>
      {kind === "simple" && <><span className="ps-disc" aria-hidden /><SeatedFigure look={look} mood={mood} sector={sector} height={figureHeight} />{plate}</>}
      {kind === "portrait" && <><LiveFace look={look!} mood={mood} name={name} />{plate}</>}
      {kind === "photo" && <>
        <span className="ps-disc" aria-hidden />
        <span className={`ps-arch ${mood === "thinking" ? "busy" : ""}`}><LiveFace look={look!} mood={mood} name={name} /></span>
        {plate}
      </>}
    </div>
  );
}

export const PRESENCE_CSS = `
.ps { position: relative; overflow: hidden; isolation: isolate; }
.ps-plate b { display: block; }
.ps-plate small { display: flex; align-items: center; gap: 7px; }
.ps-plate small i { width: 7px; height: 7px; border-radius: 50%; background: #2FD06E; flex: none; }
.ps-plate small i.busy { animation: psBusy .9s ease-in-out infinite alternate; }
@keyframes psBusy { to { opacity: .25; } }

/* The seat is 64% of the way down the drawing, so the rest hangs below the edge. */
.ps-sit { position: absolute; z-index: 2; bottom: calc(var(--h) * -.36); inset-inline-start: 8px; pointer-events: none; display: block; }
[dir="rtl"] .ps-sit { transform: scaleX(-1); }

.ps-simple { background: var(--c); display: flex; flex-direction: column; justify-content: flex-end; }
.ps-simple .ps-disc { position: absolute; z-index: -1; width: 128%; aspect-ratio: 1; border-radius: 50%; background: var(--c2); inset-inline-start: 34%; top: 14%; }
.ps-simple .ps-plate { position: relative; background: var(--desk); color: var(--desk-ink); min-height: 84px; display: grid; align-content: center; gap: 2px; padding: 12px 18px; }
.ps-simple .ps-sit { bottom: calc(84px - var(--h) * .36); }
.ps-simple .ps-plate b { font-size: 22px; font-weight: 760; letter-spacing: -.035em; line-height: 1.1; }
.ps-simple .ps-plate small { font-size: 13.5px; opacity: .82; }

.ps-portrait .ps-plate { position: absolute; inset-inline: 0; bottom: 0; padding: 70px 20px 18px; color: #fff; background: linear-gradient(to top, rgba(8,8,16,.72), rgba(8,8,16,0)); }
.ps-portrait .ps-plate b, .ps-photo .ps-plate b { font-family: var(--serif, Georgia, serif); font-weight: 400; font-size: 32px; line-height: 1.05; }
.ps-portrait .ps-plate small { font-size: 13.5px; margin-top: 4px; opacity: .92; }

.ps-photo { background: color-mix(in oklab, var(--c) 11%, #fff); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 26px 20px; }
.ps-photo .ps-disc { position: absolute; z-index: -1; width: 120%; aspect-ratio: 1; border-radius: 50%; left: -10%; top: 46%; background: color-mix(in oklab, var(--c2) 26%, #fff); }
.ps-arch { position: relative; width: min(214px, 76%); aspect-ratio: 4 / 5; flex: none; border-radius: 999px 999px 26px 26px; overflow: hidden;
  outline: 2px solid var(--c); outline-offset: 6px; box-shadow: 0 26px 40px -26px rgba(11,11,20,.55); transition: outline-color .3s; }
.ps-arch.busy { outline-color: var(--c2); }
.ps-photo .ps-plate { text-align: center; color: #0B0B14; }
.ps-photo .ps-plate small { justify-content: center; font-size: 13.5px; color: #55556A; margin-top: 4px; }
`;
