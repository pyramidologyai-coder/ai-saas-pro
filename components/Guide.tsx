"use client";

/**
 * The simple figure as a character that moves, for Automology's own pages.
 *
 * Same proportions as the mark and the Simple look (circle head, five lines),
 * but with every limb on its own pivot so it can take a pose: wave, walk,
 * crouch, jump, point, look. Poses are attributes, not animations baked into
 * the drawing, so whatever places the figure decides what it does and when.
 *
 * Used sparingly on purpose. A figure on every button is a toy; one that
 * climbs onto the button you are about to press, and jumps when you press it,
 * is a reason to remember the page. The rule: only the primary action of a
 * screen gets one.
 *
 * Everything is decorative (aria-hidden, no pointer events), and with reduced
 * motion the figure simply stands where it would end up.
 */

import { useEffect, useRef, useState } from "react";
import type { Cover, Figure, Trade } from "@/lib/looks";

export type GuidePose = "idle" | "wave" | "walk" | "crouch" | "cheer" | "hop" | "bounce" | "point" | "look" | "think";

export function Guide({ pose = "idle", seated, color = "#3A2EFF", height = 44, figure = "man", cover, trade, accent, className, style }: {
  pose?: GuidePose;
  /** Sitting on an edge, legs over the front. Poses then only move the upper body. */
  seated?: boolean; color?: string; height?: number;
  /** Long hair for the woman; the man is the original five lines. */
  figure?: Figure;
  /** A shemagh and iqal, or a hijab, drawn as cloth framing the face. */
  cover?: Cover;
  /** What it carries for the business's line of work. None on Automology's own pages. */
  trade?: Trade;
  /** A second colour for what it carries. Drawn large in one colour, a
      stethoscope reads as a pair of arms holding the head. */
  accent?: string;
  className?: string; style?: React.CSSProperties;
}) {
  // The viewBox is cropped to the feet, so the figure stands exactly on
  // whatever edge it is placed on rather than hovering above it. A hat reaches
  // above it, which overflow: visible allows.
  //
  // Each prop sits in the group that moves with it: hair and hats turn with
  // the head, scissors stay in the right hand when it waves, a stethoscope or
  // lanyard rides on the body. That way every pose works with every trade
  // without a single extra rule.
  //
  // A covering is the same colour as the head, so the face is given a thin
  // white edge to stand out from the cloth around it; without it the head
  // just becomes a bigger blob. Props drawn in the figure's colour that would
  // vanish against the cloth (stethoscope tubes, the headset) switch to white.
  const covered = !!cover;
  const prop = accent ?? (covered ? "#fff" : "currentColor");
  //
  // Arms and legs are two segments each, bending at the elbow and knee. Left
  // straight they draw exactly the original five lines, so the mark is
  // unchanged; bent, the figure can sit, or put a hand to its chin.
  return (
    <svg className={`gd ${className ?? ""}`} data-pose={pose} data-seat={seated ? "" : undefined} viewBox="0 6 120 172"
         width={Math.round(height * 120 / 172)} height={height}
         style={{ color, overflow: "visible", ...style }} aria-hidden focusable="false">
      <g className="gd-all">
        <g className="gd-top">
        <g className="gd-head"><g className="gd-gaze">
          {figure === "woman" && !covered && <path fill="currentColor" d={HAIR} />}
          {cover === "shemagh" && <path fill="currentColor" d={SHEMAGH} />}
          {cover === "hijab" && <path fill="currentColor" d={HIJAB} />}
          <circle cx="60" cy="28" r="17" fill="currentColor"
                  {...(covered || (accent && figure === "woman") ? { stroke: accent ?? "#fff", strokeWidth: 2.4 } : {})} />
          {/* The iqal: black cords with a white edge, so they show on a dark
              brand colour as well as a light one. */}
          {cover === "shemagh" && <g fill="none" strokeLinecap="round">
            <g stroke="#fff" strokeWidth="6"><path d={IQAL[0]} /><path d={IQAL[1]} /></g>
            <g stroke="#0B0B14" strokeWidth="3.4"><path d={IQAL[0]} /><path d={IQAL[1]} /></g></g>}
          {trade === "kitchen" && !covered && <g fill="currentColor"><rect x="46" y="3" width="28" height="7" rx="2" />
            <circle cx="49" cy="-2" r="7.5" /><circle cx="60" cy="-6" r="9" /><circle cx="71" cy="-2" r="7.5" /></g>}
          {trade === "support" && <g>
            <path d={figure === "woman" || covered ? "M35 30A25 25 0 0 1 85 30" : "M38 30A22 22 0 0 1 82 30"}
                  fill="none" stroke={prop} strokeWidth="4.5" strokeLinecap="round" />
            <rect x={figure === "woman" || covered ? 31 : 34} y="24" width="8" height="14" rx="3" fill={prop} />
            <rect x={figure === "woman" || covered ? 81 : 78} y="24" width="8" height="14" rx="3" fill={prop} />
            <path d="M40 38C40 46 46 49 53 49" fill="none" stroke={prop} strokeWidth="4" strokeLinecap="round" /></g>}
          {trade === "fitness" && !covered && <path d="M43.6 22.5Q60 17 76.4 22.5" fill="none" stroke={accent ?? "#fff"} strokeWidth="5" />}
        </g></g>
        <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" fill="none">
          <path d="M60 50V110" />
          <g className="gd-al">
            <path d="M60 64V83" />
            <path className="gd-el" d="M60 83V102" />
          </g>
          <g className="gd-ar">
            <path d="M60 64V83" />
            <g className="gd-er">
            <path d="M60 83V102" />
            {trade === "salon" && <g className="gd-tool" transform="translate(60 104) rotate(24) scale(1.5)" strokeWidth="2.6" stroke={accent ?? "currentColor"}>
              <circle cx="-4.5" cy="3" r="3.6" /><circle cx="4.5" cy="3" r="3.6" /><path d="M-2.4 0L5-14M2.4 0L-5-14" /></g>}
            </g>
          </g>
        </g>
        {trade === "clinic" && <g>
          <path d="M45 42C44 58 50 66 60 66C70 66 76 58 75 42" fill="none" stroke={prop} strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="45" cy="41" r="3.2" fill={prop} /><circle cx="75" cy="41" r="3.2" fill={prop} />
          <path d="M60 66V80" stroke={accent ?? "#fff"} strokeWidth="3" strokeLinecap="round" />
          <circle cx="60" cy="84" r="7" fill="#fff" stroke={accent ?? "currentColor"} strokeWidth="3" /></g>}
        {trade === "desk" && <g>
          <path d="M53 50L60 70L67 50" fill="none" stroke={accent ?? "#fff"} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="54" y="69" width="12" height="15" rx="2.5" fill="#fff" stroke={accent ?? "currentColor"} strokeWidth="2.5" /></g>}
        </g>
        <g stroke="currentColor" strokeWidth="11" strokeLinecap="round" fill="none">
          <g className="gd-ll"><path d="M60 110V140" /><path className="gd-kl" d="M60 140V170" /></g>
          <g className="gd-lr"><path d="M60 110V140" /><path className="gd-kr" d="M60 140V170" /></g>
        </g>
      </g>
    </svg>
  );
}

