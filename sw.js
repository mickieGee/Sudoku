// Service worker: lets the installed app work offline.
// Network first, so a new version shows up as soon as the phone is online;
// falls back to the cached copy when offline.
const CACHE = 'sudoku-v3';
const FILES = [
  './', './index.html', './styles.css', './manifest.webmanifest', './icon.svg',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './src/core/board.js', './src/core/solver.js', './src/core/generator.js', './src/core/game.js', './src/core/killer.js',
  './src/core/logic.js', './src/core/expert-bank.js',
  './src/ui/app.js', './src/ui/hints.js', './src/ui/storage.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
