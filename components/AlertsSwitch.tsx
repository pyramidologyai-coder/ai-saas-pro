"use client";

/**
 * "Alert me on this device": turns on Web Push alerts for the signed-in person
 * on this browser, so a customer who asks for a person, or writes while a
 * person has the conversation, buzzes their phone or computer (lib/push.ts).
 *
 * Each browser has to say yes for itself, so this lives wherever the owner is
 * likely to be: the inbox header and the dashboard sidebar.
 *
 * Every state says what to do next rather than hiding the switch. In
 * particular an iPhone in Safari cannot subscribe at all until the dashboard
 * is on the Home Screen; without saying so the button would just do nothing.
 */
import { useCallback, useEffect, useState } from "react";

type State = "checking" | "unsupported" | "ios" | "denied" | "off" | "on" | "busy" | "master";

export function AlertsSwitch({ slug, color = "#0B0B0B", plain = false }: { slug: string; color?: string; plain?: boolean }) {
  const [state, setState] = useState<State>("checking");
  const [note, setNote] = useState<string | null>(null);

  const subscription = useCallback(async () => {
    const reg = await navigator.serviceWorker.getRegistration("/dashboard/");
    return reg ? reg.pushManager.getSubscription() : null;
  }, []);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // iOS Safari has none of these outside a Home Screen app.
        setState(/iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      try {
        const sub = await subscription();
        if (sub && Notification.permission === "granted") {
          // Tell the server again: it may have dropped the device after failed
          // sends, or this browser may now be signed in as someone else.
          const r = await save(slug, sub);
          setState(r?.reason === "sign_in_as_the_business" ? "master" : r?.ok ? "on" : "off");
        } else setState("off");
      } catch { setState("off"); }
    })();
  }, [slug, subscription]);

  async function turnOn() {
    setState("busy"); setNote(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/dashboard/" });
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const { key } = await (await fetch("/api/push", { cache: "no-store" })).json();
      if (!key) { setNote("Alerts are not set up on the server yet."); setState("off"); return; }
      let sub = await reg.pushManager.getSubscription();
      // A subscription made with an older key can never be delivered to.
      if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
      sub = sub ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(key) });
      const r = await save(slug, sub);
      if (r?.ok) { setState("on"); setNote("Alerts are on. Send a test to check this device buzzes."); }
      else if (r?.reason === "sign_in_as_the_business") setState("master");
      else if (r?.reason === "not_allowed") { setNote("Your role cannot answer chats, so there is nothing to alert you about."); setState("off"); }
      else { setNote("Could not save this device. Try again."); setState("off"); }
    } catch (e: any) {
      setNote(`This browser refused: ${String(e?.message ?? e).slice(0, 120)}`);
      setState("off");
    }
  }

  async function turnOff() {
    setState("busy"); setNote(null);
    try {
      const sub = await subscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" },
          body: JSON.stringify({ slug, endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } catch { setState("on"); setNote("Could not turn alerts off. Try again."); }
  }

  async function test() {
    setNote("Sending…");
    try {
      const r = await (await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug, action: "test" }) })).json();
      setNote(r?.ok ? "Sent. It should appear within a few seconds."
        : r?.reason === "no_devices" ? "This device is not saved. Turn alerts off and on again."
        : "The alert service refused it. Turn alerts off and on again.");
    } catch { setNote("Not sent. Check your connection."); }
  }

  const text: Record<State, string> = {
    checking: "", busy: "One moment…",
    unsupported: "This browser cannot show alerts.",
    ios: "For alerts on iPhone: tap Share, then Add to Home Screen, and open the dashboard from there.",
    denied: "Alerts are blocked for this site. Allow notifications in your browser settings, then reload.",
    off: "", on: "Alerts on for this device", master: "Sign in with the business's own code to get alerts.",
  };

  if (state === "checking") return null;

  if (plain) {
    // The sidebar: one line that matches its other links.
    if (state === "off") return <button onClick={turnOn}>Alert me on this device</button>;
    if (state === "on") return <button onClick={turnOff} title="Turn alerts off for this device">Alerts on · turn off</button>;
    return null;
  }

  return (
    <div style={S.wrap}>
      {state === "off" && (
        <button onClick={turnOn} style={{ ...S.btn, color, borderColor: color }}>Alert me on this device</button>
      )}
      {state === "on" && (
        <>
          <span style={S.on}><i style={{ ...S.dot, background: "#1DB45A" }} />{text.on}</span>
          <button onClick={test} style={S.quiet}>Send a test</button>
          <button onClick={turnOff} style={S.quiet}>Turn off</button>
        </>
      )}
      {state !== "off" && state !== "on" && <span style={S.note}>{text[state]}</span>}
      {note && <span style={S.note} role="status">{note}</span>}
    </div>
  );
}

async function save(slug: string, sub: PushSubscription) {
  try {
    const r = await fetch("/api/push", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, subscription: sub.toJSON(), device: deviceName() }),
    });
    return await r.json();
  } catch { return null; }
}

/** "Chrome on Android": enough to tell your own devices apart, nothing more. */
function deviceName(): string {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Mac OS X/.test(ua) ? "Mac"
    : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "a device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari" : "a browser";
  return `${br} on ${os}`;
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

function sameKey(sub: PushSubscription, key: string): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k), b = fromB64url(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

const S: Record<string, React.CSSProperties> = {
  wrap: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  btn: { background: "none", border: "1px solid", borderRadius: 99, padding: "10px 16px", fontSize: 15, fontWeight: 550, cursor: "pointer", fontFamily: "inherit" },
  quiet: { background: "none", border: "1px solid #E8E8E8", color: "#575757", borderRadius: 99, padding: "8px 14px", fontSize: 14, cursor: "pointer", fontFamily: "inherit" },
  on: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 15, color: "#333" },
  dot: { width: 8, height: 8, borderRadius: "50%", display: "inline-block" },
  note: { fontSize: 14, color: "#575757", maxWidth: "46ch", lineHeight: 1.45 },
};
