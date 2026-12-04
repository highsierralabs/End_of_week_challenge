import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

function inspectPanorama(phase,small=false) {
  const file = readFileSync(new URL('../src/art/station-' + phase + (small?'-small':'') + '.webp', import.meta.url));
  assert.equal(file.toString('ascii', 0, 4), 'RIFF');
  assert.equal(file.toString('ascii', 8, 16), 'WEBPVP8 ');
  assert.equal(file.readUInt16LE(26) & 0x3fff, small?1080:1536);
  assert.equal(file.readUInt16LE(28) & 0x3fff, small?360:512);
  assert.ok(file.length < 125_000);
  return file;
}

test('night and dawn have the same panoramic frame and distinct exposures', () => {
  assert.ok(!inspectPanorama('night').equals(inspectPanorama('dawn')));
});

test('both phone variants retain the full 3:1 frame with a smaller transfer',()=>{
  const night=inspectPanorama('night',true), dawn=inspectPanorama('dawn',true);
  assert.ok(!night.equals(dawn));
  assert.ok(night.length<inspectPanorama('night').length*.6);
  assert.ok(dawn.length<inspectPanorama('dawn').length*.6);
});
