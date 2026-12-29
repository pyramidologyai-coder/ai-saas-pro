/**
 * Tells the owner that somebody wrote on the project page: on every device they
 * turned alerts on for, and by email once a mailbox is connected (lib/gmail.ts).
 *
 * The email goes to that same mailbox, so no address has to be written down in
 * a repository anyone can read.
 *
 * Never throws. The question is already saved, and it stays on the owner's page
 * whether or not an alert gets through.
 */
import { readMailConfig, sendGmail } from "@/lib/gmail";
import { pushTo } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase";

const text = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export async function alertProjectOwner(title: string, body: string, origin: string): Promise<number> {
  const [devices, mail] = await Promise.all([toDevices(title, body), toMailbox(title, body, origin)]);
  return devices + mail;
}

export async function toDevices(title: string, body: string): Promise<number> {
  try {
    const db = supabaseAdmin();
    const { data, error } = await db.from("project_devices").select("endpoint,p256dh,auth").limit(10);
    if (error) throw new Error(error.message);
    const sent = await Promise.all((data ?? []).map(async d => {
      const r = await pushTo({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
        { title: title.slice(0, 80), body: body.slice(0, 160), url: "/project#questions" });
      // The browser unsubscribed. Leaving the row would show alerts as on.
      if (r.gone) await db.from("project_devices").delete().eq("endpoint", d.endpoint);
      if (r.ok) await db.from("project_devices").update({ last_sent_at: new Date().toISOString() }).eq("endpoint", d.endpoint);
      return r.ok;
    }));
    return sent.filter(Boolean).length;
  } catch (e: any) {
    console.error("project alert failed:", e?.message ?? e);
    return 0;
  }
}

async function toMailbox(title: string, body: string, origin: string): Promise<number> {
  try {
    const mail = await readMailConfig();
    if (!mail?.refresh_token || !mail.sender_email) return 0;
    const r = await sendGmail(mail, {
      to: mail.sender_email, subject: title,
      html: `<p style="font:16px/1.5 sans-serif;white-space:pre-wrap">${text(body)}</p>
             <p style="font:16px/1.5 sans-serif"><a href="${text(origin)}/project#questions">Answer on the project page</a></p>`,
    });
    if (!r.ok) console.error("project email failed:", r.error);
    return r.ok ? 1 : 0;
  } catch (e: any) {
    console.error("project email failed:", e?.message ?? e);
    return 0;
  }
}
