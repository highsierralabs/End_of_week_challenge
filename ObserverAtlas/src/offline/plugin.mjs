import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';

const support = new Set([
  'offline-worker.js',
  'offline-catalogue.json',
  'offline-edition.zip',
  'offline-help.html',
]);
const digest = (b) => createHash('sha256').update(b).digest('hex');
export function validPath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    path
      .split('/')
      .every((s) => s !== '' && s !== '.' && s !== '..' && !/[\\%\x00-\x1f?#:]/.test(s))
  );
}
async function inventory(base, folder = '') {
  const names = [];
  for (const entry of await readdir(join(base, folder), { withFileTypes: true })) {
    const name = folder ? folder + '/' + entry.name : entry.name;
    if (!validPath(name)) throw Error('Invalid portable path ' + name);
    if (entry.isDirectory()) names.push(...(await inventory(base, name)));
    else if (entry.isFile() && !support.has(name)) names.push(name);
    else if (entry.isSymbolicLink()) throw Error('Portable edition cannot include symbolic links');
  }
  return names.sort();
}
// PKZIP local and central records, UTF-8 names, raw DEFLATE, no filesystem timestamps or absolute paths.
export function zip(files) {
  const locals = [],
    centrals = [];
  let offset = 0;
  for (const [path, bytes] of files) {
    if (!validPath(path)) throw Error('Invalid archive path');
    const name = Buffer.from('observer-atlas/' + path),
      data = deflateRawSync(bytes, { level: 6 }),
      crc = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centre = Buffer.concat(centrals),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(centre.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centre, end]);
}
const help = Buffer.from(
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The travelling atlas</title><body style="max-width:42rem;margin:8vh auto;padding:1rem;background:#f1e6cb;color:#352f24;font:18px/1.5 Georgia,serif"><h1>The travelling atlas</h1><p>To read this atlas away from a connection, open the Printing Room and choose <b>Save complete atlas</b>. Wait for the saved edition number, then bookmark this address and return to it in the same browser profile.</p><h2>Carry a folder instead</h2><p><a href="./offline-edition.zip" download>Download the complete ZIP edition</a> while connected. Extract the entire folder. In its directory, run <code>python serve-atlas.py</code> with Python 3, then open the local address it prints. On Windows, <code>py -3 serve-atlas.py</code> also works. This serves the files on your own computer. Press Ctrl+C in the terminal to close the local server.</p><p>If the browser clears saved site data, reconnect and save again, or use your downloaded folder.</p><p><a href="./">Return to the atlas</a></p></body></html>',
);
export async function buildOffline(dir) {
  const assets = new Map();
  for (const path of await inventory(dir)) assets.set(path, await readFile(join(dir, path)));
  if (!assets.has('index.html')) throw Error('The offline catalogue needs an index.html');
  const plain = assets
    .get('index.html')
    .toString()
    .replace(/<meta name="atlas-offline" content="[^"]*">\n?/, '');
  const workerTemplate = await readFile(new URL('./worker.js', import.meta.url), 'utf8');
  assets.set('index.html', Buffer.from(plain));
  assets.set('offline-help.html', help);
  const version = digest(
    JSON.stringify([...assets].map(([path, b]) => [path, b.length, digest(b)])) + workerTemplate,
  );
  const digits = (n) => String(n).padStart(12, '0');
  function index(bytes) {
    return Buffer.from(
      plain.replace(
        /<\/head>/i,
        '<meta name="atlas-offline" content="1;' +
          version +
          ';' +
          digits(bytes) +
          ';' +
          assets.size +
          '">\n</head>',
      ),
    );
  }
  const originalSize = [...assets.values()].reduce((n, b) => n + b.length, 0);
  const total = originalSize - assets.get('index.html').length + index(0).length;
  assets.set('index.html', index(total));
  const catalogue = Buffer.from(
    JSON.stringify({
      schema: 1,
      version,
      bytes: total,
      files: [...assets].map(([path, b]) => ({ path, bytes: b.length, hash: digest(b) })),
    }),
  );
  const worker = Buffer.from(
    '// Observer Atlas offline protocol 1 · build ' + version + '\n' + workerTemplate,
  );
  await writeFile(join(dir, 'index.html'), assets.get('index.html'));
  await writeFile(join(dir, 'offline-help.html'), help);
  await writeFile(join(dir, 'offline-catalogue.json'), catalogue);
  await writeFile(join(dir, 'offline-worker.js'), worker);
  assets.set('offline-catalogue.json', catalogue);
  assets.set('offline-worker.js', worker);
  assets.set(
    'START-HERE.txt',
    Buffer.from(
      'THE OBSERVER’S ATLAS\r\n\r\nExtract this whole folder and open a terminal here.\r\nRun: python serve-atlas.py (Windows: py -3 serve-atlas.py)\r\nOpen the printed local address. Keep the terminal open while using the atlas.\r\nPress Ctrl+C to stop. Python 3 is required. No packages or internet are needed.\r\n',
    ),
  );
  assets.set('serve-atlas.py', await readFile(new URL('./serve-atlas.py', import.meta.url)));
  await writeFile(join(dir, 'offline-edition.zip'), zip(assets));
  return { version, bytes: total, count: assets.size - 4 };
}
export function offlineEdition() {
  let dir;
  return {
    name: 'observer-atlas-portable-edition',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      dir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      if (dir) await buildOffline(dir);
    },
  };
}
