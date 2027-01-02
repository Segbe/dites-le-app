// Service worker: makes Dites-le installable and opens instantly, even offline.
// Only the app's own files are cached. Dictionary lookups (/api/) always go to
// the network, so results are never stale and nothing personal is stored.
const VERSION = 'dites-le-v77';
// The speech runtime (vendor/, 27 MB) has its own cache, kept across app
// updates; its name changes only when the runtime itself changes.
const VENDOR_CACHE = 'dites-le-vendor-tjs4.3.2';
// Paths are relative to where the app is hosted (/ or /dites-le/ on GitHub Pages).
const BASE = new URL('./', self.location).pathname;
const SHELL = ['', 'app.js', 'api.js', 'dom.js', 'audio.js', 'sentences.js', 'realvoice.js', 'cards.json', 'voices.json', 'near.json', 'verbs.js', 'verbs.json', 'idioms.js', 'idioms.json', 'bank.js', 'bankplay.js', 'seen.js', 'tour.js', 'review.js', 'atelier.js', 'fauxamis.js', 'fauxamis.json', 'phrasal.js', 'phrasal.json', 'speech.js', 'speech.json', 'intonation.js', 'intonation.json', 'shadowing.js', 'shadowing.json', 'pronpractice.js', 'wordquiz.js', 'links.json', 'prefetch.js', 'daily.js', 'daily.json', 'level.js', 'backup.js', 'sounds.js', 'sounds.json', 'sounds-engine.js', 'sounddraw.js', 'soundmap.js', 'prons.txt', 'roleplay.js', 'roleplay.json', 'roleplay-judge.js', 'freetalk.js', 'freetalk-brain.js', 'chat-worker.js', 'terms.js', 'heart.js', 'heart.json', 'podcasts.js', 'french.js', 'player.js', 'quick.js', 'wipe.js', 'podcasts.json', 'terms.json', 'grammar.js', 'quantifiers.js', 'world.js', 'worldmap.js', 'films.js', 'geo.json', 'map.json', 'anatomy.json', 'illness.json', 'history.json', 'films.json', 'quantifiers.json', 'grammar.json', 'pictures.js', 'pictures.json', 'score.js', 'sayit.js', 'online.js', 'ownai.js', 'ownai-panel.js', 'talk-rules.js', 'settings.js', 'settings-page.js', 'pages.js', 'theme.js', 'trust.js', 'stt-worker.js', 'style.css', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'].map((p) => BASE + p);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dites-le') && k !== VERSION && k !== VENDOR_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith(BASE + 'api/') || url.pathname.startsWith(BASE + 'voices/')) return;
  if (url.pathname.startsWith(BASE + 'vendor/')) {
    // Cache first: these files never change under the same cache name.
    e.respondWith(caches.open(VENDOR_CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((res) => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    })));
    return;
  }
  // Network first (always the latest version when online), cache when offline.
  e.respondWith(
    // Revalidate with the server (cheap 304s) so a new version shows up at once,
    // instead of waiting for the browser's 10-minute HTTP cache on GitHub Pages.
    (e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })).then((res) => {
      if (res.ok && (SHELL.includes(url.pathname) || url.pathname === BASE + 'words.csv' || url.pathname === BASE + 'french.txt' || url.pathname.startsWith(BASE + 'frdict/') || url.pathname.startsWith(BASE + 'defs/') || url.pathname.startsWith(BASE + 'shared/') || url.pathname.startsWith(BASE + 'pics/') || url.pathname.startsWith(BASE + 'flags/') || url.pathname.startsWith(BASE + 'figs/') || url.pathname.startsWith(BASE + 'sents/'))) {
        const copy = res.clone();
        // Without what follows « ? »: words looked up and sign-in codes are not kept.
        caches.open(VERSION).then((c) => c.put(url.origin + url.pathname, copy));
      }
      return res;
    }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match(BASE) : Response.error()))
  );
});
