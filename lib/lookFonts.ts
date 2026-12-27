/**
 * The display face for each look, on the pages a business's customers see.
 * Automology's own pages and the dashboard keep Bricolage throughout.
 *
 *   simple    Bagel Fat One: thick round-ended strokes, the same shape as the
 *             figure's arms and legs, so the words and the man are one drawing
 *   portrait  Newsreader Light: a magazine cover, quiet beside a photograph
 *   photo     Fraunces, softened, with the name signed by hand in Square Peg
 *
 * None of these covers Arabic or Chinese, so each has a partner of the same
 * weight and temper. Those are fetched only when the page is in that language;
 * the Chinese stylesheet alone is larger than everything else on the page.
 */
import type { LookStyle } from "@/lib/looks";
import type { LangCode } from "@/lib/i18n";

const LATIN: Record<LookStyle, string> = {
  simple: "family=Bagel+Fat+One",
  portrait: "family=Newsreader:opsz,wght@6..72,300",
  photo: "family=Fraunces:opsz,wght,SOFT@9..144,340,100&family=Square+Peg",
};
const ARABIC: Record<LookStyle, string> = {
  simple: "family=Baloo+Bhaijaan+2:wght@800",
  portrait: "family=Markazi+Text:wght@400",
  photo: "family=Markazi+Text:wght@400",
};
const CHINESE: Record<LookStyle, string> = {
  simple: "family=Noto+Sans+SC:wght@900",
  portrait: "family=Noto+Serif+SC:wght@300",
  photo: "family=Noto+Serif+SC:wght@300",
};

export function lookFontHref(style: LookStyle, lang: LangCode): string {
  const extra = lang === "ar" ? `&${ARABIC[style]}` : lang === "zh" ? `&${CHINESE[style]}` : "";
  return `https://fonts.googleapis.com/css2?${LATIN[style]}${extra}&display=swap`;
}

export const LOOK_FACE: Record<LookStyle, string> = {
  simple: '"Bagel Fat One", "Baloo Bhaijaan 2", "Noto Sans SC", "Bricolage Grotesque", system-ui, sans-serif',
  portrait: '"Newsreader", "Markazi Text", "Noto Serif SC", Georgia, serif',
  photo: '"Fraunces", "Markazi Text", "Noto Serif SC", Georgia, serif',
};
