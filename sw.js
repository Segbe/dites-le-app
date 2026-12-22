// Service worker: makes Dites-le installable and opens instantly, even offline.
// Only the app's own files are cached. Dictionary lookups (/api/) always go to
// the network, so results are never stale and nothing personal is stored.
const VERSION = 'dites-le-v16';
// Paths are relative to where the app is hosted (/ or /dites-le/ on GitHub Pages).
const BASE = new URL('./', self.location).pathname;
const SHELL = ['', 'app.js', 'api.js', 'dom.js', 'audio.js', 'sentences.js', 'verbs.js', 'verbs.json', 'idioms.js', 'idioms.json', 'bank.js', 'review.js', 'atelier.js', 'fauxamis.js', 'fauxamis.json', 'phrasal.js', 'phrasal.json', 'speech.js', 'speech.json', 'intonation.js', 'intonation.json', 'shadowing.js', 'shadowing.json', 'pronpractice.js', 'prefetch.js', 'style.css', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'].map((p) => BASE + p);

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
  // Network first (always the latest version when online), cache when offline.
  e.respondWith(
    // Revalidate with the server (cheap 304s) so a new version shows up at once,
    // instead of waiting for the browser's 10-minute HTTP cache on GitHub Pages.
    (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })).then((res) => {
      if (res.ok && (SHELL.includes(url.pathname) || url.pathname === BASE + 'words.csv' || url.pathname.startsWith(BASE + 'shared/'))) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? caches.match(BASE) : Response.error()))
  );
});
