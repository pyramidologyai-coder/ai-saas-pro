/**
 * The rules of the team chat that do not need a database: which agents may be
 * in the room, who a message is addressed to, and how the room reads to the
 * agent about to speak. Kept apart from the route so they can be tested alone.
 */

export type RoomAgent = {
  id: string; slug: string; name: string; department: string | null;
  sector_id: string; audience: string;
};
export type RoomMessage = {
  id: string; author_kind: string; ai_employee_id: string | null;
  author_name: string; body: string; created_at: string;
};

/**
 * Whether an agent may be in a room that every employee can read.
 *
 * Public agents know only what customers are told, and HR is there for staff.
 * Payroll, finance and owner insights are kept for owners and managers
 * everywhere else (/api/assistant), and a room with the whole team in it would
 * be a way round that. They stay in the private assistant.
 */
export function inRoom(a: { audience: string; sector_id: string }): boolean {
  return a.audience === "public" || a.sector_id === "hr";
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The agents a text calls by @name, in the order they are called. */
export function mentioned<T extends { name: string; slug: string }>(text: string, agents: T[]): T[] {
  const hits: { at: number; agent: T }[] = [];
  for (const agent of agents) {
    // Not followed by a letter, so "@Kai" is not found inside "@Kaiser".
    const re = new RegExp(`@(?:${esc(agent.name)}|${esc(agent.slug)})(?![\\p{L}\\p{N}])`, "iu");
    const at = text.search(re);
    if (at >= 0) hits.push({ at, agent });
  }
  return hits.sort((a, b) => a.at - b.at).map(h => h.agent);
}

/**
 * The room as the agent about to speak sees it: its own lines are its own, and
 * everybody else's are named, or it could not tell the owner from a colleague.
 * Neighbouring lines are joined because Anthropic wants the two roles to take
 * turns, and the first must be the user's.
 */
export function transcriptFor(
  agentId: string, messages: RoomMessage[],
): { role: "user" | "assistant"; content: string }[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of messages) {
    const own = m.author_kind === "agent" && m.ai_employee_id === agentId;
    const role = own ? "assistant" as const : "user" as const;
    const line = own ? m.body
      : `${m.author_name}${m.author_kind === "agent" ? " (AI employee)" : ""}: ${m.body}`;
    const last = out[out.length - 1];
    if (last?.role === role) last.content += `\n\n${line}`;
    else out.push({ role, content: line });
  }
  while (out[0]?.role === "assistant") out.shift();
  return out;
}

/** Added after the agent's own prompt, which was written for customers. */
export function roomRules(agent: RoomAgent, others: RoomAgent[], business: string): string {
  return `\n\nTHIS IS THE TEAM CHAT, NOT A CUSTOMER.
You are in ${business}'s internal group chat with the people who work there and
the other AI employees. Everybody in the group reads what you write. This
replaces anything above about greeting customers, collecting their details or
offering to book.
- Speak as a colleague, in 1-3 short sentences. Answer what was asked and stop.
- If a colleague already said it, do not repeat it. Add what only you know, or
  say you agree in a few words.
- You cannot see bookings, customer chats, or anybody's records from here, and
  you cannot do anything outside this chat. Never say you have done, sent,
  booked or checked something. Say who can.
- Never discuss a person's pay, leave balance, health or record here, even if
  asked. Say it is for a private chat.
- Do not write any [[tag]]. Do not start with your own name.
${others.length
    ? `- To ask another AI employee, write @ and their name once. Do it only when you
  need something they know. They are: ${others.map(o => `@${o.name} (${o.department ?? o.sector_id})`).join(", ")}.`
    : "- You are the only AI employee here."}`;
}

/** What the model wrote, without tags or its own name in front. */
export function cleanReply(text: string, name: string): string {
  return text
    .replace(/\[\[[^\]]*\]\]/g, "")
    .replace(new RegExp(`^\\s*\\**${esc(name)}(?:\\s*\\(AI employee\\))?\\**\\s*:\\**\\s*`, "i"), "")
    .trim()
    .slice(0, 4000);
}
