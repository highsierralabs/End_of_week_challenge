import test from 'node:test';
import assert from 'node:assert/strict';
import {blankShift} from '../src/core.js';
import {drawSlips} from '../src/roster/dispatch.js';
import {findSigned,signedEntries} from '../src/filing/slips.js';

test('index only the signed projection, keeping same-number editions and original citations distinct',()=>{
  const a=blankShift(41207), b=blankShift(41207,'relief'), untouched=blankShift(0);
  a.calls.push('watch'); b.calls.push('wake');
  a.opened[0]=['clock','health'];
  a.margins=Array.from({length:5},()=>({note:'',cited:[]}));
  a.margins[0]={note:'Check café in Juniper <drawer>.',cited:['clock']};
  a.margins[1].note='Private unfinished line';
  const before=structuredClone(a);
  let draws=0;
  const entries=signedEntries([a,untouched,b].map(shift=>({shift})),shift=>{draws++;return drawSlips(shift);});
  assert.equal(draws,2);
  assert.equal(entries.length,2);
  assert.equal(new Set(entries.map(e=>e.code)).size,2);
  assert.equal(findSigned(entries,'juniper  CAFE')[0].note,a.margins[0].note);
  assert.deepEqual(findSigned(entries,' unfinished '),[]);
  assert.deepEqual(findSigned(entries,'<drawer>'),[entries[0]]);
  assert.equal(findSigned(entries,entries[1].code).length,1);
  assert.deepEqual(entries[0].opened.map(c=>c.cited).sort(),[false,true]);
  assert.deepEqual(a,before);
  for(const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(),['code','number','time','title','call','note','opened','searchText'].sort());
  }
});
