"use client";

/**
 * Two colours for a business, taken from its logo where the logo allows it.
 *
 * A single flat colour made every agent card look like a form field. A pair
 * reads as a brand. The first colour is the business's own (what they chose
 * at signup, so nothing they picked is overridden); the second is the most
 * prominent colour in their logo that is not the first one. Where that cannot
 * be read, the second is the first turned a little round the colour wheel
 * and lightened, which always sits well beside it.
 *
 * Reading pixels needs the logo's server to allow it (CORS). logo_url is a
 * link the owner typed, so many hosts will refuse; the canvas then throws on
 * getImageData and we fall back quietly. Supabase storage does allow it.
 */

import { useEffect, useState } from "react";

type RGB = [number, number, number];

function hex(c: RGB) {
  return "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
}

function parse(h: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** The companion colour when the logo gives us nothing. */
export function companion(first: string): string {
  const c = parse(first);
  if (!c) return first;
  const [h, s, l] = toHsl(c);
  // Greens and teals go the other way, to a fresh lime. Turned like the rest
  // they land on a plain blue of the same weight, and the two fight.
  if (s > 0.12 && h >= 80 && h < 200) {
    return hex(fromHsl(Math.max(62, h - 75), Math.min(0.62, s + 0.1), Math.max(0.62, Math.min(0.72, l + 0.25))));
  }
  // Plain blues, the commonest choice of clinics, get a sky blue. Turned like
  // the rest they land on a harsh violet of the same weight.
  if (s > 0.12 && h >= 200 && h < 228) return hex(fromHsl(h - 10, 0.92, 0.72));
  // Yellows turn back towards orange; forwards is a neon green.
  if (s > 0.12 && h >= 38 && h < 80) return hex(fromHsl(h - 26, Math.min(0.9, s), Math.max(0.5, l - 0.05)));
  // 38 degrees warmer and a touch lighter: blue goes to violet-pink, red to
  // amber. Far enough to read as two colours, near
  // enough that the gradient never passes through grey.
  return hex(fromHsl((h + 38) % 360, Math.min(1, s * 1.05 + 0.05), Math.min(0.68, l + 0.12)));
}

/** Whether dark ink reads better than white on this colour. */
export function isLight(colour: string): boolean {
  const c = parse(colour);
  if (!c) return false;
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3;
}

function distance(a: RGB, b: RGB) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * The logo's most prominent colourful pixel group. White, black, greys and
 * transparent pixels are skipped: they are the background or the lettering,
 * not the brand colour.
 */
function dominant(img: HTMLImageElement, avoid: RGB | null): string | null {
  const N = 40;
  const cv = document.createElement("canvas");
  cv.width = N; cv.height = N;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, N, N);
  const px = ctx.getImageData(0, 0, N, N).data; // throws if the host refused CORS
  const bins = new Map<string, { n: number; sum: RGB }>();
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const c: RGB = [px[i], px[i + 1], px[i + 2]];
    const [, s, l] = toHsl(c);
    if (s < 0.25 || l < 0.12 || l > 0.9) continue;
    const key = c.map(v => v >> 5).join(",");
    const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] as RGB };
    bin.n++; bin.sum[0] += c[0]; bin.sum[1] += c[1]; bin.sum[2] += c[2];
    bins.set(key, bin);
  }
  const ranked = [...bins.values()]
    .filter(b => b.n >= 6)
    .sort((x, y) => y.n - x.n)
    .map(b => [b.sum[0] / b.n, b.sum[1] / b.n, b.sum[2] / b.n] as RGB);
  const pick = ranked.find(c => !avoid || distance(c, avoid) > 90);
  return pick ? hex(pick) : null;
}

/** [first, second] for gradients. Starts with the fallback and upgrades once the logo is read. */
export function useBrandPair(color: string, logo: string | null | undefined): [string, string] {
  const [second, setSecond] = useState(() => companion(color));
  useEffect(() => {
    setSecond(companion(color));
    if (!logo) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = dominant(img, parse(color));
        if (live && c) setSecond(c);
      } catch { /* the logo's host refused CORS: keep the companion */ }
    };
    img.src = logo;
    return () => { live = false; };
  }, [color, logo]);
  return [color, second];
}
