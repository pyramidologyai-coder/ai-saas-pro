/**
 * GET /api/project/file/<slug> — a picture or a page kept with the project page.
 *
 *   ?check=1   only says whether this reader may open it
 */
import { NextRequest, NextResponse } from "next/server";
import { projectReader } from "@/lib/project";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// A stored page runs its own script, so it is shut in: the sandbox gives it no
// origin, which keeps it away from the reader's session, and nothing it holds
// can be sent anywhere. The page around it frames it, nobody else may.
const SHUT_IN = [
  "sandbox allow-scripts", "default-src 'none'", "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:", "frame-ancestors 'self'",
].join("; ");

// With no origin there is no localStorage either, and the design page keeps the
// reader's votes and notes there. This stands in for it: what was saved arrives
// as the frame's name, and changes are handed to the page around it to keep.
const STORAGE = `<script>(()=>{let s={};try{s=JSON.parse(window.name)||{}}catch(e){}
Object.defineProperty(window,"localStorage",{value:{getItem:k=>k in s?s[k]:null,
setItem:(k,v)=>{s[k]=String(v);parent.postMessage({projectFile:s},"*")}}})})()</script>`;

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  try {
    if (!(await projectReader(req))) {
      return NextResponse.json({ ok: false, reason: "sign_in" }, { status: 401 });
    }
    if (req.nextUrl.searchParams.get("check")) return NextResponse.json({ ok: true });

    const { data, error } = await supabaseAdmin().from("project_files")
      .select("mime,body").eq("slug", params.slug).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ ok: false, reason: "not_found" }, { status: 404 });

    const headers = { "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" };
    if (data.mime === "image/jpeg") {
      return new NextResponse(Buffer.from(data.body, "base64"), {
        headers: { ...headers, "content-type": "image/jpeg" },
      });
    }
    return new NextResponse(data.body.replace("<head>", () => `<head>${STORAGE}`), {
      headers: { ...headers, "content-type": "text/html; charset=utf-8", "content-security-policy": SHUT_IN },
    });
  } catch (e: any) {
    console.error("project file failed:", e?.message ?? e);
    return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 500 });
  }
}
