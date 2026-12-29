/**
 * Working out what goes on top of a business's colour, and beside it.
 *
 * A business can pick any colour, including a pale one. White lettering on
 * pale yellow cannot be read, and neither can pale yellow lettering on white,
 * so every page asks here rather than assuming.
 *
 * No React in this file, so both server and client code can use it.
 */
type RGB = [number, number, number];

function parse(h: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((h ?? "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(c: RGB): number {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether dark ink reads better than white on this colour. */
export function isPale(colour: string): boolean {
  const c = parse(colour);
  return !!c && luminance(c) > 0.3;
}

/** Whether one can be read on the other at headline size (3 to 1). */
export function standsOut(on: string, colour: string): boolean {
  const a = parse(on), b = parse(colour);
  if (!a || !b) return false;
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05) >= 3;
}

/** Black or a grey, rather than a dark green or a dark red. */
export function isGrey(colour: string): boolean {
  const c = parse(colour);
  return !!c && Math.max(...c) - Math.min(...c) < 18;
}

/** One shade off: darker, or lighter when the colour is already near black. */
export function shade(colour: string): string {
  const c = parse(colour);
  if (!c) return colour;
  const max = Math.max(...c) / 255, min = Math.min(...c) / 255;
  if (max < 0.2) return "#" + c.map(v => (v + 24).toString(16).padStart(2, "0")).join("");
  // Lightness alone is turned down, with hue and saturation kept. Mixing in
  // black, or scaling the channels, turned a pink mauve.
  const l = (max + min) / 2, d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const to = l * 0.88, d2 = sat * (1 - Math.abs(2 * to - 1));
  return "#" + c.map(v => {
    const at = d === 0 ? 0 : (v / 255 - min) / d;
    return Math.round((to - d2 / 2 + at * d2) * 255).toString(16).padStart(2, "0");
  }).join("");
}

/**
 * --c the colour, --on what is written on it, --deep one shade off it, and
 * --ct the colour as lettering on white, which falls back to ink when pale.
 */
export function brandVars(colour: string | null | undefined, fallback = "#0E6B50"): Record<string, string> {
  const c = parse(colour ?? "") ? (colour as string) : fallback;
  const pale = isPale(c);
  return { "--c": c, "--on": pale ? "#0B0B0B" : "#FFFFFF", "--deep": shade(c), "--ct": pale ? "#0B0B0B" : c };
}
