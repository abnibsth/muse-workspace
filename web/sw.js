// Menyimpan tampilan saja agar aplikasi tetap terbuka saat laptop mati. /api/ tidak pernah disimpan.
const CACHE = 'mw-6';
const FILES = [
  '/',
  '/app.js',
  '/style.css',
  '/manifest.webmanifest',
  '/logo.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-dark.png',
  '/office-map.jpg',
  '/Office-Casual-Characters-V3/manifest.json',
  '/Office-Casual-Characters-V3/characters/runtime/agent-01-kai.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-02-maya.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-03-raka.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-04-mira.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-05-nina.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-06-arman.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-07-luna.png',
  '/Office-Casual-Characters-V3/characters/runtime/agent-08-sami.png',
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const old of ['mw-1', 'mw-2', 'mw-3', 'mw-4', 'mw-5']) {
    await caches.delete(old);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(e.request);
      // Saat laptop mati, Tailscale bisa menjawab dengan halaman galatnya sendiri.
      if (!fresh.ok) throw new Error(fresh.status);
      await cache.put(url.pathname, fresh.clone());
      return fresh;
    } catch (_) {
      return (await cache.match(url.pathname)) ?? Response.error();
    }
  })());
});
