import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

function inspectPanorama(phase) {
  const file = readFileSync(new URL('../src/art/station-' + phase + '.webp', import.meta.url));
  assert.equal(file.toString('ascii', 0, 4), 'RIFF');
  assert.equal(file.toString('ascii', 8, 16), 'WEBPVP8 ');
  assert.equal(file.readUInt16LE(26) & 0x3fff, 1536);
  assert.equal(file.readUInt16LE(28) & 0x3fff, 512);
  assert.ok(file.length < 125_000);
  return file;
}

test('night and dawn have the same panoramic frame and distinct exposures', () => {
  assert.ok(!inspectPanorama('night').equals(inspectPanorama('dawn')));
});
