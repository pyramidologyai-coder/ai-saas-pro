"use client";

/**
 * The design page, framed. It is a finished page of its own with votes and
 * notes, so it gets the whole screen and only a way back above it.
 */

import { useEffect, useRef, useState } from "react";
import { Dots } from "@/components/Dots";

const KEEP = "project-designs";

export default function Designs() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState<{ src: string; name: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Asked first, because a frame that is refused shows the reader raw code.
    fetch("/api/project/file/designs?check=1", { cache: "no-store" }).then(r => {
      if (r.status === 401) { window.location.replace("/project"); return; }
      if (!r.ok) { setFailed(true); return; }
      const at = new URLSearchParams(window.location.search);
      let name = "";
      try { name = localStorage.getItem(KEEP) ?? ""; } catch { /* Private browsing: votes last for this visit. */ }
      setOpen({ src: `/api/project/file/designs?v=${at.get("v") ?? ""}${window.location.hash}`, name });
    }).catch(() => setFailed(true));

    const keep = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      // The framed page has no sign-in of its own, so its answers are sent from
      // here, and it is told how that went.
      if (typeof e.data?.projectAnswers === "string") {
        fetch("/api/project/messages", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: "feedback", section: "Design", body: e.data.projectAnswers }),
        }).then(r => r.json()).catch(() => ({ ok: false }))
          .then(r => frame.current?.contentWindow?.postMessage({ projectSent: r.ok ? "yes" : r.reason ?? "failed" }, "*"));
        return;
      }
      if (!e.data?.projectFile) return;
      try { localStorage.setItem(KEEP, JSON.stringify(e.data.projectFile)); } catch { /* As above. */ }
    };
    window.addEventListener("message", keep);
    return () => window.removeEventListener("message", keep);
  }, []);

  return (
    <div className="pd">
      <header><a href="/project#design">Back to project status</a></header>
      {failed ? <p role="alert">The designs did not load. Refresh the page to try again.</p>
        : <>
            {/* The page is over a megabyte. Without a word here a phone on a slow
                line shows plain white, which looks broken. */}
            {!ready && <div className="pd-wait">Loading the designs. If nothing shows soon, refresh the page.<Dots /></div>}
            {open && <iframe ref={frame} title="Automology designs" src={open.src} name={open.name}
                             style={ready ? undefined : { visibility: "hidden" }} onLoad={() => setReady(true)}
                             sandbox="allow-scripts" allow="clipboard-write *; web-share *" />}
          </>}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
    </div>
  );
}

const CSS = `
body{margin:0}
.pd{height:100vh;height:100dvh;display:flex;flex-direction:column;background:#fff;color:#0B0B0B;font-family:"Outfit",system-ui,sans-serif;font-size:17px}
.pd header{flex:none;padding:0 clamp(12px,3vw,24px);border-bottom:1px solid #E8E8E8}
.pd header a{display:inline-flex;align-items:center;min-height:48px;color:inherit;font-weight:550;text-underline-offset:4px}
.pd header a:focus-visible{outline:2px solid #0B0B0B;outline-offset:-3px}
.pd iframe{flex:1;width:100%;border:0;min-height:0}
.pd :is(p,.pd-wait){padding:24px}
`;
