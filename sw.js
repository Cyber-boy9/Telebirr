const CACHE_NAME = 'telebirr-pwa-v5';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './send-money.html',
  './css/style.css',
  './js/app.js',
  './manifest.json',
  './assets/telebirr-logo.png',
  './assets/qrcode.jpg',
  './assets/fayda.jpg',
  './assets/zemenn.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Uses addAll so all core assets are cached; if one optional image isn't in assets/ yet,
      // remove that line or swap it to your exact filename.
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests (page loads / switching between index.html and send-money.html)
    // Return cached pages immediately, then refresh their cache in the background.
  if (event.request.mode === 'navigate') {
    const networkUpdate = fetch(event.request).then((networkResponse) => {
      if (networkResponse && networkResponse.status === 200) {
        const copy = networkResponse.clone();
        return caches.open(CACHE_NAME)
          .then((cache) => cache.put(event.request, copy))
          .then(() => networkResponse);
      }
      return networkResponse;
    });

    event.waitUntil(networkUpdate.then(() => undefined).catch(() => {}));

    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;

        return networkUpdate.catch(() => caches.match('./index.html'));
      })
    );
    return;
  }

  // Static assets: cache-first, with network fallback + dynamic cache fill
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
        }
        return networkResponse;
      }).catch(() => cachedResponse);
    })
  );
});
