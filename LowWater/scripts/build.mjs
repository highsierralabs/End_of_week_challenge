import { copyFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';

const source = new URL('../src/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
const assets = new Set(readdirSync(source).filter(name => /\.(html|css|js)$/.test(name)));
if (!assets.has('index.html')) throw new Error('Missing entry page');
mkdirSync(output, {recursive:true});
for (const entry of readdirSync(output, {withFileTypes:true})) {
  if (entry.isDirectory()) throw new Error('Unexpected directory in flat build output: ' + entry.name);
  if (!assets.has(entry.name)) unlinkSync(new URL(entry.name, output));
}
for (const asset of assets) copyFileSync(new URL(asset, source), new URL(asset, output));
