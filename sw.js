// Service worker for 巷口便利王 3D (offline PWA).
// Bump VERSION on every deploy that changes any app file, so clients fetch fresh assets.
const VERSION = 'v11-1';
const CACHE = 'xiangkou-' + VERSION;
const PREFIX = 'xiangkou-';

// App shell, relative to the SW scope (works under a GitHub Pages subpath).
// Missing files (404) are skipped individually and never fail the install.
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'src/style.css',
  'src/cities.js',
  'src/citymap3d.js',
  'src/geo.js',
  'src/tiles.js',
  'src/towns.js',
  'src/data.js',
  'src/festival.js',
  'src/grid.js',
  'src/levels.js',
  'src/main.js',
  'src/meta.js',
  'src/promo.js',
  'src/events.js',
  'src/review.js',
  'src/chart.js',
  'src/person.js',
  'src/kit3d.js',
  'src/people3d.js',
  'src/goods3d.js',
  'src/street3d.js',
  'src/sound.js',
  'src/progress.js',
  'src/render3d.js',
  'src/save.js',
  'src/shop.js',
  'src/sim.js',
  // 第 3 階段的模組
  'src/empire.js',
  'src/challenge.js',
  'src/slots.js',
  'src/tutorial.js',
  'src/staffx.js',
  'src/stamps.js',
  'vendor/three.module.min.js',
  'vendor/OrbitControls.js',
  'vendor/fonts/goround-500.woff2',
  'vendor/fonts/goround-800.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
];

const scoped = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map((p) => cache.add(new Request(scoped(p), { cache: 'reload' }))));
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(req);
      } catch (err) {
        const cache = await caches.open(CACHE);
        return (await cache.match(scoped('index.html'))) || (await cache.match(scoped('./'))) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  })());
});
