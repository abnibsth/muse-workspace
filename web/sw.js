// Menyimpan tampilan saja agar aplikasi tetap terbuka saat laptop mati. /api/ tidak pernah disimpan.
const CACHE = 'mw-30';
const FILES = [
  '/',
  '/app.js',
  '/style.css',
  '/manifest.webmanifest',
  '/logo.svg',
  '/crystal.svg',
  '/fonts/jakarta.woff2',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-dark.png',
  '/Virtual-AI-Office-Landscape/office-landscape.png',
  '/Virtual-AI-Office-Landscape/map-guide.json',
  '/Virtual-AI-Office-Duplex/office-duplex.png',
  '/Virtual-AI-Office-Duplex/map-guide.json',
  '/office-map.jpg',
  '/Office-Activity-V6/manifest.json',
  '/Office-Activity-V6/clock.js',
  '/Office-Activity-V6/assets/cat.png',
  '/Office-V7/manifest.json',
  '/Office-V7/player.js',
  '/Office-V8.1/layers/leaf-1.png',
  '/Office-V8.1/layers/leaf1.png',
  '/Office-V8.1/layers/meeting-foot.png',
  '/Office-V8.1/layers/meeting-north.png',
  '/Office-V8.1/layers/meeting-south.png',
  '/Office-V8.1/layers/studio-foot.png',
  '/Office-V8.1/layers/studio-north.png',
  '/Office-V8.1/layers/studio-south.png',
  '/Office-V8.1/layers/focus-foot.png',
  '/Office-V8.1/layers/focus-north.png',
  '/Office-V8.1/layers/focus-south.png',
  '/Office-Casual-Animation-V4/manifest.json',
  '/Office-Casual-Animation-V4/assets/characters/agent-01-kai/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-01-kai/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-02-maya/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-02-maya/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-03-raka/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-03-raka/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-04-mira/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-04-mira/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-05-nina/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-05-nina/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-06-arman/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-06-arman/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-07-luna/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-07-luna/portrait.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-08-sami/spritesheet.png',
  '/Office-Casual-Animation-V4/assets/characters/agent-08-sami/portrait.png',
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const old of ['mw-1', 'mw-2', 'mw-3', 'mw-4', 'mw-5', 'mw-6', 'mw-7', 'mw-8', 'mw-9', 'mw-10', 'mw-11', 'mw-12', 'mw-13', 'mw-14', 'mw-15', 'mw-16', 'mw-17', 'mw-18', 'mw-19', 'mw-20', 'mw-21', 'mw-22', 'mw-23', 'mw-24', 'mw-25', 'mw-26', 'mw-27', 'mw-28', 'mw-29']) {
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
