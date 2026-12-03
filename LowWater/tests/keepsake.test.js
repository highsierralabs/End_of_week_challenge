import test from 'node:test';
import assert from 'node:assert/strict';
import { keepsakeRecord } from '../src/keepsake.js';
import { plates, routeNames } from '../src/story.js';

for (const route of Object.keys(routeNames)) {
  test('fieldbook print follows the ' + route + ' walk', () => {
    const print = keepsakeRecord(route);
    assert.deepEqual(print.sheets, ['quay',route,'school']);
    assert.ok(plates[print.scene].time);
    assert.equal(print.path, routeNames[route]);
    assert.match(print.filename, /^low-water-[a-z]+-fieldbook\.png$/);
    assert.ok(print.sheets.every(id => plates[id].object));
  });
}
test('prints have distinct routes and require a completed path name', () => {
  assert.notEqual(keepsakeRecord('orchard').closing,keepsakeRecord('slipway').closing);
  for (const bad of [null,'school','__proto__','']) assert.throws(()=>keepsakeRecord(bad),RangeError);
});
