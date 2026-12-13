// Service worker Vinicellar : lancement rapide depuis l'écran d'accueil et page hors ligne.
// Ne met en cache que les fichiers du site et les bibliothèques versionnées des CDN.
// Supabase (données, photos signées, fonctions IA) et toute requête autre que GET passent sans cache.
const VERSION = "vinicellar-offline-20261213";
const STATIC = VERSION + "-static"; // CSS, JS, images, polices
const PAGES = VERSION + "-pages";   // pages déjà visitées
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/assets/img/icon.svg", "/assets/img/icon-192.png"];
const MAX_STATIC = 120;
// Fichiers externes immuables (version exacte dans l'adresse) : servis depuis le cache.
// (paquets « @scope/nom@1.2.3 » compris : sans cela supabase-js n'est jamais gardé et l'app ne démarre pas hors ligne)
const IMMUTABLE = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/(?:@[^/]+\/)?[^/@]+@\d|fonts\.gstatic\.com\/)/;
// Pages de l'app gardées d'avance, avec leurs scripts, pour s'ouvrir sans réseau à la cave.
const SHELL = ["/app/", "/app/fiche.html", "/app/ajouter.html", "/app/sortir.html"];

self.addEventListener("install", (e) => {
  e.waitUntil(Promise.all([caches.open(STATIC).then((c) => c.addAll(PRECACHE)), shell()]).then(() => self.skipWaiting()));
});

// Un échec ici ne bloque jamais l'installation : la page sera simplement gardée à sa première visite.
async function shell() {
  const pages = await caches.open(PAGES), statics = await caches.open(STATIC);
  await Promise.all(SHELL.map(async (p) => {
    try {
      const res = await fetch(p);
      if (!res.ok) return;
      await pages.put(self.location.origin + p, res.clone());
      const html = await res.text();
      const files = [...html.matchAll(/(?:src|href)="((?:\/assets\/|https:\/\/cdn\.jsdelivr\.net\/)[^"]+\.(?:js|css)[^"]*)"/g)].map((m) => m[1]);
      await Promise.all(files.map(async (f) => {
        try {
          if (f.startsWith("/")) return await statics.add(f);
          if (IMMUTABLE.test(f)) await statics.put(f, await fetch(f, { mode: "no-cors" }));   // même requête que la balise <script>
        } catch { /* gardé plus tard, à son premier chargement */ }
      }));
    } catch { /* idem */ }
  }));
}

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC && k !== PAGES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (IMMUTABLE.test(req.url)) return e.respondWith(immutable(req));
  if (url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  if (req.mode === "navigate") return e.respondWith(page(req, url));
  if (/\.(?:css|js|png|jpe?g|webp|svg|ico|woff2?|webmanifest)$/.test(url.pathname)) e.respondWith(asset(e, req));
});

// Pages : réseau d'abord ; si le réseau tarde plus de 4 s ou échoue, dernière version visitée, sinon page hors ligne.
// Les liens d'invitation et de mot de passe (jeton à usage unique) ne sont jamais gardés.
async function page(req, url) {
  const keep = !url.search.includes("token_hash");
  const cache = await caches.open(PAGES);
  const key = url.origin + url.pathname; // la même page quel que soit ?loc= ou ?id=
  const cached = keep ? await cache.match(key) : null;
  const net = fetch(req).then((res) => {
    if (keep && res.ok && res.type === "basic") cache.put(key, res.clone());
    return res;
  });
  if (!cached) return net.catch(async () => (await caches.match(OFFLINE)) || Response.error());
  return Promise.race([net, new Promise((ok) => setTimeout(() => ok(cached), 4000))]).catch(() => cached);
}

// Fichiers du site : copie en cache servie tout de suite, mise à jour en arrière-plan.
async function asset(e, req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  const net = fetch(req).then(async (res) => {
    if (res.ok) {
      await cache.put(req, res.clone());
      const keys = await cache.keys();
      if (keys.length > MAX_STATIC) await Promise.all(keys.slice(0, keys.length - MAX_STATIC).map((k) => cache.delete(k)));
    }
    return res;
  });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  try { return await net; } catch (err) { return (await caches.match(req, { ignoreSearch: true })) || Response.error(); }
}

async function immutable(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") cache.put(req, res.clone());
  return res;
}

// Notifications des alertes de prix (Web Push, envoyées par la fonction « watch »).
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Vinicellar", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Vinicellar", {
    body: d.body || "", tag: d.tag || "vinicellar", icon: "/assets/img/icon-192.png", badge: "/assets/img/icon-192.png", data: { url: d.url || "/app/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/app/", self.location.origin).href;
  // Page d'un shop (alerte de prix) : ouverte telle quelle, l'app reste où elle était.
  if (!url.startsWith(self.location.origin)) { e.waitUntil(self.clients.openWindow(url)); return; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin));
    return open ? open.navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url);
  }));
});
