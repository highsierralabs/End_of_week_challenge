import test from 'node:test';
import assert from 'node:assert/strict';
import {blankShift, readShift, validShift, writeShift, randomSource, nightCode} from '../src/core.js';
test('the seed identifies a repeatable random sequence',()=>{
  const a=randomSource(411), b=randomSource(411), c=randomSource(412);
  const draws=()=>Array.from({length:300},a);
  const first=draws();
  assert.deepEqual(first,Array.from({length:300},b));
  assert.notDeepEqual(first,Array.from({length:300},c));
  assert.ok(first.every(x=>x>=0 && x<1));
  assert.equal(nightCode(0),'0000000');
});
test('valid saves round trip, malformed and unavailable storage recover',()=>{
  const shift=blankShift(0xffffffff);
  shift.calls.push('wake'); shift.opened[0].push('clock');
  const map=new Map();
  const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  assert.ok(writeShift(store,shift)); assert.deepEqual(readShift(store),shift);
  for (const invalid of [null,{}, {...shift,seed:-1},{...shift,opened:[[]]}, {...shift,calls:['bogus']},{...shift,version:2}]) assert.ok(!validShift(invalid));
  assert.equal(readShift(null),null); assert.equal(writeShift(null,shift),false);
});
