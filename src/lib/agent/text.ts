/**
 * Text utilities shared by the agent runtime. Pure functions, no imports, so
 * they can be unit-tested with `node --test` (see src/lib/agent/__tests__).
 */

// Zero-width, bidi-override and other invisible characters used to smuggle
// instructions past filters or to break keyword matching.
const INVISIBLE_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;
// C0/C1 control characters except tab and newline.
const CONTROL_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
const ARABIC_DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Clean untrusted text before it is stored or shown to a model: strips
 * invisible/control characters, normalises Unicode, collapses runs of blank
 * lines and truncates to `max` characters.
 */
export function sanitizeText(input: unknown, max: number): string {
  if (typeof input !== 'string') return '';
  let s = input.normalize('NFKC').replace(INVISIBLE_RE, '').replace(CONTROL_RE, '');
  s = s.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (s.length > max) s = s.slice(0, max).trimEnd();
  return s;
}

/** Single-line variant for values interpolated into prompt bullet lists. */
export function sanitizeInline(input: unknown, max: number): string {
  return sanitizeText(input, max * 2).replace(/\s+/g, ' ').slice(0, max).trim();
}

/**
 * Normalisation for matching (not display): lower-case, Arabic letter
 * folding (أإآ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي), diacritics/tatweel removed,
 * curly apostrophes folded, punctuation turned into spaces.
 */
export function normalizeForMatch(input: string): string {
  return sanitizeText(input, 10_000)
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\u2018\u2019\u02BC\u0060\u00B4]/g, "'")
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set([
  // en
  'the', 'a', 'an', 'is', 'are', 'am', 'do', 'does', 'did', 'you', 'your', 'i', 'me', 'my', 'we', 'our',
  'to', 'of', 'in', 'on', 'for', 'and', 'or', 'it', 'this', 'that', 'can', 'could', 'have', 'has',
  'what', 'how', 'when', 'where', 'which', 'who', 'there', 'be', 'with', 'at', 'any', 'please', 'hi', 'hello',
  // ar (normalised forms)
  'في', 'من', 'علي', 'الي', 'عن', 'هل', 'ما', 'ماذا', 'هو', 'هي', 'انا', 'انت', 'هذا', 'هذه', 'او', 'و',
  'لو', 'يا', 'كم', 'ايه', 'فيه', 'عندكم', 'عندك', 'ممكن', 'لي', 'مع', 'كان',
  // ms
  'yang', 'dan', 'ada', 'ke', 'di', 'untuk', 'saya', 'awak', 'boleh', 'tak', 'ini', 'itu', 'apa',
]);

/** Tokens for lexical retrieval: normalised, stop-words removed, light stemming. */
export function tokenize(input: string): string[] {
  const out: string[] = [];
  for (let tok of normalizeForMatch(input).split(' ')) {
    tok = tok.replace(/'/g, '');
    if (tok.length < 2 || STOPWORDS.has(tok)) continue;
    if (/^[\u0600-\u06FF]+$/.test(tok)) {
      // Arabic: strip the definite article and common prefixes on long words.
      if (tok.length > 4) tok = tok.replace(/^(?:وال|بال|فال|كال|لل|ال)/, '');
    } else if (/^[a-z]+$/.test(tok) && tok.length > 4) {
      tok = tok.replace(/(?:ies)$/, 'y').replace(/(?<!s)s$/, '');
    }
    if (tok.length >= 2) out.push(tok);
  }
  return out;
}

/** True when most letters in the text are Arabic script. */
export function isMostlyArabic(input: string): boolean {
  const arabic = (input.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (input.match(/[A-Za-z]/g) || []).length;
  return arabic > 0 && arabic >= latin;
}
