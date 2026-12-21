// Service worker: makes Dites-le installable and opens instantly, even offline.
// Only the app's own files are cached. Dictionary lookups (/api/) always go to
// the network, so results are never stale and nothing personal is stored.
const VERSION = 'dites-le-v4';
// Paths are relative to where the app is hosted (/ or /dites-le/ on GitHub Pages).
const BASE = new URL('./', self.location).pathname;
const SHELL = ['', 'app.js', 'api.js', 'dom.js', 'verbs.js', 'verbs.json', 'style.css', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'].map((p) => BASE + p);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith(BASE + 'api/')) return;
  if (e.request.mode === 'navigate') {
    // Network first for pages, cached shell when offline.
    e.respondWith(fetch(e.request).catch(() => caches.match(BASE)));
    return;
  }
  // Stale-while-revalidate for static files.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(e.request);
      const fresh = fetch(e.request).then((res) => {
        if (res.ok && (SHELL.includes(url.pathname) || url.pathname === BASE + 'words.csv')) cache.put(e.request, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
