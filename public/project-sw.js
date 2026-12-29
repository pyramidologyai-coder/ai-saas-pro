/*
 * Shows the owner an alert when somebody writes on the project page. Apart from
 * sw.js, whose alerts open a business's inbox. No caching: the page is live.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let a = {};
  try { a = e.data ? e.data.json() : {}; } catch { /* the default text will do */ }
  e.waitUntil(self.registration.showNotification(a.title || "New question on the project page", {
    body: a.body || "Open the project page to read it.",
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = tabs.find(t => new URL(t.url).pathname === "/project");
    if (!open) return self.clients.openWindow("/project#questions");
    await open.focus();
    // The page is already showing, so it only has to fetch the new message.
    open.postMessage("project-message");
  })());
});
