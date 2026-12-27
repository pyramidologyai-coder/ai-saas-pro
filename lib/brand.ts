/**
 * Automology's brand.
 *
 * DIRECTION (December 2026 redesign)
 * Black on white, one Ultramarine accent, heavy tight type. The earlier warm
 * paper, deep green and Fraunces read as one more calm AI product; the brief
 * asked for something that feels alive and does not look generated. So the
 * colour is loud but used once per screen, the type does the work, and
 * sections are divided by thin rules rather than floating rounded cards.
 *
 * Ultramarine means "act here" (the primary action, the current step, a new
 * booking). Green survives only as the small "live" dot, because a dot that
 * says "answering now" has to be green to be read at a glance.
 *
 * Geist for everything: large and tight for headlines, normal weights for text.
 * It replaced Bricolage Grotesque, which Tarek turned down more than once, so do
 * not bring that back. Geist Mono only for small labels and codes.
 *
 * TENANT BRANDING IS SEPARATE AND ALWAYS WINS
 * These tokens are for Automology's own surfaces: the landing page, signup,
 * login, dashboards, the master portal. A business's own page uses THEIR
 * colour, never ours. That is the white-label promise.
 */

export const brand = {
  name: "Automology",
  tagline: "An AI receptionist for small businesses",

  color: {
    /** Text and dark surfaces. */
    ink: "#0B0B14",
    inkSoft: "#1C1C2A",

    /** Backgrounds, lightest to darkest. */
    paper: "#FFFFFF",
    paperShade: "#F5F5F9",
    surface: "#FFFFFF",

    /** Text that isn't the point. */
    muted: "#55556A",
    faint: "#9C9CB0",

    /** Hairlines and dividers. */
    line: "#E6E6EE",

    /** The one accent. Primary action, current step, something new. */
    accent: "#3A2EFF",
    accentTint: "#ECEBFF",

    /** "Live", "answering now". Only ever the small dot. */
    signal: "#1DB45A",
    signalBright: "#4ADE9B",

    /** Something needs a human. Used rarely, so it lands when it appears. */
    alert: "#D93A2B",
    alertSoft: "#FDECEA",

    /** A business's colour before they choose their own. */
    tenantDefault: "#3A2EFF",
  },

  font: {
    display: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif',
    body: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"Geist Mono", ui-monospace, Menlo, monospace',
    /** One link tag, both families. Geist is variable in weight. */
    href: "https://fonts.googleapis.com/css2?family=Geist:wght@400..800&family=Geist+Mono:wght@400;500&display=swap",
  },

  radius: { sm: "8px", md: "12px", lg: "20px", pill: "999px" },

  logo: {
    mark: "/brand/mark.svg",
    markLight: "/brand/mark-light.svg",
    wordmark: "/brand/wordmark.svg",
    wordmarkDark: "/brand/wordmark-dark.svg",
  },
} as const;

/** Drop into a <style> tag so CSS can use the same values. */
export const brandCss = `
  --ink:${brand.color.ink};
  --ink-soft:${brand.color.inkSoft};
  --paper:${brand.color.paper};
  --paper-shade:${brand.color.paperShade};
  --surface:${brand.color.surface};
  --muted:${brand.color.muted};
  --faint:${brand.color.faint};
  --line:${brand.color.line};
  --accent:${brand.color.accent};
  --accent-tint:${brand.color.accentTint};
  --signal:${brand.color.signal};
  --signal-bright:${brand.color.signalBright};
  --alert:${brand.color.alert};
  --font-display:${brand.font.display};
  --font-body:${brand.font.body};
  --font-mono:${brand.font.mono};
`;

/**
 * Loaded once by the root layout. Tokens under the a- prefix so they cannot
 * collide with the short names (--ink, --c, --line) individual pages already
 * define for themselves, plus a few primitives (a-btn, a-input, a-label) for
 * pages that want them. Pages keep their own CSS; this only sets the ground.
 */
export const globalCss = `
:root {
  --a-ink: ${brand.color.ink}; --a-ink-2: ${brand.color.muted}; --a-ink-3: ${brand.color.faint};
  --a-line: ${brand.color.line}; --a-wash: ${brand.color.paperShade}; --a-ground: #fff;
  --a-b: ${brand.color.accent}; --a-tint: ${brand.color.accentTint};
  --a-live: ${brand.color.signal}; --a-alert: ${brand.color.alert}; --a-alert-soft: ${brand.color.alertSoft};
  --a-f: ${brand.font.body}; --a-mono: ${brand.font.mono};
  --a-ease: cubic-bezier(.22,1,.36,1); --a-spring: cubic-bezier(.34,1.35,.64,1);
}
*, *::before, *::after { box-sizing: border-box; }
body { font-optical-sizing: auto; text-rendering: optimizeLegibility; }
::selection { background: ${brand.color.accent}; color: #fff; }
:focus-visible { outline: 2px solid ${brand.color.accent}; outline-offset: 2px; }
button, input, select, textarea { font-family: inherit; }

.a-btn {
  height: 46px; padding: 0 20px; border-radius: 12px; font: 600 15px var(--a-f); letter-spacing: -.01em;
  border: 1px solid transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  gap: 10px; white-space: nowrap; text-decoration: none; background: var(--a-ink); color: #fff;
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -12px rgba(11,11,20,.7);
  transition: transform .45s var(--a-spring), background .3s, box-shadow .3s, opacity .2s;
}
.a-btn:hover:not(:disabled) { transform: translateY(-2px); background: var(--a-b); }
.a-btn:active:not(:disabled) { transform: scale(.97); transition-duration: .1s; }
.a-btn:disabled { opacity: .35; cursor: default; box-shadow: none; }
.a-btn.sec { background: #fff; color: var(--a-ink); border-color: var(--a-line); box-shadow: none; }
.a-btn.sec:hover:not(:disabled) { background: #fff; border-color: var(--a-ink); }
.a-btn.sm { height: 38px; padding: 0 14px; font-size: 14px; border-radius: 10px; }
.a-btn.wide { width: 100%; }
.a-input {
  width: 100%; height: 48px; border: 1px solid var(--a-line); border-radius: 12px; padding: 0 14px;
  font: 400 16px var(--a-f); color: var(--a-ink); background: #fff;
  transition: border-color .2s, box-shadow .2s;
}
.a-input:hover { border-color: #CFCFDB; }
.a-input:focus { outline: none; border-color: var(--a-b); box-shadow: 0 0 0 4px var(--a-tint); }
.a-label { font: 500 11px var(--a-mono); letter-spacing: .08em; text-transform: uppercase; color: var(--a-ink-3); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
}
`;
