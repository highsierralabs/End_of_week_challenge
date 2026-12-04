import test from 'node:test';
import assert from 'node:assert/strict';
import {blankShift,readShift,writeShift} from '../src/core.js';
import {selectArchived,selectedShift} from '../src/logbook/selection.js';

test('the active key can retain a compatible identity when the complete archive cannot fit twice',()=>{
  let active=null,limit=10000;
  const storage={setItem:(_k,v)=>{if(v.length>limit) throw Error('quota');active=v;},getItem:()=>active};
  const old=blankShift(72,'extended');
  const next=blankShift(72,'changeover');
  next.calls.push('file','watch');
  next.margins=Array.from({length:5},()=>({note:'',cited:[]}));
  next.margins[0].note='Keep the signed record.';
  assert.ok(writeShift(storage,old));
  limit=JSON.stringify(blankShift(72,'changeover')).length;
  assert.ok(selectArchived(storage,next,old));
  const compact=readShift(storage);
  assert.equal(compact.edition,'changeover');
  assert.equal(compact.calls.length,0);
  assert.deepEqual(selectedShift(storage,{stored:(seed,edition)=>seed===72 && edition==='changeover'?next:null}),next);
  limit=0;
  assert.ok(selectArchived(storage,next,compact));
  assert.equal(selectArchived(storage,old,compact),false);
  assert.deepEqual(selectedShift(storage,{stored:()=>null}),compact);
});
