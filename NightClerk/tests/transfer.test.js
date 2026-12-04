import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift} from '../src/core.js';
import {createCoordinator} from '../src/coordination/coordinator.js';
import {acceptsTransfer,FILE_LIMIT,parseTransfer,transferText} from '../src/transfer/file.js';

function working(edition='duty') {
  const s=blankShift(41207,edition);
  s.calls=['watch'];
  s.opened[0]=['clock','outpost'];
  s.opened[1]=['service'];
  s.margins=s.opened.map((ids,i)=>({note:i<2?'Observation '+i:'',cited:ids.slice(0,1)}));
  return s;
}

test('all three editions round trip sealed history and draft with no incident data or extra properties',()=>{
  for(const edition of ['duty','comparison','relief']) {
    const s=working(edition);
    const file=transferText({...s,expected:'SECRET',future:'SECRET'});
    assert.ok(!file.includes('SECRET'));
    assert.deepEqual(parseTransfer(file),s);
  }
  const privateShift=working();
  privateShift.calls=Array(5).fill('wake');
  privateShift.margins.forEach(m=>m.note='\u0001'.repeat(280));
  assert.ok(new TextEncoder().encode(transferText(privateShift)).length<=FILE_LIMIT);
  assert.deepEqual(parseTransfer(transferText(privateShift)),privateShift);
});

test('reject invalid and oversized files, impossible future receipts, unknown and duplicate IDs',()=>{
  const original=JSON.parse(transferText(working()));
  for(const patch of [{format:'1'},{night:'ZZZZZZZ'},{opened:[['bad'],[],[],[],[]]},{calls:['invalid']},
    {opened:[['clock','clock'],['service'],[],[],[]]},{opened:[['clock'],['service'],[],[],['health']]},
    {margins:[...original.margins.slice(0,4),{note:'future',cited:[]}]},{notes:['extra']},
    {margins:original.margins.map(m=>({...m,more:'x'}))}]) {
    assert.throws(()=>parseTransfer(JSON.stringify({...original,...patch})));
  }
  for(const s of ['',null,'{}','[]','x'.repeat(FILE_LIMIT+1),'🎨'.repeat(FILE_LIMIT/3)]) assert.throws(()=>parseTransfer(s));
});

test('a transfer extends a compatible history and keeps existing sealed calls, evidence and draft intact',()=>{
  const prior=working(),incoming=structuredClone(prior);
  incoming.calls.push('file');
  assert.ok(acceptsTransfer(prior,incoming));
  assert.ok(!acceptsTransfer(incoming,prior));
  const reordered=structuredClone(prior);
  reordered.opened[0].reverse();
  assert.ok(acceptsTransfer(reordered,incoming));
  for(const change of [
    s=>s.calls[0]='file',s=>s.opened[0].push('health'),s=>s.margins[0].note='replacement',
    s=>s.margins[0].cited=[],s=>s.margins[1].note='other draft',s=>s.opened[1].push('health'),
    s=>s.seed++,s=>s.edition='comparison'
  ]) {
    const other=structuredClone(incoming);
    change(other);
    assert.equal(acceptsTransfer(prior,other),false);
  }
});

test('import and sign share one guard; repeat imports do not rewrite, and conflicting stale drafts adopt',async()=>{
  let stored=null,writes=0,tail=Promise.resolve();
  const keys=[];
  const guard={request(key,run){keys.push(key);const next=tail.then(run);tail=next.catch(()=>{});return next;}};
  const io={locks:guard,readLatest:()=>structuredClone(stored),write:s=>{stored=structuredClone(s);writes++;return true;}};
  const a=createCoordinator(io), b=createCoordinator(io);
  const desktop=a.peek(blankShift(41207)),stale=b.peek(blankShift(41207));
  const incoming=working();
  const [loaded,late]=await Promise.all([a.importShift(desktop,incoming),b.sign(stale,0,'wake')]);
  assert.equal(loaded.status,'saved');
  assert.equal(late.status,'adopted');
  assert.deepEqual(stored,incoming);
  assert.equal((await a.importShift(incoming,incoming)).status,'saved');
  assert.equal(writes,1);
  const early=b.peek(incoming);
  const next=structuredClone(incoming);
  next.calls.push('file');
  await a.importShift(incoming,next);
  assert.equal((await b.importShift(early,incoming)).status,'conflict');
  assert.deepEqual(stored,next);
  assert.equal(new Set(keys).size,1);
  const empty=blankShift(41207);
  stored=empty;
  const draftTab=b.peek(empty), transferred=structuredClone(empty);
  transferred.margins=Array.from({length:5},()=>({note:'',cited:[]}));
  transferred.margins[0].note='Imported draft';
  await a.importShift(empty,transferred);
  draftTab.margins=structuredClone(transferred.margins);
  draftTab.margins[0].note='Unseen competing draft';
  assert.equal((await b.draft(draftTab,0,{marginEdited:true})).status,'adopted');
  assert.equal(stored.margins[0].note,'Imported draft');
});
