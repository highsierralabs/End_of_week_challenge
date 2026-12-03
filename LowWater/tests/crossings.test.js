import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrossings } from '../src/crossings.js';

const ending = route => ({ version:1,phase:'ending',index:2,route });
function store() {
  const data = new Map();
  return { getItem:key => data.get(key), setItem:(key,value) => data.set(key,value), data };
}

test('old completed walk migrates to its sheet; repeated visits stay deduplicated', () => {
  const data = store();
  const book = createCrossings(ending('orchard'), data);
  book.remember(ending('orchard'));
  assert.deepEqual(book.list(),['orchard']);
  assert.deepEqual([...data.data.values()], ['orchard']);
  assert.deepEqual(createCrossings(null,data).list(),['orchard']);
});
test('invalid endings, unread branches and corrupt records create no sheets', () => {
  const data = store();
  data.setItem('low-water.crossings.v1.orchard','slipway');
  data.setItem('low-water.crossings.v1.slipway','{"version":12}');
  for (const value of [null, { ...ending('orchard'),index:1 }, { ...ending('orchard'),phase:'arrival' }, ending('elsewhere')]) {
    assert.deepEqual(createCrossings(value,data).list(),[]);
  }
});
test('independent tab completions are merged with two bounded identifiers', () => {
  const data = store();
  const a = createCrossings(null,data), b = createCrossings(null,data);
  a.remember(ending('orchard'));
  b.remember(ending('slipway'));
  assert.deepEqual(a.list(),['orchard','slipway']);
  assert.deepEqual(b.list(),a.list());
  assert.deepEqual([...data.data.values()].sort(), ['orchard','slipway']);
});
test('unavailable storage keeps earlier sheets for this visit', () => {
  const denied = () => { throw Error('Storage is unavailable'); };
  const book = createCrossings(ending('slipway'),{getItem:denied,setItem:denied});
  book.remember(null);
  assert.deepEqual(book.list(),['slipway']);
});
