/**
 * Lets the dashboard be added to a phone's Home Screen and opened like an app.
 * On an iPhone that is the only way a web page may send notifications (Apple's
 * rule since iOS 16.4), so without the manifest an owner with an iPhone could
 * never get an alert that a customer is waiting. See components/AlertsSwitch.tsx.
 */
// Not /dashboard.webmanifest: middleware guards every path that starts with
// /dashboard, so the browser's fetch of the manifest was sent to the login page.
export const metadata = {
  manifest: "/automology.webmanifest",
  appleWebApp: { capable: true, title: "Automology", statusBarStyle: "default" as const },
  icons: { icon: "/favicon.svg", apple: "/icons/icon-180.png" },
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
