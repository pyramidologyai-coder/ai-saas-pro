/**
 * Email: through the platform's own Gmail mailbox when one is connected on
 * /master (lib/gmail.ts, 0072), otherwise through Resend.
 *
 * Every send is logged, so "did they get their key?" has an answer. A failure
 * never breaks the thing that triggered it — a booking that saved but whose
 * confirmation bounced is still a booking.
 *
 * With neither a connected mailbox nor RESEND_API_KEY, sends are logged as
 * failed and the app carries on; nothing pretends to have been delivered.
 */

import { isPale } from "@/lib/colour";
import { supabaseAdmin } from "@/lib/supabase";
import { readMailConfig, sendGmail } from "@/lib/gmail";

const FROM = process.env.EMAIL_FROM ?? "Automology <onboarding@resend.dev>";

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  kind: string;
  tenantId?: string | null;
  /** Same key, same email: a retry after a crash is dropped by Resend, not sent twice. Gmail has no such key. */
  idempotencyKey?: string;
  /** Marketing only. Lets the mail app show its own unsubscribe button. Resend only: the link in the body is there either way. */
  unsubscribeUrl?: string;
};

export async function sendEmail(a: SendArgs): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const db = supabaseAdmin();

  const log = (status: string, error?: string) =>
    db.rpc("log_email", {
      p_tenant: a.tenantId ?? null, p_to: a.to, p_kind: a.kind,
      p_subject: a.subject, p_status: status, p_error: error ?? null,
    }).then(() => {}, () => {});

  if (!a.to || !a.to.includes("@") || a.to.endsWith(".local")) {
    await log("failed", "no usable address");
    return false;
  }

  // The connected mailbox wins: it is the sender whose domain is set up for
  // mail. A failure there is logged, not retried through Resend, because a
  // Resend send from an unverified domain would only add a second failure.
  const mail = await readMailConfig().catch(() => null);
  if (mail?.refresh_token && mail.sender_email) {
    const r = await sendGmail(mail, { to: a.to, subject: a.subject, html: a.html });
    if (!r.ok) console.error(`gmail send failed: ${a.kind}: ${r.error}`);
    await log(r.ok ? "sent" : "failed", r.ok ? undefined : r.error?.slice(0, 400));
    return r.ok;
  }

  if (!key) {
    console.warn(`email not sent (no mailbox connected, no RESEND_API_KEY): ${a.kind} → ${a.to}`);
    await log("failed", "no mailbox connected and RESEND_API_KEY not set");
    return false;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "content-type": "application/json", authorization: `Bearer ${key}`,
        ...(a.idempotencyKey ? { "idempotency-key": a.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: FROM, to: [a.to], subject: a.subject, html: a.html,
        // The second header promises that a POST to the address is enough, which
        // is what /api/unsubscribe does. Mail apps POST; link scanners only GET.
        ...(a.unsubscribeUrl ? { headers: {
          "List-Unsubscribe": `<${a.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        } } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`resend ${res.status}: ${text}`);
      await log("failed", `${res.status} ${text}`.slice(0, 400));
      return false;
    }
    await log("sent");
    return true;
  } catch (e: any) {
    console.error("email failed:", e?.message ?? e);
    await log("failed", String(e?.message ?? e).slice(0, 400));
    return false;
  }
}

/**
 * Whether email is getting out at all, asked before promising somebody one.
 *
 * Some refusals are about us and not about the address: Google no longer
 * accepting the connected mailbox, or Resend answering 401 or 403 because the
 * key is wrong or the domain unverified. The last such answer stands until
 * something does get through. A bad address or a timeout is about one message
 * and does not count.
 *
 * Only what happened since the mailbox was connected says anything about it, so
 * connecting one is enough: Resend's old refusals are not held against it. With
 * Resend, the first booking confirmation to arrive turns this back on.
 */
export async function emailWorks(): Promise<boolean> {
  const mail = await readMailConfig();
  const mailbox = Boolean(mail?.refresh_token && mail.sender_email);
  if (!mailbox && !process.env.RESEND_API_KEY) return false;
  const refused = mailbox
    ? ["gmail_auth: invalid*", "gmail_auth: unauthorized*", "gmail 401*", "gmail 403*"]
    : ["401*", "403*"];
  const { data, error } = await supabaseAdmin().from("email_log").select("status")
    .or(["status.eq.sent", ...refused.map(r => `error.like."${r}"`)].join(","))
    .gte("created_at", (mailbox && mail?.connected_at) || "1970-01-01")
    .order("created_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data as any[])[0]?.status !== "failed";
}

/* ── templates ─────────────────────────────────────────────────────────── */

/** A colour from a form, or ours. It goes inside style="", so only a hex will do. */
const hex = (c: string | null | undefined) =>
  typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : "#1D6A8C";

/** Names and services are text, so they are written into the HTML as text. */
function asText<T extends { color?: string }>(o: T): T {
  const out: any = {};
  for (const [k, v] of Object.entries(o)) out[k] = typeof v === "string" ? escapeHtml(v) : v;
  out.color = hex(o.color);
  return out;
}

const shell = (color: string, body: string) => `
<div style="background:#F5F5F5;padding:32px 16px;font-family:Outfit,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:22px;overflow:hidden">
    <div style="height:12px;background:${color}"></div>
    <div style="padding:32px 28px;color:#0B0B0B;line-height:1.55;font-size:16px">${body}</div>
  </div>
</div>`;

const btn = (color: string, href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:${color};color:${isPale(color) ? "#0B0B0B" : "#fff"};text-decoration:none;padding:15px 28px;border-radius:99px;font-weight:600;font-size:16px">${label}</a>`;

export function welcomeEmail(raw: {
  business: string; agent: string; slug: string; code: string; color: string; origin: string;
}) {
  const o = asText(raw);
  return {
    // A subject is plain text: escaped, it would show "&amp;".
    subject: `${raw.agent} is live at ${raw.business}`,
    html: shell(o.color, `
      <h1 style="font-size:32px;line-height:1.05;letter-spacing:-.03em;font-weight:600;margin:0 0 16px">${o.agent} is answering.</h1>
      <p style="margin:0 0 20px;color:#575757">
        Your AI receptionist is live. Share this link with customers — put it on
        your website, your Instagram bio, or send it directly.
      </p>
      <p style="margin:0 0 24px">
        <a href="${o.origin}/demo/${o.slug}" style="color:${o.color};font-weight:600">
          ${o.origin}/demo/${o.slug}</a>
      </p>
      <div style="background:#F5F5F5;border-radius:16px;padding:16px;margin:0 0 24px">
        <div style="font-size:14px;color:#575757">
          Your dashboard key</div>
        <div style="font-family:ui-monospace,Menlo,monospace;font-size:19px;font-weight:600;margin-top:6px">
          ${o.code}</div>
      </div>
      <p style="margin:0 0 24px;color:#575757;font-size:14px">
        Keep this key safe — anyone with it can change your prices. Give your
        staff their own keys from the Team page instead of sharing this one.
      </p>
      ${btn(o.color, `${o.origin}/login`, "Open my dashboard")}
    `),
  };
}

export function recoverKeyEmail(o: {
  keys: { kind: string; name: string; code: string }[]; origin: string; color?: string;
}) {
  const color = hex(o.color ?? "#0E6B50");
  const rows = o.keys.map(k => `
    <div style="background:#F5F5F5;border-radius:16px;padding:14px 16px;margin:0 0 10px">
      <div style="font-size:14px;color:#575757">
        ${escapeHtml(k.name)}</div>
      <div style="font-family:ui-monospace,Menlo,monospace;font-size:19px;font-weight:600;margin-top:6px">
        ${escapeHtml(k.code)}</div>
    </div>`).join("");
  return {
    subject: o.keys.length > 1 ? "Your Automology dashboard keys" : "Your Automology dashboard key",
    html: shell(color, `
      <h1 style="font-size:32px;line-height:1.05;letter-spacing:-.03em;font-weight:600;margin:0 0 16px">Here's your key.</h1>
      <p style="margin:0 0 20px;color:#575757">
        You asked to recover the key for this email. ${o.keys.length > 1
          ? "These are every login registered to it."
          : "Use it to sign in."}
      </p>
      ${rows}
      <p style="margin:18px 0 24px;color:#575757;font-size:14px">
        Keep this private — anyone with a key can change that business's prices.
      </p>
      ${btn(color, `${o.origin}/login`, "Sign in")}
      <p style="margin:24px 0 0;color:#767676;font-size:13px">
        If you didn't ask for this, you can ignore this email — nothing has
        changed, and your key still works as before.
      </p>
    `),
  };
}

export function bookingEmail(raw: {
  business: string; service: string; when: string; name: string;
  color: string; phone?: string | null; manageUrl?: string | null;
}) {
  const o = asText(raw);
  return {
    subject: `Your appointment at ${raw.business}`,
    html: shell(o.color, `
      <h1 style="font-size:32px;line-height:1.05;letter-spacing:-.03em;font-weight:600;margin:0 0 16px">You're booked in.</h1>
      <p style="margin:0 0 20px;color:#575757">Hello ${o.name}, here are the details.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 24px">
        <tr><td style="padding:9px 0;color:#767676;font-size:14px">Service</td>
            <td style="padding:9px 0;text-align:right;font-weight:600">${o.service}</td></tr>
        <tr><td style="padding:9px 0;color:#767676;font-size:14px;border-top:1px solid #E8E8E8">When</td>
            <td style="padding:9px 0;text-align:right;font-weight:600;border-top:1px solid #E8E8E8">${o.when}</td></tr>
        <tr><td style="padding:9px 0;color:#767676;font-size:14px;border-top:1px solid #E8E8E8">Where</td>
            <td style="padding:9px 0;text-align:right;font-weight:600;border-top:1px solid #E8E8E8">${o.business}</td></tr>
      </table>
      ${o.manageUrl ? `
      <p style="margin:0 0 18px">
        ${btn(o.color, o.manageUrl, "Change or cancel")}
      </p>
      <p style="margin:0;color:#767676;font-size:13px">
        That link is personal to this appointment — please don't forward it.
      </p>` : `
      <p style="margin:0;color:#575757;font-size:14px">
        Need to change it?${o.phone ? ` Call us on ${o.phone}.` : " Reply to this email."}
      </p>`}
    `),
  };
}

export function alertEmail(o: {
  business: string; customer: string; reason: string; message: string;
  color: string; origin: string; slug: string;
}) {
  return {
    subject: `${o.business} — someone needs you`,
    html: shell(hex(o.color), `
      <h1 style="font-size:32px;line-height:1.05;letter-spacing:-.03em;font-weight:600;margin:0 0 16px">Your AI handed one over.</h1>
      <p style="margin:0 0 18px;color:#575757">
        <b>${escapeHtml(o.customer)}</b> — ${escapeHtml(o.reason.replace(/_/g, " "))}
      </p>
      <div style="background:#F5F5F5;border-radius:16px;padding:16px;margin:0 0 24px;
                  font-size:14px;color:#0B0B0B">${escapeHtml(o.message)}</div>
      ${btn(hex(o.color), `${o.origin}/dashboard/${o.slug}/chats`, "Open the conversation")}
    `),
  };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
