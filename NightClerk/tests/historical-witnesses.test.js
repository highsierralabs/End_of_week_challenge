import test from 'node:test';
import assert from 'node:assert/strict';
import {opticalWitnesses} from '../src/history/witnesses.js';

test('every subset counts each optical observer of the flash once',()=>{
  const ids=['observation','engraving','sketch','photograph','magnet'];
  for(let mask=0;mask<32;mask++) {
    const selected=ids.filter((_,i)=>mask&(1<<i));
    const expected=[];
    if(mask&3) expected.push('Carrington');
    if(mask&4) expected.push('Hodgson');
    assert.deepEqual(opticalWitnesses(selected),expected);
  }
});
