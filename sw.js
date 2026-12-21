// Service worker: lets the app open with weak or no signal, and shows phone alerts.
const VERSION = 'v15';
// Weak signal on the water: if the network takes longer than this and a saved copy exists, use the saved copy
// (the download keeps going in the background and is saved for next time).
const SLOW_MS = 6000;
async function networkFirst(e, cacheName, fallback) {
  const net = fetch(e.request).then(async r => { if (r.ok) await (await caches.open(cacheName)).put(e.request, r.clone()); return r; });
  e.waitUntil(net.catch(() => {})); // let the download finish and be saved even if we answered from the saved copy
  const saved = await caches.match(e.request, { ignoreSearch: true });
  if (!saved) { try { return await net; } catch { return (await fallback()) || Response.error(); } }
  // there is a saved copy: wait up to SLOW_MS for the network, otherwise answer with the saved copy
  const slow = new Promise(res => setTimeout(() => res(null), SLOW_MS));
  try { return (await Promise.race([net, slow])) || saved; } catch { return saved; }
}
const SHELL = `shell-${VERSION}`, DATA = 'data', LIB = 'lib', TILES = 'tiles';
// Keep at most this many map pictures (about 60 MB); the oldest saved go first.
const MAX_TILES = 4000;
let putsSinceTrim = 0;
async function trimTiles(cache) {
  if (++putsSinceTrim < 100) return;
  putsSinceTrim = 0;
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k);
}
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/app.js', 'js/views.js', 'js/map.js', 'js/log.js', 'js/settingsview.js', 'js/ui.js', 'js/store.js',
  'js/data.js', 'js/score.js', 'js/astro.js', 'js/util.js', 'js/settings.js', 'js/spots.js', 'js/features.js', 'js/migration.js',
  'js/i18n.js', 'js/es.js', 'js/onboard.js', 'js/marinas.js', 'data/marinas.json', 'js/checklist.js', 'js/checklist-data.js', 'js/more.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
const LIBS = ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(FILES);
    try { await (await caches.open(LIB)).addAll(LIBS); } catch { /* offline at install */ }
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Our data files: network first, saved copy when offline
  if (url.origin === location.origin && url.pathname.includes('/data/')) {
    e.respondWith(networkFirst(e, DATA, async () => null));
    return;
  }
  // App files: network first (so updates show up), cached copy when offline or very slow
  if (url.origin === location.origin) {
    e.respondWith(networkFirst(e, SHELL, () => caches.match('index.html')));
    return;
  }
  // Map library: cache first
  if (url.hostname === 'unpkg.com') {
    e.respondWith((async () => {
      const hit = await caches.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) (await caches.open(LIB)).put(e.request, r.clone());
      return r;
    })());
    return;
  }
  // Street map and NOAA chart pictures you have looked at are kept, so those areas still show with
  // no signal. (Only what you have viewed: the map's rules don't allow downloading areas in bulk.)
  // A saved picture less than 7 days old is used right away; older ones are fetched again when there is signal.
  if (url.hostname.endsWith('tile.openstreetmap.org') || url.hostname === 'gis.charttools.noaa.gov') {
    e.respondWith((async () => {
      const cache = await caches.open(TILES);
      const hit = await cache.match(e.request);
      if (hit && Date.now() - Date.parse(hit.headers.get('date') || 0) < 7 * 864e5) return hit;
      try {
        const r = await fetch(e.request);
        if (r.ok) { await cache.put(e.request, r.clone()); trimTiles(cache); }
        return r.ok || !hit ? r : hit;
      } catch {
        return hit || Response.error();
      }
    })());
  }
  // Everything else (forecast APIs) goes to the network; the app keeps its own saved copy.
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Find My Tide', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Find My Tide', { body: d.body || '', tag: d.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await c.focus(); if ('navigate' in c) c.navigate(url); return; } }
    await self.clients.openWindow(url);
  })());
});
