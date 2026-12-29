// Saves the whole app on the phone. Everything opens from the saved copy; a new version replaces it as one piece.
const CACHE = 'trail-32bed0d746';
const FILES = [
 "./",
 "app.css",
 "data/map-ep.json",
 "data/map-eu.json",
 "data/map-hs.json",
 "data/map-is.json",
 "data/map-mk.json",
 "data/map-us.json",
 "data/parks.json",
 "data/trip.enc.json",
 "fonts/figtree.woff2",
 "fonts/yeseva.woff2",
 "icons/icon-180.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "index.html",
 "js/app.js",
 "js/config.js",
 "js/core.js",
 "js/live.js",
 "js/map.js",
 "js/photos.js",
 "js/sync.js",
 "manifest.webmanifest",
 "vendor/firebase.js",
 "vendor/leaflet.css",
 "vendor/leaflet.js"
];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('trail-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request)).then(r => r || fetch(e.request)));
});
