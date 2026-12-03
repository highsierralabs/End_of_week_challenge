import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, initial, restore, impressions } from '../src/model.js';
for (const route of ['orchard', 'slipway']) {
  test('a complete walk through ' + route, () => {
    let state = initial();
    for (const step of ['begin','inspect','impression','continue',route,'inspect','impression','continue','inspect','impression','continue','recognize']) {
      const next = advance(state, step);
      assert.notDeepEqual(next, state);
      assert.deepEqual(next, restore(next));
      state = next;
    }
    assert.equal(state.phase, 'ending');
    assert.deepEqual(impressions(state), ['quay', route, 'school']);
    const fork = advance(state, 'retrace');
    assert.deepEqual(impressions(fork), ['quay']);
    assert.equal(advance(fork, route === 'orchard' ? 'slipway' : 'orchard').index, 1);
    assert.deepEqual(advance(state,'restart'), initial());
  });
}
test('bad saves and premature actions cannot skip the walk', () => {
  for (const patch of [{index:1},{phase:'ending'},{version:2},{route:'x'},{phase:'other'}]) {
    assert.deepEqual(restore({...initial(),...patch}),initial());
  }
  assert.deepEqual(advance(initial(), 'impression'), initial());
});
