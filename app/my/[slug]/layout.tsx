import { tenantMeta } from "@/lib/tenantMeta";

/** The business's name in the tab and on a shared link, never ours. See lib/tenantMeta. */
export function generateMetadata({ params }: { params: { slug: string } }) {
  return tenantMeta(params.slug, "Your appointments");
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
