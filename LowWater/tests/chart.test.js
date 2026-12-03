import test from 'node:test';
import assert from 'node:assert/strict';
import { chartState } from '../src/chart.js';
import { advance, initial } from '../src/model.js';

test('a fresh chart and the uncommitted fork keep later discoveries private', () => {
  const cover = chartState(initial());
  assert.deepEqual(cover, {current:'bank', visited:['bank'], traced:[], offered:[]});
  let state = initial();
  for (const action of ['begin','inspect','impression','continue']) state = advance(state, action);
  assert.deepEqual(chartState(state), {
    current:'fork', visited:['bank','quay'], traced:['shore','fork'], offered:['orchard','slipway']
  });
});

for (const route of ['orchard','slipway']) {
  test(route + ' chart traces only the chosen inland road, through both shore phases', () => {
    for (const phase of ['arrival','rubbing','found']) {
      const first = chartState({phase, index:0, route:null});
      assert.deepEqual(first.visited, ['bank','quay']);
      assert.equal(first.current, 'quay');
      const branch = chartState({phase, index:1, route});
      assert.deepEqual(branch.visited, ['bank','quay',route]);
      assert.deepEqual(branch.traced, ['shore','fork',route]);
      assert.equal(branch.current, route);
      const school = chartState({phase, index:2, route});
      assert.deepEqual(school.visited, ['bank','quay',route,'school']);
      assert.equal(school.current, 'school');
      assert.equal(school.traced.at(-1), route + 'School');
    }
    for (const phase of ['shore','ending']) {
      const final = chartState({phase, index:2, route});
      assert.deepEqual(final.visited, ['bank','quay',route,'school','upper']);
      assert.equal(final.current, 'upper');
      assert.equal(final.traced.at(-1), 'upper');
      assert.deepEqual(final.offered, []);
    }
  });
}
