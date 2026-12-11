import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {buildOffline,validPath} from '../../src/offline/plugin.mjs';

test('The catalogue covers every app byte, excludes its own infrastructure, and changes identity with contents',async()=>{
  const base=resolve('.cache');await mkdir(base,{recursive:true});const scratch=await mkdtemp(join(base,'offline-unit-'));
  try{
    await mkdir(join(scratch,'art'));await writeFile(join(scratch,'index.html'),'<!doctype html><html><head></head><body>Atlas</body></html>');
    await writeFile(join(scratch,'art/moon.webp'),Buffer.from([0,2,13,255]));
    const first=await buildOffline(scratch),cat=JSON.parse(await readFile(join(scratch,'offline-catalogue.json'),'utf8'));
    assert.equal(cat.version,first.version);assert.equal(cat.bytes,first.bytes);
    assert.deepEqual(cat.files.map(f=>f.path).sort(),['art/moon.webp','index.html','offline-help.html']);
    assert.equal(cat.files.reduce((n,f)=>n+f.bytes,0),cat.bytes);
    for(const f of cat.files){const bytes=await readFile(join(scratch,f.path));assert.equal(f.bytes,bytes.length);assert.equal(f.hash,createHash('sha256').update(bytes).digest('hex'))}
    const mark=(await readFile(join(scratch,'index.html'),'utf8')).match(/content="1;(\w+);(\d+);(\d+)"/);
    assert.equal(mark?.[1],cat.version);assert.equal(+mark![2],cat.bytes);assert.equal(+mark![3],cat.files.length);
    const archive=await readFile(join(scratch,'offline-edition.zip'));
    assert.equal((await buildOffline(scratch)).version,first.version);
    assert.ok(archive.equals(await readFile(join(scratch,'offline-edition.zip'))));
    // Read every local ZIP entry directly, including the unrounded binary payload.
    const files=new Map<string,Buffer>();let i=0;
    while(archive.readUInt32LE(i)===0x04034b50){
      const compressed=archive.readUInt32LE(i+18),nameSize=archive.readUInt16LE(i+26),extra=archive.readUInt16LE(i+28);
      const file=archive.subarray(i+30,i+30+nameSize).toString();assert.ok(file.startsWith('observer-atlas/'));assert.ok(validPath(file));
      const data=i+30+nameSize+extra;files.set(file.slice(15),inflateRawSync(archive.subarray(data,data+compressed)));i=data+compressed;
    }
    assert.equal(files.size,cat.files.length+4);assert.deepEqual(files.get('art/moon.webp'),Buffer.from([0,2,13,255]));
    for(const name of ['serve-atlas.py','START-HERE.txt','offline-worker.js','offline-catalogue.json'])assert.ok(files.has(name),name);
    await writeFile(join(scratch,'art/moon.webp'),'changed');assert.notEqual((await buildOffline(scratch)).version,first.version);
  }finally{if(resolve(scratch).startsWith(base+sep))await rm(scratch,{recursive:true,force:true})}
});
test('Portable catalogue names stay below their own scope',()=>{
  for(const name of ['/other','../other','a/../other','https://elsewhere.invalid/x','a%2fb','a\\b','a?q=1','a#b','.','x//b'])assert.equal(validPath(name),false,name);
  for(const name of ['index.html','art/engraved plate.webp','assets/part-789.js'])assert.equal(validPath(name),true,name);
});
