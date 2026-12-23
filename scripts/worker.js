const version = 'as-r4-' + 'CACHE_KEY';
const assets = ASSETS;
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets)).then(() => self.skipWaiting())),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith('as-r4-') && k !== version)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  )
    return;
  const key = ['/', '/orbit', '/orbit/', '/orbit/link', '/therapist/link', '/therapist', '/therapist/', '/qr', '/qr/'].includes(url.pathname) ? '/index.html' : url.pathname;
  if (!assets.includes(key)) return;
  e.respondWith(caches.open(version).then(async (c) => (await c.match(key)) || fetch(e.request)));
});
