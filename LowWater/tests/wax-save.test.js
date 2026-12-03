import test from 'node:test';
import assert from 'node:assert/strict';
import { createWaxSave, MASK_COLUMNS, MASK_ROWS, openWax, snapshotWax } from '../src/wax-save.js';

function storage() {
  const content = new Map();
  return { getItem: key => content.get(key), setItem: (key, value) => content.set(key, value), removeItem: key => content.delete(key) };
}
test('a normalized wax snapshot is bounded and preserves the exact relief cells', () => {
  const pigment = Uint8Array.from({length: MASK_COLUMNS * MASK_ROWS}, (_,i) => i % 256);
  const seen = Uint8Array.from({length: 64 * 44}, (_,i) => Number(i % 3 === 2));
  const data = snapshotWax(pigment, seen);
  assert.ok(JSON.stringify(data).length < 4800);
  const restored = openWax(data);
  assert.deepEqual(restored.seen, seen);
  assert.ok(restored.pigment.every((value,i) => Math.abs(value - pigment[i]) <= 8));
});
test('reload can lift a completed sheet while other stops stay clean', () => {
  const store = storage();
  createWaxSave(store).save('quay', {complete:true});
  const fresh = createWaxSave(store);
  assert.deepEqual(fresh.load('quay'), {complete:true});
  assert.equal(fresh.load('school'), null);
  fresh.clear();
  assert.equal(createWaxSave(store).load('quay'), null);
});
test('invalid grids or stored values cannot create an oversized drawing', () => {
  assert.throws(() => snapshotWax([],[]), RangeError);
  for (const value of [null, {}, {pigment: '0'.repeat(20000)}, {cells:'?',pigment:'?'}]) assert.equal(openWax(value),null);
  assert.equal(createWaxSave({getItem:()=>'{'}).load('quay'),null);
  assert.equal(createWaxSave({getItem:()=>'x'.repeat(10000)}).load('quay'),null);
});
test('storage-restricted browsers retain the sheet for the current walk', () => {
  const fail = () => { throw Error('Storage is disabled'); };
  const memo = createWaxSave({getItem:fail,setItem:fail,removeItem:fail});
  assert.equal(memo.load('quay'),null);
  memo.save('quay',{complete:true});
  assert.deepEqual(memo.load('quay'),{complete:true});
  memo.clear();
  assert.equal(memo.load('quay'),null);
});
