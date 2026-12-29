/** The project page. A server file only so that it can carry metadata. */
import ProjectPage from "./ProjectPage";

export const metadata = {
  title: "Automology · Project status",
  description: "Private. Opens with a personal link.",
  // The words need a key, but the address should not turn up in a search either.
  robots: { index: false, follow: false },
  // An iPhone only allows alerts for a page that is on the Home Screen.
  manifest: "/project.webmanifest",
  icons: { icon: "/favicon.svg", apple: "/icons/icon-180.png" },
};

export default function Page() {
  return <ProjectPage />;
}
