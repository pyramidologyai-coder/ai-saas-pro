/**
 * Who may open the project page (/project).
 *
 * Three readers. The master password sees everything and can edit. A "team"
 * person sees everything. A "guest" sees all but the team sections, which is
 * where unfinished security work is written down.
 *
 * Each person has their own key so that one can be removed without changing
 * everybody else's. The cookie proves which person it is; the row is read on
 * every request, so removing somebody works at once and not in two weeks.
 */
import { createHash, createHmac, randomInt } from "crypto";
import type { NextRequest } from "next/server";
import { safeEqual, verifiedScope } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export const PROJECT_COOKIE = "automology_project";
export const PROJECT_SECONDS = 60 * 60 * 24 * 30;

export type Reader = { master: boolean; level: "team" | "guest"; id: string | null; name: string; guide: string | null };

// No 0, O, 1, I or L: keys get read aloud and typed on phones.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 16 characters, about 79 bits, in groups of four. */
export function newKey(): string {
  const c = Array.from({ length: 16 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  return c.match(/.{4}/g)!.join("-");
}

/** Spaces, dashes and case do not matter when somebody types a key. */
export function hashKey(key: string): string {
  return createHash("sha256").update(key.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");
}

// The key's hash is part of what is signed, so giving somebody a new link also
// ends whatever was signed in with the old one.
function sign(id: string, issued: string, keyHash: string): string {
  return createHmac("sha256", process.env.DASHBOARD_PASSWORD ?? "")
    .update(`project:v1:${id}:${issued}:${keyHash}`).digest("hex");
}

export function projectCookie(id: string, keyHash: string): string {
  const issued = String(Math.floor(Date.now() / 1000));
  return `${id}:${issued}:${sign(id, issued, keyHash)}`;
}

/** Is this the owner? A failed session lookup counts as no. */
export async function isMaster(req: NextRequest): Promise<boolean> {
  try { return (await verifiedScope(req)).master; } catch { return false; }
}

/** Who is reading, or null. Throws if the database cannot answer. */
export async function projectReader(req: NextRequest): Promise<Reader | null> {
  if (await isMaster(req)) return { master: true, level: "team", id: null, name: "You", guide: null };

  const parts = (req.cookies.get(PROJECT_COOKIE)?.value ?? "").split(":");
  if (parts.length !== 3 || !process.env.DASHBOARD_PASSWORD) return null;
  const [id, issued, sig] = parts;
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^\d{10}$/.test(issued)) return null;
  const age = Math.floor(Date.now() / 1000) - Number(issued);
  if (age < -60 || age >= PROJECT_SECONDS) return null;

  const { data, error } = await supabaseAdmin().from("project_people")
    .select("id,name,level,key_hash,guide").eq("id", id).is("removed_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || !safeEqual(sig, sign(id, issued, data.key_hash))) return null;
  return { master: false, level: data.level === "team" ? "team" : "guest", id, name: data.name, guide: data.guide };
}
