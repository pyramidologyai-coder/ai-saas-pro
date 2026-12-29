/*
 * The dashboard's service worker. It does one thing: show an alert that a
 * customer is waiting, and open the conversation when it is tapped. No
 * caching: every page is live data, and a stale copy of the inbox would be
 * worse than none.
 *
 * Registered from components/AlertsSwitch.tsx with scope /dashboard/.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let a = {};
  try { a = e.data ? e.data.json() : {}; } catch { a = { body: e.data && e.data.text() }; }
  const title = a.title || "A customer is waiting";
  e.waitUntil(self.registration.showNotification(title, {
    body: a.body || "Open the inbox to answer.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    // The same conversation replaces its earlier alert instead of stacking,
    // but still buzzes, because something new has been said.
    tag: a.tag || undefined,
    renotify: !!a.tag,
    data: { url: a.url || "/dashboard" },
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/dashboard", self.location.origin).href;
  e.waitUntil((async () => {
    // Reuse an open dashboard tab rather than opening another one each time.
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const t of tabs) {
      if (new URL(t.url).pathname.startsWith("/dashboard") && "focus" in t) {
        await t.focus();
        if ("navigate" in t) return t.navigate(url);
        return;
      }
    }
    return self.clients.openWindow(url);
  })());
});
