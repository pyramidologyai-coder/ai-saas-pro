/**
 * Emails to the people who read the project page: the news when the owner sends
 * it, and the answer to something they asked.
 *
 * Sent from the connected Google mailbox (lib/gmail.ts). Their personal link is
 * never in here, because only its hash is kept, so the email points at the page
 * and they open it signed in, or with the link they already have.
 */
import { ADDRESS_RE, readMailConfig, sendGmail } from "@/lib/gmail";
import { supabaseAdmin } from "@/lib/supabase";

const safe = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export const goodAddress = (s: string) => s.length <= 254 && ADDRESS_RE.test(s);

/** The newest day in "What changed", as plain text. */
export async function latestNews(): Promise<{ day: string; lines: string[] } | null> {
  const { data, error } = await supabaseAdmin().from("project_sections")
    .select("body").eq("slug", "updates").maybeSingle();
  if (error) throw new Error(error.message);
  const [, first] = (data?.body ?? "").split(/^## /m);
  if (!first) return null;
  const [day, ...rest] = first.split("\n");
  const lines = rest.map((l: string) => l.trim()).filter((l: string) => l.startsWith("- "))
    .map((l: string) => l.slice(2).replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"));
  return lines.length ? { day: day.trim(), lines } : null;
}

const frame = (name: string, inside: string, link: string, label: string) =>
  `<div style="font:16px/1.55 sans-serif;color:#0b0b0b;max-width:600px"><p>Hi ${safe(name)},</p>${inside}
   <p><a href="${safe(link)}" style="color:#0b0b0b">${label}</a></p>
   <p style="color:#575757;font-size:14px">If the page asks for a key, open the personal link you were sent. To stop these emails, remove your address on the page.</p></div>`;

export async function mailNews(p: { name: string; email: string }, news: { day: string; lines: string[] }, note: string, origin: string) {
  const mail = await readMailConfig();
  if (!mail?.refresh_token || !mail.sender_email) return { ok: false, error: "not_connected" };
  return sendGmail(mail, {
    to: p.email, subject: `Automology: what changed, ${news.day}`,
    html: frame(p.name, `${note ? `<p style="white-space:pre-wrap">${safe(note)}</p>` : ""}
      <ul style="padding-left:20px">${news.lines.map(l => `<li style="margin:6px 0">${safe(l)}</li>`).join("")}</ul>`,
      `${origin}/project#updates`, "See the whole page"),
  });
}

/** Never throws: the answer is saved and on their page either way. */
export async function mailAnswer(messageId: string, origin: string): Promise<boolean> {
  try {
    const { data } = await supabaseAdmin().from("project_messages")
      .select("body,answer,project_people(name,email,removed_at)").eq("id", messageId).maybeSingle();
    const p = (data as any)?.project_people;
    if (!data?.answer || !p?.email || p.removed_at) return false;
    const mail = await readMailConfig();
    if (!mail?.refresh_token || !mail.sender_email) return false;
    const r = await sendGmail(mail, {
      to: p.email, subject: "Automology: an answer to your message",
      html: frame(p.name, `<p style="color:#575757;white-space:pre-wrap">${safe(data.body.slice(0, 600))}</p>
        <p style="white-space:pre-wrap">${safe(data.answer)}</p>`, `${origin}/project#questions`, "Open it on the page"),
    });
    if (!r.ok) console.error("project answer email failed:", r.error);
    return r.ok;
  } catch (e: any) {
    console.error("project answer email failed:", e?.message ?? e);
    return false;
  }
}
