// Jono Dash service worker. Caches the app shell only (this site's own files), so the app opens
// offline and shows the copy of the hub data the page keeps in localStorage. It never touches
// requests to other sites, so hub requests (script.google.com) are never cached.
const VERSION = "__VERSION__";
const CACHE = `jono-dash-${VERSION}`;
const SHELL = __FILES__;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("jono-dash-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the hub and everything else: straight to the network
  if (req.mode === "navigate") {
    // the page: fresh when online, the cached shell when not
    e.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true })
      .then((r) => r || caches.match("./index.html", { ignoreSearch: true })).then((r) => r || caches.match("./"))));
    return;
  }
  // the shell's own files (hashed names): cache first, and keep any not cached yet (another font subset)
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && url.pathname.includes("/assets/")) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
