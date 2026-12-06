/**
 * How a customer reaches a business's agent — the links behind the Team cards.
 *
 * One place that knows the shapes, so the dashboard card, a share sheet and an
 * email all build the same URL. Pass `origin` (window.location.origin on the
 * client) when you need an absolute link to copy or share; omit it for a
 * same-site relative href.
 *
 * Only PUBLIC agents are reachable from the public page. An internal agent has
 * no customer link at all — reachLinks() returns an empty set for it, and the
 * card should say "staff only, in the dashboard assistant" rather than offer a
 * link. The chat route is the real guard; this is presentation.
 */

export type ReachBiz = {
  slug: string;
  domain?: string | null;   // a verified custom domain, if the business has one
  phone?: string | null;    // the business's own number, for call / WhatsApp
};

export type ReachAgent = {
  slug: string;
  audience: string;         // "public" | "internal"
  is_primary?: boolean;     // the page default; no ?agent= needed for it
};

/** The customer-facing page for this agent. Null for an internal agent. */
export function pageLink(biz: ReachBiz, agent: ReachAgent, origin = ""): string | null {
  if (agent.audience !== "public") return null;
  const base = biz.domain ? `https://${biz.domain}` : `${origin}/demo/${biz.slug}`;
  // The primary agent is the page's default, so it needs no query. A secondary
  // public agent is named explicitly; the demo page reads ?agent= and starts
  // the conversation with it.
  return agent.is_primary || !agent.slug
    ? base
    : `${base}?agent=${encodeURIComponent(agent.slug)}`;
}

/** An embeddable iframe snippet for the business's own website. */
export function embedSnippet(biz: ReachBiz, origin = ""): string {
  const src = `${origin}/embed/${biz.slug}`;
  return `<iframe src="${src}" style="border:0;width:100%;height:600px" allow="microphone" title="Chat"></iframe>`;
}

/** tel: link to the business number, or null if none is set. */
export function telLink(biz: ReachBiz): string | null {
  const n = (biz.phone ?? "").replace(/[^\d+]/g, "");
  return n ? `tel:${n}` : null;
}

/**
 * wa.me link that opens WhatsApp to the business number. This reaches the
 * business, not the AI bot on WhatsApp (that runs through channel_connections
 * and a verified Meta number). Offer it as a simple "message us" path.
 */
export function waLink(biz: ReachBiz): string | null {
  const n = (biz.phone ?? "").replace(/[^\d]/g, "");
  return n ? `https://wa.me/${n}` : null;
}

/** Everything a card might show for one agent, built in one call. */
export function reachLinks(biz: ReachBiz, agent: ReachAgent, origin = "") {
  const page = pageLink(biz, agent, origin);
  return {
    page,                                   // null for internal agents
    embed: page ? embedSnippet(biz, origin) : null,
    tel: telLink(biz),
    whatsapp: waLink(biz),
  };
}
