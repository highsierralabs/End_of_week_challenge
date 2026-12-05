// PURPOSE: Serve the production build the way GitHub Pages does: from a subfolder
//          (/ergosphere/), with nothing at the root. The smoke test and the capture scripts
//          import startServer; run directly it serves until stopped.
// USAGE:   npm run build && node scripts/serve.mjs [port] [folder]   (default port 5261, folder dist/)
//          node scripts/serve.mjs 5264 shots/polish/dist            another build; the two may come in either order
//          ERGOSPHERE_DIST=shots/polish/dist node scripts/serve.mjs 5264   the same through the environment
//          (a folder argument wins over ERGOSPHERE_DIST; a relative folder is taken from Ergosphere/)
//          import { startServer } from './serve.mjs'; const { base, close } = await startServer(5262);
// OUTPUT:  the address it serves on, one ASCII line.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-04  close() also drops idle keep-alive connections; the folder may be absolute (plan T17).
//   1.2  2026-12-05  The web manifest's media type (plan T17 Rev 2, asked by T31).
//   1.3  2026-12-05  An optional folder argument beside the port (plan T17 Rev 3); a folder that does not exist is an error.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const PREFIX = '/ergosphere/';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

/** Start serving `dir` (default dist/) under /ergosphere/ on 127.0.0.1. */
export async function startServer(port = 5261, dir = process.env.ERGOSPHERE_DIST ?? 'dist') {
  const dist = isAbsolute(dir) ? dir : join(root, dir);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (!path.startsWith(PREFIX)) { res.writeHead(404); res.end('not found'); return; }
    let rel = normalize(path.slice(PREFIX.length));
    if (rel === '.' || rel === '' || rel.endsWith(sep)) rel = join(rel, 'index.html');
    if (rel.startsWith('..')) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(join(dist, rel));
      res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return {
    base: `http://127.0.0.1:${port}${PREFIX}`,
    // A browser keeps idle connections open; without closing them `close` would wait for them to time out.
    close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }),
  };
}

/** The port and folder of a command line: a whole number is the port, anything else the folder; either may be left out. */
export function serveArgs(args, env = process.env) {
  let port = 5261;
  let dir = env.ERGOSPHERE_DIST ?? 'dist';
  for (const arg of args) {
    if (/^\d+$/.test(arg)) port = Number(arg);
    else if (arg) dir = arg;
  }
  return { port, dir };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { port, dir } = serveArgs(process.argv.slice(2));
  const shown = dir.replaceAll('\\', '/').replace(/\/?$/, '/');
  if (!existsSync(isAbsolute(dir) ? dir : join(root, dir))) {
    console.log(`serve: no folder ${shown} (build first, or name another: node scripts/serve.mjs [port] [folder])`);
    process.exit(1);
  }
  const { base } = await startServer(port, dir);
  console.log(`serving ${isAbsolute(dir) ? 'the given folder' : shown} at ${base}`);
}
