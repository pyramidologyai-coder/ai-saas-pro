"use client";

import { useEffect } from "react";
import { BrushMan } from "@/components/BrushMan";

/** When a page breaks. Says so plainly and offers the one thing that usually helps. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="a-lost" style={{ "--field": "#CF3519", "--deep": "#B32A11", "--on": "#FFFFFF" } as React.CSSProperties}>
      <BrushMan className="a-lost-man" />
      <div>
        <h1>That didn&apos;t work.</h1>
        <p>Something went wrong on our side. Nothing you did, and nothing is lost.</p>
        <button type="button" onClick={reset}>Try again</button>
      </div>
    </main>
  );
}
