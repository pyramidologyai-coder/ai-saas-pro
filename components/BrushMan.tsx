"use client";

/**
 * The Simple man as a backdrop: drawn huge, cropped by the edge of whatever
 * it sits in, one shade off the panel behind it, with rough hand-cut edges.
 *
 * The idea is borrowed from beach-club branding in Bali, where the venue's
 * mark is stamped oversized and tone-on-tone across a coloured panel, so the
 * brand is everywhere without ever shouting. Tarek liked that and nothing
 * else of theirs; the colours here are always the business's own.
 *
 * The rough edge is an SVG displacement filter over clean strokes, in flat
 * ink with no speckle (a grain was tried and read as dirt). The figure keeps
 * the exact proportions of the small one and stays sharp at any size. The
 * filter is static: an animated filtered element stalls phones.
 */

import { useId } from "react";

export function BrushMan({ className, hand = true }: { className?: string; hand?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="-6 0 132 180" aria-hidden focusable="false">
      <defs>
        <filter id={`bm${id}`} x="-10%" y="-10%" width="120%" height="120%">
          {/* Low-frequency noise bends the edges like a hand-cut stamp. */}
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter={`url(#bm${id})`} fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="60" cy="28" r="18" stroke="none" />
        <g fill="none" strokeWidth="13">
          <path d="M60 55V105" />
          <path d="M60 61L37 95" />
          {hand ? <path d="M60 61L85 65L97 40" /> : <path d="M60 61L83 95" />}
          <path d="M60 105L45 168" />
          <path d="M60 105L75 168" />
        </g>
      </g>
    </svg>
  );
}
