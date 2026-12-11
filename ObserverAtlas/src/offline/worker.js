/* Classic service worker. Its cache namespace includes this exact registration scope. */
const scope = self.registration.scope;
const prefix = 'observer-atlas.v1:' + encodeURIComponent(scope) + ':';
const control = prefix + 'control',
  editionPrefix = prefix + 'edition:';
const url = (path) => new URL(path, scope).href;
const key = (id) => url('__atlas_offline__/' + id);
const initial = key('current'),
  manifestKey = key('manifest');
const timeout = 30000;
let job = null,
  removing = false,
  maintenance = null;
const validName = (name) => typeof name === 'string' && name.startsWith(editionPrefix);
function safePath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    path
      .split('/')
      .every((s) => s !== '' && s !== '.' && s !== '..' && !/[\\%\x00-\x1f?#:]/.test(s)) &&
    !['offline-worker.js', 'offline-catalogue.json', 'offline-edition.zip'].includes(path) &&
    !path.startsWith('__atlas_offline__/')
  );
}
function validate(m) {
  if (
    !m ||
    m.schema !== 1 ||
    !/^[a-f0-9]{64}$/.test(m.version) ||
    !Array.isArray(m.files) ||
    !m.files.length ||
    m.files.length > 4096
  )
    throw Error('The edition catalogue is unreadable.');
  const seen = new Set();
  let total = 0;
  for (const f of m.files) {
    if (
      !safePath(f.path) ||
      seen.has(f.path) ||
      !Number.isSafeInteger(f.bytes) ||
      f.bytes < 0 ||
      !/^[a-f0-9]{64}$/.test(f.hash)
    )
      throw Error('The edition has an invalid file entry.');
    total += f.bytes;
    seen.add(f.path);
  }
  if (!seen.has('index.html') || total !== m.bytes || !Number.isSafeInteger(total))
    throw Error('The edition catalogue is incomplete.');
  return m;
}
const json = (value) =>
  new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
