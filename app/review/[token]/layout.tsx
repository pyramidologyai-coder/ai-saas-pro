import { plainMeta } from "@/lib/tenantMeta";

/** A customer opens this from the business's message, so our name stays off it. */
export const metadata = plainMeta("How was your visit?");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
