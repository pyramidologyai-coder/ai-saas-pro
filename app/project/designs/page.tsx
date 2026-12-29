/** The designs, full screen. A server file only so that it can carry metadata. */
import Designs from "./Designs";

export const metadata = {
  title: "Automology · Designs",
  description: "Private. Opens with a personal link.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <Designs />;
}
