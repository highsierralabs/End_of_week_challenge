import {cp, mkdir, readdir, rm} from 'node:fs/promises';
const source = new URL('../src/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
await mkdir(dist, {recursive:true});
for (const entry of await readdir(dist)) await rm(new URL(entry,dist), {recursive:true,force:true});
await cp(source, dist, {recursive:true, filter:path=>!path.endsWith('.d.ts')});
console.log('Built Night Clerk from local sources.');
