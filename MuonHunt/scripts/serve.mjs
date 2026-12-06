// PURPOSE: Serve a copy of the production build the way GitHub Pages would: under /muon-hunt/,
//          nothing outside it, file names matched exactly (Pages is case sensitive; Windows is
//          not), "/muon-hunt" redirected to "/muon-hunt/", a folder answering with its index.html.
//          The build is copied first, so a build running at the same time cannot change what a
//          test is looking at.
// USAGE:   node scripts/serve.mjs [--port 5272] [--dir dist]     (blocks; Ctrl-C stops it)
//          import { startServer } from './serve.mjs';  const s = await startServer(port, dir);  await s.close();
// OUTPUT:  startServer resolves to { url, port, outside, close }: `url` is the folder's address
//          (ends in /muon-hunt/), `outside` lists every request path that was not under it, and
//          close() stops the server and deletes the copy. As a command: one ASCII line, the URL.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = '/muon-hunt/';
const root = join(import.meta.dirname, '..');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** every file under `dir`, as forward-slash paths relative to it */
function listFiles(dir, base = '') {
  const out = [];
  for (const entry of readdirSync(join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(dir, rel));
    else out.push(rel);
  }
  return out;
}

/**
 * @param {number} port  0 picks a free one
 * @param {string} [dir] the built site; defaults to dist/ next to this folder's package.json
 */
export async function startServer(port, dir = join(root, 'dist')) {
  const source = resolve(dir);
  if (!existsSync(join(source, 'index.html'))) throw new Error(`no index.html in ${source}: run "npm run build" first`);
  const copy = join(root, 'shots', `.serve-${process.pid}-${Date.now()}`);
  mkdirSync(join(copy, 'muon-hunt'), { recursive: true });
  cpSync(source, join(copy, 'muon-hunt'), { recursive: true });
  const files = new Set(listFiles(join(copy, 'muon-hunt')));
  const outside = [];
  const log = [];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let path;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    log.push(path);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }
    if (path === PREFIX.slice(0, -1)) {
      res.writeHead(301, { location: PREFIX + url.search }).end();
      return;
    }
    if (!path.startsWith(PREFIX)) {
      outside.push(path);
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    let rel = path.slice(PREFIX.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    if (rel.split('/').includes('..') || !files.has(rel)) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    const file = join(copy, 'muon-hunt', ...rel.split('/'));
    if (!file.startsWith(join(copy, 'muon-hunt') + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': TYPES[extname(rel).toLowerCase()] ?? 'application/octet-stream',
        'content-length': body.length,
        'cache-control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500).end();
    }
  });

  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', done);
  });
  const actual = server.address().port;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    server.closeAllConnections?.();
    await new Promise((done) => server.close(() => done()));
    rmSync(copy, { recursive: true, force: true });
  };
  return { url: `http://127.0.0.1:${actual}${PREFIX}`, port: actual, outside, log, close };
}

// As a command.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const server = await startServer(Number(arg('port', 5272)), resolve(root, arg('dir', 'dist')));
  console.log(`serving ${server.url}`);
  const stop = async () => {
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
