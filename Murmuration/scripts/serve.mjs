// PURPOSE: Serve the production build the way the published site does: under /murmuration/,
//          nothing outside it, file names matched exactly (the host is case sensitive; Windows is
//          not), "/murmuration" redirected to "/murmuration/", a folder answering with its
//          index.html. Anything else is a 404 and is remembered in `outside`. The build is copied
//          to a temporary folder first, so a build running at the same time cannot change what a
//          test is looking at.
// USAGE:   node scripts/serve.mjs [--port 5331] [--dir dist]     (blocks; Ctrl-C stops it)
//          import { startServer } from './serve.mjs';  const s = await startServer();  await s.close();
// OUTPUT:  startServer resolves to { url, port, outside, close }: `url` is the folder's address
//          (ends in /murmuration/), `outside` lists every request path that was not under it, and
//          close() stops the server and deletes the copy. As a command: one ASCII line, the URL.
// VERSION HISTORY:
//   1.0  2026-12-11  Initial release.
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PREFIX = '/murmuration/';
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
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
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
 * @param {{ dir?: string, port?: number }} [options] dir: the built site (default dist/ next to
 *        package.json); port: 0 (the default) picks a free one
 */
export async function startServer({ dir = join(root, 'dist'), port = 0 } = {}) {
  const built = resolve(dir);
  if (!existsSync(join(built, 'index.html'))) throw new Error('no index.html in the build folder: run "npm run build" first');
  // a copy, so the page and its files stay one build even if dist/ is rebuilt during the run
  const source = mkdtempSync(join(tmpdir(), 'murmuration-serve-'));
  cpSync(built, source, { recursive: true });
  // the list is read once, so a name is matched by its exact case
  const files = new Set(listFiles(source));
  const outside = [];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let path;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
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
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    let rel = path.slice(PREFIX.length);
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    if (rel.split('/').includes('..') || !files.has(rel)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    try {
      const body = await readFile(join(source, ...rel.split('/')));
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
    rmSync(source, { recursive: true, force: true });
  };
  return { url: `http://127.0.0.1:${actual}${PREFIX}`, port: actual, outside, close };
}

// As a command.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const server = await startServer({ dir: resolve(root, arg('dir', 'dist')), port: Number(arg('port', 5331)) });
  console.log(`serving ${server.url}`);
  const stop = async () => {
    await server.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
