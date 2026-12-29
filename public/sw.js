// Lets the app open without a connection: fresh copy when online, saved copy when not.
const CACHE = 'app-v1';
// Scripts are requested with an Origin header but saved without one; still count that as a match.
const opts = { ignoreVary: true };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (e.data?.cache) e.waitUntil(caches.open(CACHE).then((c) => c.addAll(e.data.cache)));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Built files have a new name whenever they change, so a saved copy is never out of date.
    if (e.request.url.includes('/assets/')) {
      const saved = await cache.match(e.request, opts);
      if (saved) return saved;
    }
    try {
      // On a weak signal, give up quickly and open the saved copy.
      const res = await fetch(e.request, { signal: AbortSignal.timeout(4000) });
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = (await cache.match(e.request, opts)) ?? (e.request.mode === 'navigate' ? await cache.match('./', opts) : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