async function readJSON(cache, k) {
  const r = await cache.match(k);
  return r ? await r.json() : null;
}
async function manifest(cacheName) {
  if (!validName(cacheName) || !(await caches.has(cacheName))) return null;
  return readJSON(await caches.open(cacheName), manifestKey);
}
async function controlCache(create = false) {
  return create || (await caches.has(control)) ? caches.open(control) : null;
}
async function presence() {
  const meta = await controlCache();
  const current = meta && (await readJSON(meta, initial));
  if (!current) return { state: 'empty' };
  const m = await manifest(current.name);
  if (!m) return { state: 'missing' };
  const cache = await caches.open(current.name);
  const keys = new Set((await cache.keys()).map((r) => r.url));
  if (m.files.some((f) => !keys.has(url(f.path)))) return { state: 'missing' };
  return { state: 'saved', version: m.version, bytes: m.bytes, count: m.files.length };
}
async function sweep() {
  const meta = await controlCache();
  if (!meta) return;
  const active = await readJSON(meta, initial),
    keep = new Set([active?.name, active?.previous, job?.name]);
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'all' });
  const live = new Set(clients.map((c) => key('pin/' + encodeURIComponent(c.id))));
  for (const r of await meta.keys()) {
    if (!r.url.startsWith(key('pin/'))) continue;
    if (live.has(r.url)) keep.add((await readJSON(meta, r.url))?.name);
    else await meta.delete(r);
  }
  for (const n of await caches.keys()) if (validName(n) && !keep.has(n)) await caches.delete(n);
}
async function fetchClean(path, signal, retry = false) {
  const abort = new AbortController();
  const relay = () => abort.abort();
  if (signal?.aborted) relay();
  else signal?.addEventListener('abort', relay, { once: true });
  const timer = setTimeout(relay, timeout);
  try {
    const address = new URL(url(path));
    if (retry) address.searchParams.set('atlas-read', 'again');
    const r = await fetch(address.href, {
      cache: 'no-store',
      redirect: 'error',
      credentials: 'same-origin',
      signal: abort.signal,
    });
    if (
      !r.ok ||
      r.type === 'opaque' ||
      r.redirected ||
      new URL(r.url).origin !== new URL(scope).origin
    )
      throw Error('A file could not be retrieved.');
    // Read inside the deadline, including the response body.
    return { r, bytes: await r.arrayBuffer() };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}
async function verified(f, signal) {
  let { r, bytes } = await fetchClean(f.path, signal);
  // Retry one incomplete transfer before declining to replace a known-good edition.
  if (bytes.byteLength !== f.bytes && !signal?.aborted)
    ({ r, bytes } = await fetchClean(f.path, signal, true));
  if (bytes.byteLength !== f.bytes)
    throw Error(
      'A file changed during download (' +
        f.path +
        ', ' +
        bytes.byteLength +
        ' of ' +
        f.bytes +
        ' bytes). Try the complete edition again.',
    );
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  if (hash !== f.hash) throw Error('A file failed its edition check. Try again when connected.');
  const headers = new Headers(r.headers);
  headers.delete('content-encoding');
  headers.delete('transfer-encoding');
  headers.set('Content-Length', String(f.bytes));
  return new Response(bytes, { headers, status: 200 });
}
async function installEdition(op, notify) {
  if (maintenance) await maintenance;
  const meta = await controlCache(true);
  await sweep();
  const { bytes } = await fetchClean('offline-catalogue.json', op.abort.signal);
  const m = validate(JSON.parse(new TextDecoder().decode(bytes)));
  const current = await readJSON(meta, initial);
  const existing = await presence();
  if (current && existing.state === 'saved' && current.version === m.version)
    return { ...existing, unchanged: true };
  op.name = editionPrefix + m.version + ':' + crypto.randomUUID();
  const next = await caches.open(op.name);
  let done = 0,
    count = 0;
  try {
    notify({ state: 'progress', done, count, total: m.bytes, files: m.files.length });
    for (const f of m.files) {
      if (op.abort.signal.aborted) throw Error('Cancelled');
      await next.put(url(f.path), await verified(f, op.abort.signal));
      done += f.bytes;
      count++;
      notify({ state: 'progress', done, count, total: m.bytes, files: m.files.length });
    }
    await next.put(manifestKey, json(m));
    if (!(await caches.has(op.name)) || (await next.keys()).length !== m.files.length + 1)
      throw Error('The browser cleared storage during the download.');
    if (current) {
      for (const client of await self.clients.matchAll({ type: 'all' })) {
        if (!client.url.startsWith(scope)) continue;
        const pin = key('pin/' + encodeURIComponent(client.id));
        if (!(await meta.match(pin))) await meta.put(pin, json({ name: current.name }));
      }
    }
    if (op.abort.signal.aborted) throw Error('Cancelled');
    // One atomic pointer write publishes the completed set. Keep live older documents pinned.
    await meta.put(initial, json({ name: op.name, version: m.version, previous: current?.name }));
    op.published = true;
    await sweep().catch(() => {});
    return { state: 'saved', version: m.version, bytes: m.bytes, count };
  } finally {
    if (!op.published) await caches.delete(op.name).catch(() => {});
  }
}
async function message(e) {
  if (!e.source?.url?.startsWith(scope) || e.data?.protocol !== 1) return;
  const port = e.ports[0];
  if (!port) return;
  const send = (value) => {
    try {
      port.postMessage(value);
    } catch {}
  };
  try {
    const action = e.data.action;
    if (action === 'STATUS') {
      if (!job && !removing) {
        maintenance ??= sweep()
          .catch(() => {})
          .finally(() => {
            maintenance = null;
          });
        await maintenance;
      }
      send(await presence());
      return;
    }
    if (action === 'CANCEL') {
      job?.abort.abort();
      send({ state: 'ack' });
      return;
    }
    if (action === 'REMOVE') {
      if (removing) {
        send({ state: 'busy' });
        return;
      }
      removing = true;
      try {
        if (maintenance) await maintenance;
        if (job) {
          job.abort.abort();
          await job.promise.catch(() => {});
        }
        for (const name of await caches.keys())
          if (name === control || validName(name)) await caches.delete(name);
        // Registration removal belongs to the same operation as cache removal.
        await self.registration.unregister();
        send({ state: 'removed' });
      } finally {
        removing = false;
      }
      return;
    }
    if (action === 'PIN') {
      const meta = await controlCache();
      if (meta && /^[a-f0-9]{64}$/.test(e.data.version)) {
        const id = key('pin/' + encodeURIComponent(e.source.id));
        if (!(await meta.match(id))) {
          const current = await readJSON(meta, initial);
          if (current?.version === e.data.version) await meta.put(id, json({ name: current.name }));
        }
      }
      send({ state: 'ack' });
      return;
    }
    if (action !== 'SAVE') return;
    if (job || removing) {
      send({ state: 'busy' });
      return;
    }
    const op = { abort: new AbortController(), name: null, published: false, promise: null };
    job = op;
    op.promise = installEdition(op, send);
    try {
      send(await op.promise);
    } catch (error) {
      // A first attempt that never published anything should leave the visitor with a fresh choice.
      try {
        const meta = await controlCache();
        if (!meta || !(await meta.match(initial))) {
          if (meta) await caches.delete(control);
          await self.registration.unregister();
        }
      } catch {
        /* Preserve any older registration if the browser has denied a lookup. */
      }
      send({
        state: op.abort.signal.aborted ? 'cancelled' : 'error',
        message: error?.message || 'Storage or network access failed.',
      });
    } finally {
      job = null;
    }
  } catch (error) {
    send({
      state: 'error',
      message: error?.message || 'The browser could not open its local store.',
    });
  }
}
self.addEventListener('message', (e) => e.waitUntil(message(e)));
self.addEventListener('activate', (e) => e.waitUntil(sweep().catch(() => {})));
function recovery() {
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Atlas copy unavailable</title><main style="max-width:38rem;margin:10vh auto;padding:1rem;font:20px Georgia;color:#342d24;background:#eee3c6"><h1>The saved atlas is unavailable</h1><p>Reconnect and return to this address. Open the Printing Room to save a complete edition again. A previously downloaded ZIP opens with its included local launcher.</p></main>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}
async function serve(e, path, navigation) {
  const meta = await controlCache();
  if (!meta) return fetch(e.request);
  let pointer = null;
  if (!navigation && e.clientId)
    pointer = await readJSON(meta, key('pin/' + encodeURIComponent(e.clientId)));
  pointer ??= await readJSON(meta, initial);
  if (!pointer || pointer.network) return fetch(e.request);
  const m = await manifest(pointer.name);
  if (!m) return fetch(e.request);
  const f = m.files.find((f) => url(f.path) === path);
  if (!f) return fetch(e.request);
  const cache = await caches.open(pointer.name);
  let response = await cache.match(url(f.path));
  if (!response) {
    try {
      response = await verified(f);
    } catch {
      if (!navigation) return Response.error();
      try {
        const network = await fetch(e.request);
        if (e.resultingClientId)
          await meta.put(
            key('pin/' + encodeURIComponent(e.resultingClientId)),
            json({ network: true }),
          );
        return network;
      } catch {
        return recovery();
      }
    }
    await cache.put(url(f.path), response.clone()).catch(() => {});
  }
  if (navigation && e.resultingClientId)
    await meta.put(
      key('pin/' + encodeURIComponent(e.resultingClientId)),
      json({ name: pointer.name }),
    );
  return response;
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (!u.href.startsWith(scope) || u.origin !== self.location.origin) return;
  const directory = new URL(scope).pathname,
    entry = u.pathname === directory || u.pathname === directory + 'index.html';
  const navigation = e.request.mode === 'navigate' && entry;
  // Leave unrelated routes and every infrastructure request to the network.
  let path;
  try {
    path = decodeURIComponent(u.pathname.slice(directory.length));
  } catch {
    return;
  }
  if (!entry && !safePath(path)) return;
  if (e.request.mode === 'navigate' && !entry && path !== 'offline-help.html') return;
  const location = navigation ? url('index.html') : u.origin + u.pathname;
  e.respondWith(
    serve(e, location, navigation).catch(async () => {
      try {
        return await fetch(e.request);
      } catch {
        return navigation ? recovery() : Response.error();
      }
    }),
  );
});
