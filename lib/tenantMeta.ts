/**
 * What a business's own link looks like when it is shared.
 *
 * These pages had no metadata, so they inherited ours: a clinic that put its
 * link in WhatsApp got a card headed "Automology", and its customers' tabs
 * carried our name and our icon. The promise is that nothing on a client's
 * page says Automology, so the title, card and icon are theirs.
 *
 * Kept for ten minutes, because it is read before the page can start and a
 * name rarely changes. Any failure gives a plain title without our name.
 */
import { unstable_cache } from "next/cache";
import type { Metadata } from "next";
import { supabaseAdmin } from "@/lib/supabase";
import { isPale } from "@/lib/colour";

const read = unstable_cache(async (slug: string) => {
  const { data, error } = await supabaseAdmin().from("tenants")
    .select("name, tagline, brand_color").eq("slug", slug).maybeSingle();
  if (error) throw new Error(error.message);
  return data as { name: string; tagline: string | null; brand_color: string | null } | null;
}, ["tenant-meta"], { revalidate: 600 });

/** The first letter of the name on the business's colour. */
function icon(name: string, colour: string) {
  const letter = (Array.from(name.trim())[0] ?? "").toUpperCase().replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="13" fill="${colour}"/>` +
    `<text x="24" y="33" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="600" font-size="26" fill="${isPale(colour) ? "#0B0B0B" : "#fff"}">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export async function tenantMeta(slug: string, page?: string): Promise<Metadata> {
  try {
    const t = await read(slug);
    if (t) {
      const colour = /^#[0-9a-f]{6}$/i.test(t.brand_color ?? "") ? t.brand_color! : "#0B0B0B";
      const title = page ? `${page} · ${t.name}` : t.name;
      const description = t.tagline || `Message ${t.name}: ask a price, or book a time.`;
      return {
        title, description,
        icons: { icon: icon(t.name, colour) },
        openGraph: { title, description, siteName: t.name, type: "website" },
      };
    }
  } catch (e: any) {
    console.error("tenant metadata failed:", e?.message ?? e);
  }
  return plainMeta(page ?? "Chat");
}

/** For links that carry a private token: no name is looked up, and none is ours. */
export function plainMeta(title: string): Metadata {
  return { title, description: "", icons: { icon: "data:," }, openGraph: { title, type: "website" } };
}
