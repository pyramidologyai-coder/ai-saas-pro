/**
 * Automology's brand.
 *
 * DIRECTION (27 December 2026)
 * Black and white, on purpose. Every business picks its own colour, so ours
 * must not compete with it: the colour on any screen comes from a business or
 * from a photograph. An Ultramarine accent stood here before; Tarek turned it
 * down. On the landing page the colour changes with the business being shown.
 *
 * Black means "act here" (the primary action, the current step). Green survives
 * only as the small "live" dot, because a dot that says "answering now" has to
 * be green to be read at a glance.
 *
 * Outfit for everything. Its round letters are drawn like the Simple man's
 * head, one circle and a few lines. Alexandria follows it for Arabic. It
 * replaced Geist and, before that, Bricolage Grotesque: Tarek turned both down,
 * so do not bring them back. Geist Mono only for codes and keys. Labels are
 * plain words, never small capitals.
 *
 * Buttons are round-ended everywhere, fields have a 14px corner.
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
    ink: "#0B0B0B",
    inkSoft: "#1C1C1C",

    /** Backgrounds, lightest to darkest. */
    paper: "#FFFFFF",
    paperShade: "#F5F5F5",
    surface: "#FFFFFF",

    /** Text that isn't the point. */
    muted: "#575757",
    faint: "#767676",

    /** Hairlines and dividers. */
    line: "#E8E8E8",

    /** "Act here" is black. Colour on the screen belongs to the business. */
    accent: "#0B0B0B",
    accentTint: "#EFEFEF",

    /** "Live", "answering now". Only ever the small dot. */
    signal: "#1DB45A",
    signalBright: "#4ADE9B",

    /** Something needs a human. Used rarely, so it lands when it appears. */
    alert: "#D93A2B",
    alertSoft: "#FDECEA",

    /** A business's colour before they choose their own. */
    tenantDefault: "#0E6B50",
  },

  /**
   * The colours a business is offered. Each one carries white text at 4.5:1 or
   * better, because it becomes a header, a button and a chat bubble. The first
   * is the starting choice at signup. Anything else can be typed or picked.
   */
  swatches: [
    ["#0E6B50", "Forest"], ["#0B7285", "Teal"], ["#0F5FA8", "Blue"], ["#1F3A5F", "Navy"],
    ["#6D28D9", "Violet"], ["#7A1F5C", "Plum"], ["#BE185D", "Pink"], ["#8B1E3F", "Wine"],
    ["#C4320A", "Tomato"], ["#92600A", "Honey"], ["#6B4226", "Coffee"], ["#0B0B0B", "Black"],
  ] as [string, string][],

  font: {
    display: '"Outfit", "Alexandria", system-ui, -apple-system, "Segoe UI", sans-serif',
    body: '"Outfit", "Alexandria", system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"Geist Mono", ui-monospace, Menlo, monospace',
    /** One link tag. Alexandria is only fetched when Arabic is on the page. */
    href: "https://fonts.googleapis.com/css2?family=Outfit:wght@400..700&family=Alexandria:wght@400..700&family=Geist+Mono:wght@400;500&display=swap",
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
  box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 24px -12px rgba(0,0,0,.7);
  transition: transform .45s var(--a-spring), background .3s, box-shadow .3s, opacity .2s;
}
.a-btn:hover:not(:disabled) { transform: translateY(-2px); background: #2A2A2A; }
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
.a-input:hover { border-color: #CCCCCC; }
.a-input:focus { outline: none; border-color: var(--a-b); box-shadow: 0 0 0 4px var(--a-tint); }
.a-dots { display: flex; justify-content: center; gap: 7px; padding: 96px 0; }
.a-dots i { width: 9px; height: 9px; border-radius: 50%; background: currentColor; opacity: .3; animation: aDot 1.1s infinite; }
.a-dots i:nth-child(2) { animation-delay: .15s; } .a-dots i:nth-child(3) { animation-delay: .3s; }
@keyframes aDot { 0%, 60%, 100% { transform: none; opacity: .3; } 30% { transform: translateY(-5px); opacity: 1; } }
.a-lost { position: relative; overflow: hidden; min-height: 100vh; min-height: 100svh; display: grid; align-items: end; padding: clamp(24px, 5vw, 64px); background: var(--field); color: var(--on); }
.a-lost-man { position: absolute; height: 165vh; width: auto; top: -6vh; right: -8vw; color: var(--deep); }
.a-lost > div { position: relative; max-width: 900px; }
.a-lost h1 { margin: 0 0 0 -.03em; font-size: clamp(60px, 11vw, 168px); font-weight: 600; letter-spacing: -.045em; line-height: .88; }
.a-lost p { margin: 28px 0 28px; font-size: clamp(18px, 1.6vw, 22px); line-height: 1.4; }
.a-lost a, .a-lost button { display: inline-flex; align-items: center; height: 54px; padding: 0 26px; border: 0; border-radius: 99px; background: var(--on); color: var(--field); font: inherit; font-size: 17px; font-weight: 600; text-decoration: none; cursor: pointer; }
::selection { background: #0B0B0B; color: #fff; }
.a-label { font: 550 13.5px var(--a-f); color: var(--a-ink-2); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
}
`;
