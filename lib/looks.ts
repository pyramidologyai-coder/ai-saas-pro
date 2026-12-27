/**
 * How an AI employee looks. Three ways, chosen by the business:
 *
 *   simple   a figure drawn with a circle and five lines, in the business's
 *            colour. The default: it never looks like a stranger pretending
 *            to be staff, and it suits any brand.
 *   portrait one of Automology's realistic portraits. Professional, not
 *            uncanny, and deliberately varied: the market is global.
 *   photo    a photo the business uploads, usually their real front-desk
 *            person, so the face online matches the one at the counter.
 *
 * Stored on ai_employees.config.look, which nothing else reads. Keeping it in
 * the existing jsonb column meant no migration for a presentation setting.
 */

export type LookStyle = "simple" | "portrait" | "photo";
/** Only the simple look has one. Absent means "man", the original figure. */
export type Figure = "man" | "woman";
/**
 * Head covering for the simple figure: a shemagh with iqal for the man, a
 * hijab for the woman. Many of the customers this is sold to, in Malaysia and
 * the Gulf, would otherwise never see their own front desk in the figure.
 * Each belongs to one figure, so a stray pairing is dropped on cleaning.
 */
export type Cover = "shemagh" | "hijab";
/**
 * `still` turns the movement off: no wave, no reacting, no hop on scroll. For
 * a business that finds it too playful, and it is set per agent like the rest
 * of the look. Reduced-motion visitors get stillness regardless.
 */
export type Look = { style: LookStyle; src?: string; figure?: Figure; cover?: Cover; still?: boolean };

/**
 * What the simple figure carries for the trade it works in: a stethoscope at a
 * clinic, scissors at a salon, a chef's hat at a restaurant, a headband at a
 * gym, a headset on a support desk, and a lanyard anywhere else.
 *
 * Derived from the business's sector, never stored, so a business that changes
 * sector is dressed correctly without anyone remembering to change the look,
 * and so the man or woman choice is the only thing an owner has to make.
 *
 * At a clinic it is a stethoscope rather than a doctor's coat on purpose. The
 * receptionist refuses medical advice by design; a figure that looked like the
 * doctor would promise the opposite. A stethoscope says "clinic staff".
 */
export type Trade = "clinic" | "salon" | "kitchen" | "fitness" | "support" | "desk";

export function tradeFor(sector: string | null | undefined): Trade {
  switch (sector) {
    case "clinic": case "dental": case "medical": return "clinic";
    case "salon": case "spa": case "barber": return "salon";
    case "restaurant": case "cafe": return "kitchen";
    case "fitness": case "gym": return "fitness";
    case "support": return "support";
    default: return "desk";
  }
}

/** The realistic cast. Files live in /public/agents as <key>-portrait.jpg. */
export const PORTRAITS: { key: string; name: string; note: string }[] = [
  { key: "nadia", name: "Nadia", note: "Calm, exact" },
  { key: "layla", name: "Layla", note: "Warm, confident" },
  { key: "marcus", name: "Marcus", note: "Upbeat, direct" },
  { key: "luca", name: "Luca", note: "Welcoming, quick" },
];

/**
 * Portraits with matching -calm, -think and -smile files, which can react to
 * the conversation. Luca has only the one photograph so far and stays still.
 */
export const EXPRESSIVE = ["nadia", "layla", "marcus"];

export const DEFAULT_LOOK: Look = { style: "simple" };

/**
 * An uploaded photo is resized in the browser to 640px wide before it is sent,
 * because the customer's page shows it large and 384px went soft on a phone's
 * sharper screen. The cap keeps the public page quick; a busy picture that
 * would pass it is saved at a lower quality instead of being refused.
 * Moving photos to Supabase Storage is the follow-up if they grow.
 */
export const MAX_PHOTO_CHARS = 300_000;

/** Accept only shapes we know how to draw. Anything else becomes the default. */
export function cleanLook(x: unknown): Look {
  const l = (x ?? {}) as { style?: unknown; src?: unknown; figure?: unknown; cover?: unknown; still?: unknown };
  const still = l.still === true ? { still: true } : {};
  if (l.style === "portrait" && PORTRAITS.some(p => p.key === l.src)) {
    return { style: "portrait", src: String(l.src), ...still };
  }
  if (l.style === "photo" && typeof l.src === "string"
      && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(l.src)
      && l.src.length <= MAX_PHOTO_CHARS) {
    return { style: "photo", src: l.src, ...still };
  }
  if (l.figure === "woman") {
    return { style: "simple", figure: "woman", ...(l.cover === "hijab" ? { cover: "hijab" } : {}), ...still };
  }
  return { ...DEFAULT_LOOK, ...(l.cover === "shemagh" ? { cover: "shemagh" } : {}), ...still };
}

/** Where to load the picture from, or null for the drawn figure. */
export function lookImage(l: Look | null | undefined): string | null {
  if (!l) return null;
  if (l.style === "portrait" && l.src) return `/agents/${l.src}-portrait.jpg`;
  if (l.style === "photo" && l.src) return l.src;
  return null;
}

/**
 * Shrink a chosen image file to a JPEG data URL, in the browser. Square-ish
 * crops look best in the round and rounded frames the face appears in, so the
 * longer side is trimmed to 5:4 around the upper middle, where a face usually is.
 */
export async function photoToDataUrl(file: File, width = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error("not_an_image"));
      i.src = url;
    });
    const ratio = 5 / 4;                         // height / width
    let sw = img.naturalWidth, sh = sw * ratio;
    if (sh > img.naturalHeight) { sh = img.naturalHeight; sw = sh / ratio; }
    const sx = (img.naturalWidth - sw) / 2;
    const sy = Math.max(0, (img.naturalHeight - sh) * 0.3);
    const c = document.createElement("canvas");
    c.width = width; c.height = Math.round(width * ratio);
    c.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    let out = "";
    for (const q of [0.82, 0.7, 0.58, 0.45]) {
      out = c.toDataURL("image/jpeg", q);
      if (out.length <= MAX_PHOTO_CHARS) break;
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
