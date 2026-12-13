// Keeps a complete copy of the app on the device, so it opens at once and works offline.
// scripts/build.mjs fills in the version and the files with their SHA-256 hashes. A new version is
// downloaded in full before it replaces the old one, and a file that doesn't match its hash (for
// example from a server that is halfway through an update) stops the download, so versions never mix.

const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const PREFIX = 'teamtime-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map(([file, integrity]) => new Request(file, { cache: 'reload', integrity })))));
});

self.addEventListener('activate', (event) => {
  // Other projects on the same github.io address share this storage, so only touch our own caches.
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // team.json always comes from the network. The app remembers the last one for when it's offline.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/team.json')) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true }))
    .then((saved) => saved ?? fetch(request)));
});
