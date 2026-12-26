// Network first, so a new release shows up at once. The cache only serves when offline.
const CACHE = 'liburans-v2';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/wrapped.css',
  'vendor/maplibre/maplibre-gl.css',
  'vendor/maplibre/maplibre-gl-csp.js',
  'vendor/maplibre/maplibre-gl-csp-worker.js',
  'icons/icon-192.png',
  'fonts/figtree-latin-400-normal.woff2',
  'fonts/figtree-latin-600-normal.woff2',
  'fonts/figtree-latin-800-normal.woff2',
  'js/app.js',
  'js/export.js',
  'js/geo.js',
  'js/icons.js',
  'js/images.js',
  'js/map.js',
  'js/model.js',
  'js/music.js',
  'js/rail.js',
  'js/routing.js',
  'js/search.js',
  'js/slides.js',
  'js/sound.js',
  'js/srm.js',
  'js/stage.js',
  'js/store.js',
  'js/util.js',
  'js/views/common.js',
  'js/views/data.js',
  'js/views/explore.js',
  'js/views/pages.js',
  'js/views/period.js',
  'js/views/trip-detail.js',
  'js/views/trip-form.js',
  'js/wrapped.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Only this site's own files. Map tiles, search and routing always go to the network.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(fetch(event.request)
    .then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
      return res;
    })
    .catch(() => caches.match(event.request, { ignoreSearch: true })));
});
