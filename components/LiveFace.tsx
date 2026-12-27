"use client";

/**
 * A realistic portrait that reacts to the conversation.
 *
 * Each of these is the same photograph with only the face changed: attentive
 * while the customer types, looking away while the reply is written, a wider
 * smile when it lands. They line up to the pixel, so fading between them
 * reads as one person changing expression rather than a slideshow.
 *
 * Only for our own generated cast. A photo the business uploads is a real
 * person and is never animated or altered: putting expressions on somebody's
 * face that they did not make is not ours to do.
 */

import { useEffect, useState } from "react";
import { EXPRESSIVE, lookImage, type Look } from "@/lib/looks";
import { useReducedMotion, type Mood } from "@/components/Guide";

const FRAMES = ["calm", "think", "smile"] as const;
type Frame = (typeof FRAMES)[number] | "base";

export function LiveFace({ look, mood, name, closeUp }: {
  look: Look; mood: Mood; name: string;
  /** Crop in on the face, for a tile too small for a head and shoulders. */
  closeUp?: boolean;
}) {
  const reduce = useReducedMotion() || !!look.still;
  const src = lookImage(look) ?? "";
  const moves = !reduce && look.style === "portrait" && EXPRESSIVE.includes(look.src ?? "");

  // The portrait itself is a friendly open smile: a hello on arrival, and
  // again now and then so the face is not frozen between messages.
  const [hello, setHello] = useState(true);
  useEffect(() => {
    if (!moves || mood !== "idle") return;
    let off = window.setTimeout(() => setHello(false), 2600);
    const id = window.setInterval(() => {
      setHello(true);
      off = window.setTimeout(() => setHello(false), 2200);
    }, 9000);
    return () => { clearInterval(id); clearTimeout(off); };
  }, [moves, mood]);

  const frame: Frame = !moves ? "base"
    : mood === "thinking" ? "think"
    : mood === "listening" ? "calm"
    : mood === "replied" || mood === "booked" ? "smile"
    : hello ? "base" : "calm";

  return (
    <span className={`lf ${closeUp && look.style === "portrait" ? "close" : ""} ${moves ? "moves" : ""}`}>
      <img src={src} alt={name} />
      {moves && FRAMES.map(f => (
        <img key={f} src={`/agents/${look.src}-${f}.jpg`} alt="" aria-hidden className={frame === f ? "on" : ""} />
      ))}
    </span>
  );
}

export const LIVE_FACE_CSS = `
.lf { position: absolute; inset: 0; overflow: hidden; display: block; }
.lf img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 22%; display: block; }
.lf img + img { opacity: 0; transition: opacity .45s ease; }
.lf img + img.on { opacity: 1; }
.lf.close { transform: scale(1.85); transform-origin: 50% 34%; }
`;
