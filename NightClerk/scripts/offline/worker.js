/* The builder supplies the revision and integrity of every local resource. */
const catalogue = __STATION_ASSETS__;
const scope = self.registration.scope;
const namespace = 'night-clerk:' + scope + ':';
const current = namespace + __STATION_REVISION__;
const assets = new Map(catalogue.map(([path, integrity]) => [new URL(path, scope).href, integrity]));
// Pages resolves each published directory to its index document. Navigation
// queries remain visible in the address bar while these cache keys stay stable.
const documents = new Map(['index.html','commission/index.html'].flatMap(path=>{
  const file=new URL(path,scope);
  return [[file.href,file.href],[new URL('./',file).href,file.href]];
}));
const reader=new URL('reader.html',scope).href;
documents.set(reader,reader);

function checkedRequest(url) {
  return new Request(url,{integrity:assets.get(url),cache:'reload'});
}
self.addEventListener('message', event=>{
  const action=event.data?.nightClerkOffline;
  const port=event.ports[0];
  if(!port || !['check','repair'].includes(action)) return;
  event.waitUntil((async()=>{
    try {
      const cache=await caches.open(current);
      const saved=new Set((await cache.keys()).map(request=>request.url));
      const missing=[...assets.keys()].filter(url=>!saved.has(url));
      if(action==='repair' && missing.length) {
        // Cache.addAll commits the requested set only after every integrity check succeeds.
        await cache.addAll(missing.map(checkedRequest));
      }
      port.postMessage({missing:action==='repair'?0:missing.length,total:assets.size});
    } catch {
      port.postMessage({failed:true});
    } finally {port.close();}
  })());
});

self.addEventListener('install', event => {
  const requests = [...assets.keys()].map(checkedRequest);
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
  // Retry fragments identify a fresh ES module load of the same verified file.
  url.hash='';
  if (event.request.mode==='navigate') {
    const document=documents.get(url.origin+url.pathname);
    if(document) url.href=document;
  }
  if (!assets.has(url.href)) return;
  event.respondWith(caches.open(current).then(async cache=>(await cache.match(url.href)) || fetch(event.request)));
});
