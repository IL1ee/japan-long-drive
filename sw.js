// Keeps the whole game on the phone, so it opens fast and works without internet.
// Change VERSION with every update: phones then fetch the new files together and use them at the next start.
const VERSION = 'v4';
const APP = 'long-drive-' + VERSION, LIBS = 'long-drive-libs';
const FILES = ['index.html', 'style.css', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...['data', 'pixel', 'road', 'build', 'world', 'cars3d', 'person', 'audio', 'cinematic', 'places', 'game', 'app'].map(n => `js/${n}.js`)];
const THREE_JS = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const LIB_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const isLib = url => LIB_HOSTS.includes(new URL(url).hostname);

self.addEventListener('install', e => e.waitUntil((async () => {
  const app = await caches.open(APP); await app.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  const libs = await caches.open(LIBS); if (!await libs.match(THREE_JS)) await libs.add(THREE_JS);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('long-drive-') && k !== APP && k !== LIBS) await caches.delete(k);
  await self.clients.claim();
})()));

async function lib(url) {
  const c = await caches.open(LIBS), hit = await c.match(url); if (hit) return hit;
  const r = await fetch(url); if (r.ok) await c.put(url, r.clone()); return r;
}

self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url); if (request.method !== 'GET') return;
  if (isLib(request.url)) return e.respondWith(lib(request.url));
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(APP), hit = await c.match(request.mode === 'navigate' ? 'index.html' : request, { ignoreSearch: true });
    return hit || fetch(request);
  })());
});

// The first visit loads fonts before this worker is in charge, so the page sends their addresses to keep.
self.addEventListener('message', e => { if (e.data && Array.isArray(e.data.keep)) e.waitUntil(Promise.all(e.data.keep.filter(isLib).map(u => lib(u).catch(() => {})))); });
