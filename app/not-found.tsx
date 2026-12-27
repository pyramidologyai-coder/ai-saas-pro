import { BrushMan } from "@/components/BrushMan";

/**
 * A wrong address. No name on it, because a mistyped link to a client's page
 * lands here too and those never say Automology.
 */
export const metadata = { title: "Page not found", icons: { icon: "data:," } };

export default function NotFound() {
  return (
    <main className="a-lost" style={{ "--field": "#FFC629", "--deep": "#F3AE00", "--on": "#1F1600" } as React.CSSProperties}>
      <BrushMan className="a-lost-man" />
      <div>
        <h1>There&apos;s nothing here.</h1>
        <p>The address may be mistyped, or the page has moved.</p>
        <a href="/">Go to the start</a>
      </div>
    </main>
  );
}
