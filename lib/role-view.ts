/**
 * What each role may see of a business's data.
 *
 * platform_data() and dashboard_data() return everything, whoever asks, and
 * guarded_action only checks what a role may change. So a viewer's browser was
 * sent the owner's sign-in code and every colleague's, on the Team and Settings
 * pages, and could sign in again as the owner. The data is cut here, on the
 * server: hiding it on the page would still have sent it.
 *
 * Sign-in codes go to the owner only, because a manager holding the owner's
 * code is an owner. Money follows the 'finance' rule in role_can(): owner and
 * manager. A role this file does not know gets what a viewer gets.
 */
type Row = Record<string, any>;

function without(row: any, ...keys: string[]): any {
  if (!row || typeof row !== "object") return row;
  return Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));
}

const isOwner = (role: string | null) => role === "owner";
export const seesMoney = (role: string | null) => role === "owner" || role === "manager";

/** GET /api/platform: every module of the dashboard. */
export function platformFor(role: string | null, data: Row): Row {
  let out: Row = { ...data };
  if (!isOwner(role)) {
    out.business = without(out.business, "access_code");
    if (Array.isArray(out.team)) out.team = out.team.map(s => without(s, "access_code"));
  }
  if (!seesMoney(role)) {
    out = without(out, "finance", "invoices", "billing");
    out.business = without(out.business, "wallet");
    if (out.analytics) {
      out.analytics = { ...out.analytics, summary: without(out.analytics.summary, "cost") };
    }
    if (out.budget) out.budget = without(out.budget, "cost_per_message_usd");
  }
  return out;
}

/** GET /api/dashboard?slug=: the chats and diary page. */
export function deskFor(role: string | null, data: Row | null): Row | null {
  if (seesMoney(role) || !data) return data;
  const out: Row = {
    ...data,
    business: without(data.business, "wallet"),
    stats: without(data.stats, "total_cost"),
  };
  if (Array.isArray(data.conversations)) {
    out.conversations = data.conversations.map(c => without(c, "cost"));
  }
  return out;
}

/** GET /api/dashboard?thread=: one conversation. */
export function threadFor(role: string | null, data: Row | null): Row | null {
  return seesMoney(role) ? data : without(data, "cost");
}
