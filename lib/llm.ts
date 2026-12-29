/**
 * One function, two providers. Picks whichever key is present.
 *
 *   GEMINI_API_KEY    → Google Gemini Flash (free tier exists, but its terms
 *                       forbid sending personal data: use a paid key for real
 *                       customers)
 *   ANTHROPIC_API_KEY → Claude Haiku (paid)
 *
 * If both are set, LLM_PROVIDER decides ("gemini" | "anthropic").
 * Returns cost either way, so step 8 logs honest numbers from day one.
 */

export interface ModelResult {
  text: string;
  model: string;
  /** The whole prompt, including any part read from or written to a cache. */
  tokensIn: number;
  /** Everything billed as output: the visible reply plus hidden thinking. */
  tokensOut: number;
  cachedTokens: number;
  costUsd: number;
}

// USD per 1M tokens, checked on Google's and Anthropic's price pages on
// 28 Dec 2026. Check them again whenever LLM_MODEL changes: the wallet is
// debited from this table, so a stale row is a wrong bill, not a wrong label.
// Gemini's free tier charges nothing, but we still log the paid rate so the
// margin model stays honest.
interface Rate { in: number; out: number; cached: number; cacheWrite?: number }

// Google published this rise in advance. Written as a date so that nobody has
// to remember to edit the table on New Year's Day. The page does not name a
// time zone, so this is midnight UTC; it can be out by a few hours.
const GEMINI_FLASH_RISE = Date.UTC(2027, 0, 1);
const GEMINI_FLASH_2027: Rate = { in: 1.50, out: 7.50, cached: 0.15 };
const geminiFlash = (now: number): Rate =>
  now < GEMINI_FLASH_RISE ? { in: 0.75, out: 3.75, cached: 0.075 } : GEMINI_FLASH_2027;

const PRICING: Record<string, Rate | ((now: number) => Rate)> = {
  // Haiku 5.5 costs five times this once a prompt passes 100,000 tokens. Ours are
  // about 3,000, so that tier is not modelled.
  "claude-haiku-5-5":      { in: 0.10, out: 0.50, cached: 0.01, cacheWrite: 0.125 },
  "claude-haiku-4-5":      { in: 1.00, out: 5.00, cached: 0.10, cacheWrite: 1.25 },
  // Gemini retires model names periodically. If a call 404s, the error names
  // the replacement — set LLM_MODEL to it, and add its price here.
  "gemini-3.8-flash":      geminiFlash,
  "gemini-3.6-flash":      geminiFlash,
  "gemini-3.5-flash-lite": { in: 0.30, out: 2.50, cached: 0.03 },
  "gemini-3.1-flash-lite": { in: 0.25, out: 1.50, cached: 0.025 },
};

function pickProvider(): "gemini" | "anthropic" {
  const forced = process.env.LLM_PROVIDER?.toLowerCase();
  if (forced === "gemini" || forced === "anthropic") return forced;
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  throw new Error("No LLM key set. Add GEMINI_API_KEY or ANTHROPIC_API_KEY.");
}

/**
 * What one call cost. `fresh` is prompt tokens billed at the full rate, so
 * cached ones must already be taken out: Gemini counts them inside its prompt
 * total and Anthropic does not, and mixing the two up bills them twice.
 */
export function price(
  model: string,
  t: { fresh: number; out: number; cached: number; cacheWrite?: number },
  now = Date.now(),
): number {
  const row = PRICING[model];
  // An unknown model is charged at the dearest Flash rate. The old fallback was
  // a cheap guess, which hid the cost of exactly the model nobody had checked.
  if (!row) console.warn(`no price for ${model} in lib/llm.ts; logging the Gemini Flash rate`);
  const p = !row ? GEMINI_FLASH_2027 : typeof row === "function" ? row(now) : row;
  return (t.fresh * p.in + t.out * p.out + t.cached * p.cached
    + (t.cacheWrite ?? 0) * (p.cacheWrite ?? p.in)) / 1e6;
}

/**
 * How hard Gemini thinks before it answers. Left alone, 3.6 Flash uses medium,
 * which is billed as output and makes the customer wait. Reading a price list
 * and filling in a booking tag does not need it.
 *
 * Low rather than minimal: the agent still has to turn "next Tuesday" into a
 * date and keep the clinic safety rules. The Flash-Lite models already default to
 * minimal, so they are left alone: low would make them slower and dearer. Set
 * LLM_THINKING to try another level without a code change, and run the golden
 * questions after changing it.
 *
 * Models before Gemini 3 answer this field with an error, so they never get it.
 */
