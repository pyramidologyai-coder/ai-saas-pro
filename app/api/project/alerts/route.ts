/**
 * /api/project/alerts — where the owner hears about questions. Master only.
 *
 *   GET                          the key a browser subscribes with, and whether email is connected
 *   POST { subscription }        alerts on for this device
 *   POST { action: "test" }      a test alert to every device that is on
 *   DELETE { endpoint }          alerts off for this device
 */
import { NextRequest, NextResponse } from "next/server";
import { readMailConfig } from "@/lib/gmail";
import { isMaster } from "@/lib/project";
import { toDevices } from "@/lib/project-alerts";
import { vapidKeys } from "@/lib/push";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const no = (reason: string, status: number) => NextResponse.json({ ok: false, reason }, { status });

export async function GET(req: NextRequest) {
  if (!(await isMaster(req))) return no("unauthorised", 403);
  const mail = await readMailConfig().catch(() => null);
  return NextResponse.json({
    ok: true, key: vapidKeys()?.publicKey ?? null, email: Boolean(mail?.refresh_token && mail.sender_email),
  });
}

export async function POST(req: NextRequest) {
  if (!(await isMaster(req))) return no("unauthorised", 403);
  const b = await req.json().catch(() => null);
  if (b?.action === "test") {
    const sent = await toDevices("Alerts are on", "This is how you will hear about a question or feedback.");
    return NextResponse.json({ ok: sent > 0, sent });
  }
  const s = b?.subscription;
  if (typeof s?.endpoint !== "string" || typeof s.keys?.p256dh !== "string" || typeof s.keys?.auth !== "string") {
    return no("bad_request", 400);
  }
  const { error } = await supabaseAdmin().from("project_devices")
    .upsert({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
  if (error) { console.error("project device failed:", error.message); return no("unavailable", 500); }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!(await isMaster(req))) return no("unauthorised", 403);
  const b = await req.json().catch(() => null);
  if (typeof b?.endpoint !== "string") return no("bad_request", 400);
  const { error } = await supabaseAdmin().from("project_devices").delete().eq("endpoint", b.endpoint);
  return error ? no("unavailable", 500) : NextResponse.json({ ok: true });
}
