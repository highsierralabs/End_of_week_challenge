/* The builder supplies the revision and integrity of every local resource. */
const catalogue = __STATION_ASSETS__;
const scope = self.registration.scope;
const namespace = 'night-clerk:' + scope + ':';
const current = namespace + __STATION_REVISION__;
const assets = new Map(catalogue.map(([path, integrity]) => [new URL(path, scope).href, integrity]));

self.addEventListener('install', event => {
  const requests = [...assets].map(([url, integrity]) => new Request(url, {integrity, cache:'reload'}));
  event.waitUntil(caches.open(current).then(cache=>cache.addAll(requests)).catch(async error=>{
    await caches.delete(current);
    throw error;
  }));
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for (const name of await caches.keys()) {
      if (name.startsWith(namespace) && name!==current) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method!=='GET') return;
  const url=new URL(event.request.url);
  if (event.request.mode==='navigate' && (url.origin+url.pathname===scope || url.origin+url.pathname===scope+'index.html')) {
    url.href=scope+'index.html';
  }
  if (!assets.has(url.href)) return;
  event.respondWith(caches.open(current).then(async cache=>(await cache.match(url.href)) || fetch(event.request)));
});