const THINKING_LEVELS = ["minimal", "low", "medium", "high"];
export function thinkingFor(model: string): { thinkingConfig?: { thinkingLevel: string } } {
  const major = Number(/^gemini-(\d+)/.exec(model)?.[1] ?? 0);
  if (major < 3) return {};
  const asked = process.env.LLM_THINKING?.trim().toLowerCase() ?? "";
  let level = THINKING_LEVELS.includes(asked) ? asked : "";
  if (!level && model.includes("lite")) return {};
  // 3.8 Flash has no minimal, and a level a model lacks fails every reply.
  if (!level || (level === "minimal" && model.startsWith("gemini-3.8"))) level = "low";
  return { thinkingConfig: { thinkingLevel: level.toUpperCase() } };
}

export async function askModel(opts: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}): Promise<ModelResult> {
  return pickProvider() === "gemini" ? askGemini(opts) : askAnthropic(opts);
}

// ─────────────────────────────────────────────────────────────────────────────
// Google Gemini
// ─────────────────────────────────────────────────────────────────────────────
async function askGemini(opts: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}): Promise<ModelResult> {
  const model = process.env.LLM_MODEL ?? "gemini-3.6-flash";
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");

  // Gemini calls the assistant "model" and takes the system prompt separately.
  const contents = opts.messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents,
        systemInstruction: { parts: [{ text: opts.system }] },
        // 600 was too tight for a reasoning-style flash model: its hidden
        // thinking is drawn from the same output budget, so on a complex turn
        // (a full price list, or a booking confirmation that ends in a [[BOOK]]
        // tag) the budget ran out mid-sentence and the visible answer — and the
        // tag with it — was cut off. The customer saw "you're all set" and no
        // booking was ever saved. More headroom lets the answer and the tag
        // both land. Simple turns still cost little; this is an upper bound.
        generationConfig: { maxOutputTokens: 2048, temperature: 0.7, ...thinkingFor(model) },
        // Don't let the safety filter silently eat ordinary salon chat.
        safetySettings: [
          "HARM_CATEGORY_HARASSMENT",
          "HARM_CATEGORY_HATE_SPEECH",
          "HARM_CATEGORY_SEXUALLY_EXPLICIT",
          "HARM_CATEGORY_DANGEROUS_CONTENT",
        ].map(category => ({ category, threshold: "BLOCK_ONLY_HIGH" })),
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );

  if (!res.ok) throw new Error(`gemini ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const cand = data.candidates?.[0];

  // A blocked or empty response must not become an empty message.
  if (!cand || cand.finishReason === "SAFETY" || cand.finishReason === "RECITATION") {
    throw new Error(`gemini returned no usable text (${cand?.finishReason ?? "empty"})`);
  }

  // A reasoning-style flash model can return its thinking as its own part
  // (p.thought === true). That is working-out, not the answer, and it must never
  // reach the customer — on an uncertain turn (a vague "next Tuesday") it will
  // otherwise spill a paragraph of deliberation, and a half-formed [[tag]] with
  // it. Keep only the real answer parts.
  const text = (cand.content?.parts ?? [])
    .filter((p: any) => !p.thought)
    .map((p: any) => p.text ?? "")
    .join("")
    .trim();

  if (!text) throw new Error("gemini returned empty text");

  const u = data.usageMetadata ?? {};
  const tokensIn = u.promptTokenCount ?? 0;
  // candidatesTokenCount is the visible reply only. Thinking is reported apart
  // and billed at the same output rate; leaving it out made every logged cost
  // too low.
  const tokensOut = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  const cachedTokens = u.cachedContentTokenCount ?? 0;

  return {
    text,
    model,
    tokensIn,
    tokensOut,
    cachedTokens,
    costUsd: price(model, {
      fresh: Math.max(0, tokensIn - cachedTokens), out: tokensOut, cached: cachedTokens,
    }),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Anthropic
// ─────────────────────────────────────────────────────────────────────────────
async function askAnthropic(opts: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
}): Promise<ModelResult> {
  const model = process.env.LLM_MODEL ?? "claude-haiku-4-5";
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      // Matches the Gemini path: 600 truncated complex replies (and any
      // trailing [[BOOK]] tag) mid-sentence. Kept in step so switching
      // provider doesn't reintroduce the bug.
      max_tokens: 2048,
      // Prompt caching: the system prompt is identical for every message from
      // this tenant. Highest-ROI cost saving available to us.
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      messages: opts.messages,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) throw new Error(`anthropic ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const u = data.usage ?? {};
  // Anthropic reports only the uncached part as input_tokens. Writing the cache
  // costs more than plain input, and was not being counted at all.
  const fresh = u.input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const tokensOut = u.output_tokens ?? 0;
  const cachedTokens = u.cache_read_input_tokens ?? 0;
  const tokensIn = fresh + cacheWrite + cachedTokens;

  const text = (data.content ?? [])
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text)
    .join("\n")
    .trim();

  if (!text) throw new Error("anthropic returned empty text");

  return {
    text,
    model,
    tokensIn,
    tokensOut,
    cachedTokens,
    costUsd: price(model, { fresh, out: tokensOut, cached: cachedTokens, cacheWrite }),
  };
}
