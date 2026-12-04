import test from 'node:test';
import assert from 'node:assert/strict';
import { blankShift } from '../src/core.js';
import { makeNight } from '../src/cases.js';
import { openShelf, readCode, linkForNight } from '../src/logbook/shelf.js';
import { handoverDocument } from '../src/logbook/report.js';
function fakeStorage() {
  const entries = new Map();
  return {
    get length() {
      return entries.size;
    },
    key: (i) => [...entries.keys()][i],
    getItem: (k) => entries.get(k),
    setItem: (k, v) => entries.set(k, v),
    removeItem: (k) => entries.delete(k),
  };
}
test('night links share only a canonical unsigned seed', () => {
  const url = new URL(linkForNight('https://example.org/desk/?answer=wake#clock', 0xffffffff));
  assert.equal(readCode(url.searchParams.get('night')), 0xffffffff);
  assert.deepEqual([...url.searchParams.keys()], ['night']);
  assert.equal(url.hash, '');
  for (const invalid of [null, '1', 'ZZZZZZZ', 'foo bar', '-000001', '0x00000?'])
    assert.equal(readCode(invalid), null);
});
test('the shelf holds at most twelve independent shift copies', () => {
  const storage = fakeStorage(),
    shelf = openShelf(storage);
  for (let i = 0; i < 14; i++) {
    const shift = blankShift(i);
    shift.calls.push('file');
    shelf.keep(shift);
  }
  assert.equal(shelf.list().length, 12);
  const shift = blankShift(4332);
  shift.opened[0].push('clock');
  shelf.keep(shift);
  shift.opened[0].push('service');
  assert.deepEqual(openShelf(storage).find(4332).opened[0], ['clock']);
  const memory = openShelf(null);
  memory.keep(shift);
  assert.deepEqual(memory.find(4332), shift);
});
test('a standalone handover contains five signed slips, traces and reading history', () => {
  const state = blankShift(41207),
    slips = makeNight(state.seed);
  assert.throws(() => handoverDocument(state, slips));
  state.calls = ['wake', 'watch', 'file', 'watch', 'file'];
  state.opened[0] = ['clock'];
  const report = handoverDocument(state, slips);
  assert.equal(report.match(/<article>/g).length, 5);
  assert.equal(report.match(/<polyline /g).length, 10);
  assert.ok(report.includes(slips[0].decisive));
  assert.ok(!/<script|<iframe|src="http/i.test(report));
});