/**
 * Coverings, drawn behind the head like the hair. The shemagh falls straight
 * from a squared crown to the shoulders, the way it does under an iqal; the
 * hijab is rounder and closer, wrapping under the chin onto the chest.
 */
const SHEMAGH = "M40 27C40 10 49 4 60 4C71 4 80 10 80 27L87 62C81 64 73 60 69 53L51 53C47 60 39 64 33 62Z";
const IQAL = ["M41.5 10.5Q60 3.5 78.5 10.5", "M41.5 15.5Q60 8.5 78.5 15.5"];
const HIJAB = "M38 30C38 12 48 5 60 5C72 5 82 12 82 30C82 42 86 52 90 62C80 66 70 62 60 62C50 62 40 66 30 62C34 52 38 42 38 30Z";

/** Shoulder-length hair, drawn behind the head so the face stays a clean circle. */
const HAIR = "M42 30C41 13 49 7 60 7C71 7 79 13 78 30C78 40 82 50 84 58C80 60 74 58 71 52L60 46L49 52C46 58 40 60 36 58C38 50 42 40 42 30Z";

export function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(m.matches);
    const on = () => setReduce(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduce;
}

/** Runs once, the first time the element is properly on screen. */
function useFirstSight<T extends Element>(ref: React.RefObject<T>, cb: () => void) {
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !done.current) { done.current = true; cb(); io.disconnect(); }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/**
 * A primary button with the figure living on it.
 *
 * When the button first comes into view the figure peeks over it from behind,
 * then hops up and stands on top. Hovering makes it crouch, ready. Pressing
 * makes it jump, and the action runs a beat later so the jump is seen; the
 * delay is under half a second and is skipped entirely with reduced motion.
 */
