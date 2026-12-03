import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, STOPS } from '../src/contracts.js';
import { plates } from '../src/story.js';
test('each plate carries its own time, tide, description and narrative', () => {
  assert.deepEqual(Object.keys(plates).sort(), [...SCENES].sort());
  for (const p of Object.values(plates)) {
    for (const key of ['title','caption','time','description','text']) assert.ok(p[key].length > 0);
    assert.ok(p.tide >= 0 && p.tide <= 1);
  }
});
test('each impression has two places to inspect and text to read when lifted', () => {
  for (const stop of STOPS) {
    const p = plates[stop];
    assert.equal(p.details.length,2); assert.ok(p.object && p.found && p.instruction);
    for (const [,note,x,y] of p.details) assert.ok(note && x>0 && x<1 && y>0 && y<1);
  }
});
