"use client";

/**
 * A copy button that says it worked. The plain ones copied in silence, so
 * people pressed them again, or never trusted that the link was theirs.
 */
import { useEffect, useState } from "react";

export function CopyButton({ text, label = "Copy", className, style }: {
  text: string; label?: string; className?: string; style?: React.CSSProperties;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button type="button" className={className} style={style} aria-live="polite"
      onClick={() => navigator.clipboard?.writeText(text).then(() => setDone(true)).catch(() => {})}>
      {done ? "Copied" : label}
    </button>
  );
}
