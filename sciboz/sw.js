// Service worker TEAM SCIBOZ (scope /sciboz/) : notifications push uniquement, aucun cache. Corps reçu : { title, body, url, tag }.
self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(typeof d.title === "string" && d.title ? d.title : "Team Sciboz", {
    body: typeof d.body === "string" ? d.body : "", tag: typeof d.tag === "string" ? d.tag : undefined,
    icon: "/sciboz/assets/icone-192.png", badge: "/sciboz/assets/icone-192.png", data: { url: typeof d.url === "string" ? d.url : "/sciboz/planning/" },
  }));
});
// Ouvre l'adresse de la notification (limitée à /sciboz/) en réutilisant un onglet déjà ouvert.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  let cible = new URL("/sciboz/planning/", self.location.origin);
  try { const u = new URL((e.notification.data && e.notification.data.url) || "", self.location.origin); if (u.origin === self.location.origin && u.pathname.startsWith("/sciboz/")) cible = u; } catch { /* adresse invalide */ }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((onglets) => {
    const ouvert = onglets.find((c) => new URL(c.url).pathname.startsWith("/sciboz/"));
    if (ouvert) return ouvert.focus().then((c) => (c && "navigate" in c ? c.navigate(cible.href) : c)).catch(() => self.clients.openWindow(cible.href));
    return self.clients.openWindow(cible.href);
  }));
});
