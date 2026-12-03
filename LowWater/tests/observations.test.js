import test from 'node:test';
import assert from 'node:assert/strict';
import { createObservations } from '../src/observations.js';

test('the notebook stores only opened observations, in reading order',()=>{
  const data=new Map(); const disk={getItem:key=>data.get(key),setItem:(key,val)=>data.set(key,val)};
  let tick=100;const first=createObservations(disk,()=>++tick);
  assert.deepEqual(first.list(),[]);
  first.record('school',1);first.record('quay',0);first.record('school',1);
  first.record('unknown',0);first.record('quay',99);
  assert.deepEqual(createObservations(disk).list().map(x=>x.id),['school-1','quay-0']);
  assert.equal(data.size,2);
});
test('denied storage retains observations during this visit',()=>{
  const blocked={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};
  const book=createObservations(blocked);
  book.record('orchard',0);assert.equal(book.has('orchard',0),true);
  assert.equal(book.has('slipway',0),false);
});
