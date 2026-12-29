import { plainMeta } from "@/lib/tenantMeta";

/** Opened from the business's email, so our name stays off it. */
export const metadata = plainMeta("Unsubscribe");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
