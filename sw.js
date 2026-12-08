// Offline support: serve the app from cache, refresh the cache in the background.
// Bump VERSION when you change files so phones pick up the new version.
const VERSION = 'v8';
const CACHE = `notes-${VERSION}`;
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/groceries.css',
  'js/app.js', 'js/settings.js', 'js/store.js', 'js/ui.js', 'js/modules/index.js', 'js/modules/notes.js',
  'js/modules/recipes.js', 'js/modules/shopping.js', 'js/modules/groceries.js', 'js/modules/groceries-ui.js',
  'js/modules/workouts.js', 'css/workouts.css', 'js/modules/agenda.js', 'css/agenda.css', 'js/modules/todos.js', 'css/todos.css', 'js/modules/habits.js', 'css/habits.css', 'js/modules/today.js', 'js/modules/more.js', 'css/today.css',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const network = fetch(e.request)
        .then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; })
        .catch(() => cached);
      return cached || network;
    })
  );
});