export function PerchButton({ href, className, onGo, color, say, children }: {
  href: string; className: string; color?: string;
  /** A few words it says while it waves, and when the button is hovered. */
  say?: string;
  /** What pressing does. Without it, the link is followed. */
  onGo?: () => void;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const wrap = useRef<HTMLSpanElement>(null);
  // y is how far below the button's top edge the figure's feet are: 40 is
  // hidden behind the button, 0 is standing on it.
  const [y, setY] = useState(40);
  // Hidden until its entrance, because a figure taller than the button would
  // otherwise show its head above it while it waits.
  const [shown, setShown] = useState(false);
  const [talk, setTalk] = useState(false);
  const [pose, setPose] = useState<GuidePose>("idle");
  const [front, setFront] = useState(false);
  const [settled, setSettled] = useState(false);
  const [speed, setSpeed] = useState(".5s cubic-bezier(.22,1,.36,1)");
  const timers = useRef<number[]>([]);

  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useFirstSight(wrap, () => {
    setShown(true);
    if (reduce) { setY(0); setFront(true); setSettled(true); return; }
    later(150, () => { setSpeed(".6s cubic-bezier(.22,1,.36,1)"); setY(20); setPose("look"); });
    later(1250, () => { setSpeed(".14s ease-out"); setY(24); setPose("crouch"); });
    later(1420, () => { setSpeed(".24s cubic-bezier(.2,.8,.3,1)"); setY(-24); setFront(true); setPose("cheer"); });
    later(1660, () => { setSpeed(".2s cubic-bezier(.5,0,.75,0)"); setY(0); setPose("crouch"); });
    later(1860, () => { setSpeed(".3s cubic-bezier(.34,1.35,.64,1)"); setPose("idle"); });
    later(2300, () => { setPose("wave"); setTalk(true); });
    later(4200, () => { setPose("idle"); setTalk(false); setSettled(true); });
  });

  // Now and then, while it is just standing there, it does something small.
  useEffect(() => {
    if (!settled || reduce) return;
    const moves: GuidePose[] = ["look", "wave", "point"];
    let i = 0;
    const id = window.setInterval(() => {
      setPose(p => (p === "idle" ? moves[i++ % moves.length] : p));
      later(1500, () => setPose(p => (p === "crouch" || p === "cheer" ? p : "idle")));
    }, 7000);
    return () => clearInterval(id);
  }, [settled, reduce]);

  function press(e: React.MouseEvent) {
    if (!onGo && reduce) return;
    e.preventDefault();
    const go = onGo ?? (() => { window.location.href = href; });
    if (reduce) { go(); return; }
    setFront(true); setSettled(false); setTalk(false);
    setSpeed(".1s ease-out"); setY(4); setPose("crouch");
    later(100, () => { setSpeed(".26s cubic-bezier(.2,.8,.3,1)"); setY(-44); setPose("cheer"); });
    later(360, () => { setSpeed(".22s cubic-bezier(.5,0,.75,0)"); setY(0); setPose("crouch"); go(); });
    later(600, () => { setSpeed(".3s cubic-bezier(.34,1.35,.64,1)"); setPose("idle"); setSettled(true); });
  }

  const ready = (on: boolean) => {
    if (!settled) return;
    setSpeed(".3s cubic-bezier(.34,1.35,.64,1)");
    setPose(on ? "crouch" : "idle");
    setTalk(on);
  };

  return (
    <span className="gd-perch" ref={wrap}>
      <a className={className} href={href} onClick={press}
         onMouseEnter={() => ready(true)} onMouseLeave={() => ready(false)}
         onFocus={() => ready(true)} onBlur={() => ready(false)}>
        {children}
      </a>
      <span className={`gd-spot ${front ? "front" : ""}`}
            style={{ transform: `translateY(${y}px)`, transition: `transform ${speed}, opacity .2s`, opacity: shown ? 1 : 0 }}>
        <Guide pose={pose} color={color} height={52} />
        {say && <span className={`gd-say ${talk ? "on" : ""}`}>{say}</span>}
      </span>
    </span>
  );
}

/**
 * The figure walks along a row of steps when it comes into view, stopping at
 * each one, and waves from the last. Wants a positioned parent; sits on that
 * parent's top edge.
 */
export function StepWalker({ stops, color }: { stops: number; color?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [pose, setPose] = useState<GuidePose>("idle");
  const [shown, setShown] = useState(false);
  const [dur, setDur] = useState(0);
  const timers = useRef<number[]>([]);
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useFirstSight(ref, () => {
    // Measured on the parent, because the steps divide the parent's width and
    // the track is inset by the same padding as each step's label.
    const w = ref.current?.parentElement?.offsetWidth ?? 0;
    const at = (i: number) => Math.round((w / stops) * i);
    if (reduce) { setX(at(stops - 1)); setShown(true); return; }
    setShown(true);
    let t = 300;
    for (let i = 1; i < stops; i++) {
      const walk = 1100;
      later(t, () => { setDur(walk); setPose("walk"); setX(at(i)); });
      t += walk;
      later(t, () => setPose(i === stops - 1 ? "wave" : "look"));
      t += i === stops - 1 ? 0 : 700;
    }
    later(t + 1600, () => setPose("idle"));
  });

  return (
    <div className="gd-track" ref={ref} aria-hidden>
      <span className="gd-walker" style={{
        transform: `translateX(${x}px)`, opacity: shown ? 1 : 0,
        transition: `transform ${dur}ms linear, opacity .4s`,
      }}>
        <Guide pose={pose} color={color} />
      </span>
    </div>
  );
}

export type Mood = "idle" | "listening" | "thinking" | "replied" | "booked";

/** Turns the conversation's mood into poses, for the tile and the seated figure alike. */
export function useMoodPose(mood: Mood, still?: boolean, hopOnScroll?: boolean): GuidePose {
  const reduce = useReducedMotion() || !!still;
  const [pose, setPose] = useState<GuidePose>("idle");
  const timers = useRef<number[]>([]);
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)); };
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  // A wave hello when the page opens.
  useEffect(() => {
    if (reduce) return;
    setPose("wave");
    later(1900, () => setPose(p => (p === "wave" ? "idle" : p)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  useEffect(() => {
    if (reduce) { setPose("idle"); return; }
    clear();
    if (mood === "listening") setPose("look");
    else if (mood === "thinking") setPose("think");
    else if (mood === "replied") setPose("point");
    else if (mood === "booked") { setPose("hop"); later(1600, () => setPose("cheer")); }
    else setPose("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, reduce]);

  // Left alone, it glances about now and then instead of standing frozen.
  useEffect(() => {
    if (reduce || mood !== "idle") return;
    const id = window.setInterval(() => {
      setPose("look");
      later(1300, () => setPose(p => (p === "look" ? "idle" : p)));
    }, 8000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, reduce]);

  // A single jump as the visitor scrolls down, so the page feels inhabited.
  // At most one every few seconds and only while it has nothing else to do:
  // a figure bouncing through every flick of the thumb would be a distraction,
  // and one interrupting its own "thinking" would look broken.
  const lastY = useRef(0);
  const lastHop = useRef(0);
  useEffect(() => {
    if (!hopOnScroll || reduce || mood !== "idle") return;
    lastY.current = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      const down = y - lastY.current;
      lastY.current = y;
      const now = Date.now();
      if (down < 6 || now - lastHop.current < 3500) return;
      lastHop.current = now;
      setPose("bounce");
      later(850, () => setPose(p => (p === "bounce" ? "idle" : p)));
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hopOnScroll, reduce, mood]);
  return pose;
}

/**
 * The Simple look on a business's own page: the figure on a tile in the
 * business's colour, reacting to the conversation. It looks up while the
 * customer types, puts a hand to its head while the reply is being written,
 * gestures at the reply when it lands, and jumps when a booking is saved.
 *
 * This is what choosing Simple buys a business: not a drawing in place of a
 * photo, but a receptionist that is visibly paying attention. The page owns
 * the mood; this only turns it into poses.
 */
export function LiveFigure({ mood, name, color, width, height, radius, figure, cover, trade, still, hopOnScroll, className }: {
  mood: Mood; name: string; color: string; width: number; height: number; radius: number;
  figure?: Figure; cover?: Cover; trade?: Trade;
  /** The business turned movement off. Treated exactly like reduced motion. */
  still?: boolean;
  /** Give a small jump when the visitor scrolls down. Only for a figure that stays on screen. */
  hopOnScroll?: boolean;
  className?: string;
}) {
  const pose = useMoodPose(mood, still, hopOnScroll);

  // In pixels from the tile's own size: a percentage padding would be taken
  // from the parent's width, which on a wide page pushed the figure off its
  // floor and stretched a 40px tile to over 100px tall.
  // A small tile (a chat header, which is all a phone shows) needs the figure
  // to fill more of it, or the lines are too thin to read.
  const small = height < 64;
  const floor = Math.round(height * (small ? 0.07 : 0.12));
  return (
    <span className={`gd-live ${className ?? ""}`} role="img" aria-label={name}
          style={{ width, height, borderRadius: radius, paddingBottom: floor, background: `color-mix(in oklab, ${color} 13%, #fff)` }}>
      <span className="gd-live-floor" style={{ bottom: floor - Math.max(2, Math.round(height * 0.025)),
            height: Math.max(4, Math.round(height * 0.05)), background: `color-mix(in oklab, ${color} 22%, transparent)` }} />
      <Guide pose={pose} color={color} figure={figure} cover={cover} trade={trade}
             height={Math.round(Math.min(height, width * 1.4) * (small ? (trade === "kitchen" ? 0.72 : 0.82) : 0.64))} />
    </span>
  );
}

/** Include once per page that uses any of the above. */
export const GUIDE_CSS = `
.gd { display: block; }
.gd .gd-all { transform-origin: 60px 176px; transition: transform .3s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-head { transform-origin: 60px 46px; transition: transform .35s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-al, .gd .gd-ar { transform-origin: 60px 64px; transition: transform .35s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-ll, .gd .gd-lr { transform-origin: 60px 110px; transition: transform .3s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-al { transform: rotate(24deg); } .gd .gd-ar { transform: rotate(-24deg); }
.gd .gd-ll { transform: rotate(11deg); } .gd .gd-lr { transform: rotate(-11deg); }
.gd .gd-top { transform-origin: 60px 110px; transition: transform .5s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-el, .gd .gd-er { transform-origin: 60px 83px; transition: transform .4s cubic-bezier(.34,1.35,.64,1); }
.gd .gd-kl, .gd .gd-kr { transform-origin: 60px 140px; transition: transform .4s cubic-bezier(.34,1.35,.64,1); }

.gd[data-pose="wave"] .gd-ar { animation: gdWave 1.1s ease-in-out infinite; }
.gd[data-pose="wave"] .gd-head { transform: rotate(6deg); }
.gd[data-pose="cheer"] .gd-al { transform: rotate(136deg); }
.gd[data-pose="cheer"] .gd-ar { transform: rotate(-136deg); }
.gd[data-pose="cheer"] .gd-ll { transform: rotate(5deg); }
.gd[data-pose="cheer"] .gd-lr { transform: rotate(-5deg); }
.gd[data-pose="crouch"] .gd-all { transform: scaleY(.84); }
/* Undo the squash on the head, so it stays round and the body does the bending. */
.gd[data-pose="crouch"] .gd-head { transform: scaleY(1.19); }
.gd[data-pose="crouch"] .gd-al { transform: rotate(50deg); }
.gd[data-pose="crouch"] .gd-ar { transform: rotate(-50deg); }
.gd[data-pose="crouch"] .gd-ll { transform: rotate(26deg); }
.gd[data-pose="crouch"] .gd-lr { transform: rotate(-26deg); }
.gd[data-pose="point"] .gd-ar { transform: rotate(-98deg); }
.gd[data-pose="point"] .gd-head { transform: translateX(3px) rotate(8deg); }
.gd[data-pose="look"] .gd-head { transform: translate(-3px, 2px) rotate(-12deg); }
.gd[data-pose="think"] .gd-ar { transform: rotate(158deg); }
.gd[data-pose="think"] .gd-head { transform: rotate(9deg); }
.gd[data-pose="think"] .gd-all { animation: gdPonder 2.4s ease-in-out infinite; }
.gd[data-pose="hop"] .gd-all { animation: gdHop .8s cubic-bezier(.34,1.35,.64,1) infinite; }
.gd[data-pose="hop"] .gd-al { transform: rotate(128deg); }
.gd[data-pose="hop"] .gd-ar { transform: rotate(-128deg); }
.gd[data-pose="bounce"] .gd-all { animation: gdHop .8s cubic-bezier(.34,1.35,.64,1) 1; }
.gd[data-pose="bounce"] .gd-al { transform: rotate(118deg); }
.gd[data-pose="bounce"] .gd-ar { transform: rotate(-118deg); }
.gd[data-pose="walk"] .gd-all { animation: gdBob .55s ease-in-out infinite; }
.gd[data-pose="walk"] .gd-ll { animation: gdStep .55s ease-in-out infinite alternate; }
.gd[data-pose="walk"] .gd-lr { animation: gdStep .55s ease-in-out infinite alternate-reverse; }
.gd[data-pose="walk"] .gd-al { animation: gdSwing .55s ease-in-out infinite alternate-reverse; }
.gd[data-pose="walk"] .gd-ar { animation: gdSwing .55s ease-in-out infinite alternate; }

/* Seated. After the standing poses on purpose: it takes the legs over whatever
   the pose says, and nothing jumps, because a figure that hops off its seat has
   to be put back on it. Only the feet move by themselves, slowly. */
.gd[data-seat] .gd-all { animation: none; transform: none; }
.gd[data-seat] .gd-ll { animation: none; transform: rotate(-70deg); }
.gd[data-seat] .gd-lr { animation: none; transform: rotate(-86deg); }
.gd[data-seat] .gd-kl { transform: rotate(74deg); animation: gdDangle 3.4s ease-in-out infinite alternate; }
.gd[data-seat] .gd-kr { transform: rotate(84deg); animation: gdDangle2 4.1s ease-in-out infinite alternate; }
.gd[data-seat] .gd-top { transform: rotate(-5deg); }
.gd[data-seat] .gd-al { transform: rotate(30deg); }
.gd[data-seat] .gd-ar { transform: rotate(-14deg); }
.gd[data-seat] .gd-er { transform: rotate(-44deg); }
.gd[data-seat][data-pose="look"] .gd-top { transform: rotate(9deg); }
.gd[data-seat][data-pose="look"] .gd-head { transform: translate(3px, 2px) rotate(12deg); }
.gd[data-seat][data-pose="think"] .gd-top { transform: rotate(13deg); }
.gd[data-seat][data-pose="think"] .gd-ar { transform: rotate(-62deg); }
.gd[data-seat][data-pose="think"] .gd-er { transform: rotate(-142deg); }
.gd[data-seat][data-pose="think"] .gd-head { transform: translate(2px, 1px) rotate(8deg); }
.gd[data-seat][data-pose="point"] .gd-ar { transform: rotate(-78deg); }
.gd[data-seat][data-pose="point"] .gd-er { transform: rotate(-8deg); }
.gd[data-seat][data-pose="wave"] .gd-er { transform: rotate(-18deg); }
.gd[data-seat]:is([data-pose="hop"], [data-pose="cheer"]) .gd-top { transform: rotate(-9deg); }
.gd[data-seat]:is([data-pose="hop"], [data-pose="cheer"]) .gd-al { transform: rotate(118deg); }
.gd[data-seat]:is([data-pose="hop"], [data-pose="cheer"]) .gd-ar { transform: rotate(-118deg); }
.gd[data-seat]:is([data-pose="hop"], [data-pose="cheer"]) .gd-el { transform: rotate(24deg); }
.gd[data-seat]:is([data-pose="hop"], [data-pose="cheer"]) .gd-er { transform: rotate(-24deg); }
/* Hand to chin, so it puts the scissors down first. */
.gd[data-seat] .gd-tool { transition: opacity .2s; }
.gd[data-seat][data-pose="think"] .gd-tool { opacity: 0; }
.gd-quiet .gd * { animation: none !important; }
@keyframes gdDangle { from { transform: rotate(80deg); } to { transform: rotate(68deg); } }
@keyframes gdDangle2 { from { transform: rotate(80deg); } to { transform: rotate(94deg); } }

@keyframes gdWave { 0%, 100% { transform: rotate(-132deg); } 50% { transform: rotate(-104deg); } }
@keyframes gdStep { from { transform: rotate(24deg); } to { transform: rotate(-24deg); } }
@keyframes gdSwing { from { transform: rotate(32deg); } to { transform: rotate(-32deg); } }
@keyframes gdPonder { 0%, 100% { transform: rotate(0); } 50% { transform: rotate(-2.5deg); } }
@keyframes gdBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
@keyframes gdHop { 0%, 100% { transform: translateY(0) scaleY(1); } 15% { transform: translateY(0) scaleY(.86); } 45% { transform: translateY(-22px) scaleY(1.04); } 75% { transform: translateY(0) scaleY(.92); } }

.gd-perch { position: relative; display: inline-flex; isolation: isolate; }
/* Room above the row for the figure to stand in. Without it the figure and its
   bubble sat over the last line of text above, which on a phone is a full-width
   line rather than a short one. */
:has(> .gd-perch) { padding-top: 46px; }
.gd-perch > a { position: relative; z-index: 1; }
.gd-spot { position: absolute; right: 16px; bottom: 100%; z-index: 0; pointer-events: none; }
.gd-spot.front { z-index: 2; }
.gd-say {
  position: absolute; left: calc(100% + 6px); top: -4px; white-space: nowrap;
  background: #fff; color: #0B0B14; font-weight: 600; font-size: 12px; line-height: 1; letter-spacing: -.01em;
  padding: 7px 10px; border-radius: 10px 10px 10px 3px; box-shadow: 0 0 0 1px #E6E6EE, 0 8px 18px -10px rgba(11,11,20,.35);
  opacity: 0; transform: translateY(4px) scale(.92); transform-origin: bottom left;
  transition: opacity .2s, transform .35s cubic-bezier(.34,1.35,.64,1);
}
.gd-say.on { opacity: 1; transform: none; }

.gd-live { position: relative; flex: none; display: grid; place-items: end center; overflow: hidden; }
.gd-live .gd { position: relative; z-index: 1; }
.gd-live-floor { position: absolute; left: 50%; width: 46%; transform: translateX(-50%); border-radius: 50%; }
[dir="rtl"] .gd-live .gd { transform: scaleX(-1); }

.gd-track { position: absolute; left: 32px; right: 32px; bottom: 100%; height: 0; pointer-events: none; }
.gd-walker { position: absolute; left: 0; bottom: 0; }

@media (prefers-reduced-motion: reduce) {
  .gd *, .gd-spot, .gd-walker { animation: none !important; transition: none !important; }
}
`;
