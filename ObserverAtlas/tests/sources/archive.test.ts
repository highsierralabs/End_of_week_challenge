import test from 'node:test';import assert from 'node:assert/strict';import {sources,tableArchive} from '../../src/sources/plugin.mjs';
test('reference archive lists only public inputs and uses a stable portable ZIP',async()=>{
 const names=Object.keys(sources);assert.equal(names.length,new Set(names).size);assert.ok(names.every(n=>!n.includes('..')&&!n.startsWith('/')));const [a,b]=await Promise.all([tableArchive(),tableArchive()]);assert.equal(a.readUInt32LE(0),0x04034b50);assert.ok(a.equals(b));assert.ok(a.length<600000);
});
