/**
 * The display face for each look, on the pages a business's customers see.
 *
 *   simple            Archivo, condensed and at its heaviest, so it can be set
 *                     huge without running off a phone
 *   portrait, photo   Outfit, the same face as the text, set large and tight
 *
 * No serif, no script, no Bricolage and no Geist on these pages: Tarek has
 * turned all four down, the serif more than once. Text is Outfit on every look,
 * and the root layout already loads it.
 *
 * None of these covers Arabic or Chinese, so each has a partner of the same
 * weight and temper. Those are fetched only when the page is in that language;
 * the Chinese stylesheet alone is larger than everything else on the page.
 */
import type { LookStyle } from "@/lib/looks";
import type { LangCode } from "@/lib/i18n";

const LATIN: Record<LookStyle, string> = {
  simple: "family=Archivo:wdth,wght@62..125,700..900",
  portrait: "family=Outfit:wght@400..700",
  photo: "family=Outfit:wght@400..700",
};
const ARABIC: Record<LookStyle, string> = {
  simple: "family=Alexandria:wght@800",
  portrait: "family=IBM+Plex+Sans+Arabic:wght@400;600",
  photo: "family=IBM+Plex+Sans+Arabic:wght@400;600",
};
const CHINESE: Record<LookStyle, string> = {
  simple: "family=Noto+Sans+SC:wght@900",
  portrait: "family=Noto+Sans+SC:wght@600",
  photo: "family=Noto+Sans+SC:wght@600",
};

export function lookFontHref(style: LookStyle, lang: LangCode): string {
  const extra = lang === "ar" ? `&${ARABIC[style]}` : lang === "zh" ? `&${CHINESE[style]}` : "";
  return `https://fonts.googleapis.com/css2?${LATIN[style]}${extra}&display=swap`;
}

export const LOOK_FACE: Record<LookStyle, string> = {
  simple: '"Archivo", "Alexandria", "Noto Sans SC", system-ui, sans-serif',
  portrait: '"Outfit", "IBM Plex Sans Arabic", "Noto Sans SC", system-ui, sans-serif',
  photo: '"Outfit", "IBM Plex Sans Arabic", "Noto Sans SC", system-ui, sans-serif',
};

/** How heavy each look sets its display face. */
export const LOOK_WEIGHT: Record<LookStyle, number> = { simple: 900, portrait: 600, photo: 600 };
