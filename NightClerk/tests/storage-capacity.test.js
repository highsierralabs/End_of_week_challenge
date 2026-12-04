import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift} from '../src/core.js';
import {openShelf} from '../src/logbook/shelf.js';
import {createCoordinator} from '../src/coordination/coordinator.js';

test('an older persisted shelf entry never counts as a successful retry of a newer private copy',()=>{
  const rows=new Map();
  let full=false;
  const storage={
    get length(){return rows.size;},key:i=>[...rows.keys()][i],getItem:key=>rows.get(key)??null,
    setItem(key,value){if(full)throw Error('Full');rows.set(key,value);}
  };
  const shelf=openShelf(storage);
  const before=blankShift(13);
  assert.equal(shelf.keep(before),true);
  const after=structuredClone(before);
  after.calls.push('wake');
  full=true;
  assert.equal(shelf.keep(after),false);
  assert.equal(shelf.keep(after),false);
  assert.deepEqual(shelf.find(13).calls,['wake']);
  assert.deepEqual(shelf.stored(13).calls,[]);
  full=false;
  assert.equal(shelf.keep(after),true);
  assert.deepEqual(shelf.stored(13).calls,['wake']);
});

test('journal catch-up preserves sealed facts and refuses a competing unsigned margin, including an intentional clearing',async()=>{
  const source=blankShift(72);
  source.calls=['watch'];
  source.opened[0]=['clock'];
  source.margins=Array.from({length:5},()=>({note:'',cited:[]}));
  source.margins[0]={note:'Read on duty',cited:['clock']};
  source.margins[1].note='Draft before quota';
  const branch=structuredClone(source);
  branch.margins[1].note='Private revision';
  branch.calls.push('file');
  let shared=structuredClone(source);
  const tab=createCoordinator({
    readLatest:()=>structuredClone(shared),write:value=>{shared=structuredClone(value);return true;},
    locks:{request:(_name,fn)=>Promise.resolve(fn())},database:null
  });
  for(const other of ['Different shared revision','']){
    shared=structuredClone(source);shared.margins[1].note=other;
    const result=await tab.restorePrefix(shared,branch,JSON.stringify(source));
    assert.equal(result.status,'adopted');
    assert.deepEqual(shared.calls,['watch']);assert.equal(shared.margins[1].note,other);
  }
  shared=structuredClone(source);
  const tampered=structuredClone(branch);
  tampered.margins[0].note='Different sealed entry';
  assert.equal((await tab.restorePrefix(shared,tampered,JSON.stringify(source))).status,'adopted');
  const ok=await tab.restorePrefix(shared,branch,JSON.stringify(source));
  assert.equal(ok.status,'saved');assert.equal(ok.durable,true);
  assert.deepEqual(shared,branch);
});

test('a full durable shelf retains its oldest sealed night until its replacement is stored',()=>{
  const rows=new Map();
  let full=false;
  const storage={
    get length(){return rows.size;},key:i=>[...rows.keys()][i],getItem:key=>rows.get(key)??null,
    setItem(key,value){if(full)throw Error('Full');rows.set(key,value);},removeItem:key=>rows.delete(key)
  };
  const shelf=openShelf(storage);
  for(let seed=1;seed<=12;seed++){
    const shift=blankShift(seed);shift.calls=Array(5).fill('file');
    assert.equal(shelf.keep(shift),true);
  }
  full=true;
  assert.equal(shelf.keep(blankShift(13)),false);
  assert.equal(rows.size,12);
  assert.deepEqual(shelf.stored(1).calls,Array(5).fill('file'));
  assert.equal(shelf.stored(13),null);
  full=false;
  assert.equal(shelf.keep(blankShift(13)),true);
  assert.equal(rows.size,12);
  assert.equal(shelf.stored(1),null);
  assert.deepEqual(shelf.stored(13).calls,[]);
});
