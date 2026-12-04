import test from 'node:test';
import assert from 'node:assert/strict';
import {blankShift, nightCode} from '../src/core.js';
import {createCoordinator} from '../src/coordination/coordinator.js';

const copy = value => structuredClone(value);
const blankMargins=()=>Array.from({length:5},()=>({note:'',cited:[]}));

// Deterministic lock provider for unit tests. Browser verification exercises
// the real Web Locks manager across separate pages sharing the same origin.
function serialLocks() {
  const tails = new Map();
  return {request(key, callback) {
    const previous=tails.get(key) || Promise.resolve();
    const next=previous.then(callback);
    tails.set(key,next.catch(()=>{}));
    return next;
  }};
}

function localStore() {
  const saved=new Map();
  const io={
    locks:serialLocks(),
    readLatest:(seed,edition)=>copy(saved.get(nightCode(seed,edition)) || null),
    write:shift=>{saved.set(nightCode(shift.seed,shift.edition),copy(shift)); return true;}
  };
  return {io,saved};
}

test('one signature wins the original slot and a late check cannot change its evidence',async()=>{
  const {io}=localStore();
  const a=createCoordinator(io), b=createCoordinator(io);
  const left=blankShift(37), right=blankShift(37);
  left.opened[0]=['clock']; right.opened[0]=['service'];
  await Promise.all([a.draft(left,0),b.draft(right,0)]);
  const [winner,late]=await Promise.all([a.sign(left,0,'watch'),b.sign(right,0,'wake')]);
  assert.equal(winner.status,'signed');assert.equal(late.status,'adopted');
  assert.deepEqual(winner.shift.calls,['watch']);
  assert.deepEqual(late.shift.opened[0],['clock','service']);
  right.opened[0].push('health');
  const oldSave=await b.draft(right,0);
  assert.equal(oldSave.status,'adopted');
  assert.deepEqual(oldSave.shift,winner.shift);
  assert.equal((await b.sign(winner.shift,0,'wake')).status,'adopted');
  assert.deepEqual(io.readLatest(37,'duty'),winner.shift);
  assert.deepEqual(left.calls,[]);assert.deepEqual(right.calls,[]);
});

test('margin edits merge independently and the first signature freezes the stored margin',async()=>{
  const {io}=localStore();
  const a=createCoordinator(io), b=createCoordinator(io);
  const left=a.peek(blankShift(42)), right=b.peek(blankShift(42));
  left.opened[0]=['clock'];right.opened[0]=['health'];
  left.margins=blankMargins();right.margins=blankMargins();
  left.margins[0]={note:'Paper has no local clock',cited:['clock']};
  await a.draft(left,0,{marginEdited:true});
  right.margins[0].cited=['health'];
  const joined=await b.draft(right,0,{marginEdited:true});
  assert.deepEqual(joined.shift.margins[0],{note:'Paper has no local clock',cited:['clock','health']});
  // A deliberate removal is meaningful; new checks elsewhere do not undo it.
  joined.shift.margins[0]={note:'',cited:['clock']};
  await b.draft(joined.shift,0,{marginEdited:true});
  const signed=await a.sign(left,0,'watch');
  assert.deepEqual(signed.shift.margins[0],{note:'',cited:['clock']});
  left.margins[0].note='Late edit';
  assert.equal((await a.draft(left,0,{marginEdited:true})).status,'adopted');
  assert.deepEqual(io.readLatest(42,'duty'),signed.shift);
  const next=copy(signed.shift);
  next.margins[0]={note:'Cannot replace a sealed note',cited:['health']};
  next.opened[0]=['health'];
  next.opened[1]=['service'];
  const subsequent=await a.draft(next,1);
  assert.deepEqual(subsequent.shift.margins[0],signed.shift.margins[0]);
  assert.deepEqual(subsequent.shift.opened[0],signed.shift.opened[0]);
  assert.deepEqual(subsequent.shift.opened[1],['service']);
});

test('different editions use separate histories and separate locks',async()=>{
  const {io,saved}=localStore();
  const keys=[];
  const manager=io.locks;
  io.locks={request:(key,cb)=>{keys.push(key);return manager.request(key,cb);}};
  const a=createCoordinator(io);
  await Promise.all([a.sign(blankShift(77,'duty'),0,'file'),a.sign(blankShift(77,'comparison'),0,'wake')]);
  assert.equal(new Set(keys).size,2);
  assert.equal(saved.size,2);
  assert.deepEqual(a.peek(blankShift(77,'comparison')).calls,['wake']);
  assert.deepEqual(a.peek(blankShift(77)).calls,['file']);
});

test('blocked locks, missing Web Locks and unavailable storage stay playable in tab memory',async()=>{
  for(const failure of ['blocked-lock','no-lock','write-denied','read-denied']){
    const {io,saved}=localStore();
    let writes=0;
    if(failure==='blocked-lock') io.locks={request:()=>Promise.reject(new Error('blocked'))};
    if(failure==='no-lock') io.locks=null;
    if(failure==='read-denied') io.readLatest=()=>{throw new Error('denied')};
    io.write=()=>{writes++;return false;};
    const tab=createCoordinator(io);
    const state=blankShift(111);
    const signed=await tab.sign(state,0,'watch');
    assert.equal(signed.status,'signed');assert.equal(signed.durable,false);
    const older=await tab.sign(state,0,'wake');
    assert.equal(older.status,'adopted');
    assert.deepEqual(tab.peek(state).calls,['watch']);
    assert.equal(saved.size,0);
    const next=await tab.sign(signed.shift,1,'file');
    assert.deepEqual(next.shift.calls,['watch','file']);
    // A guarded failure retries on the next change. Missing coordination
    // or an unreadable authority keeps the desk entirely private.
    assert.equal(writes,failure==='write-denied'?2:0);
  }
});

test('intent is captured before waiting and forked histories adopt the stored sealed prefix',async()=>{
  const {io}=localStore();
  const requests=[];
  io.locks={request:(_key,cb)=>new Promise(resolve=>requests.push(()=>resolve(cb())))};
  const tab=createCoordinator(io);
  const state=blankShift(63);
  state.opened[0]=['service'];
  const pending=tab.draft(state,0);
  state.opened[0].push('health');
  requests.shift()();
  assert.deepEqual((await pending).shift.opened[0],['service']);
  const sign=tab.sign(state,0,'file');requests.shift()();await sign;
  const conflicting=blankShift(63);conflicting.calls=['wake'];
  const second=tab.sign(conflicting,1,'watch');requests.shift()();
  const adopted=await second;
  assert.equal(adopted.status,'adopted');assert.deepEqual(adopted.shift.calls,['file']);
  assert.throws(()=>tab.sign(conflicting,1,'bogus'));
  await assert.rejects(()=>tab.draft(conflicting,-1));
});

test('a failed database guard uses an acquired native lock, or private memory if neither works',async()=>{
  for(const native of [false,true]){
    const {io,saved}=localStore();
    if(!native) io.locks=null;
    io.database={open(){throw new Error('Storage disabled');}};
    const coordinator=createCoordinator(io);
    const signed=await coordinator.sign(blankShift(80),0,'watch');
    assert.equal(signed.status,'signed');
    assert.equal(signed.durable,native);
    assert.equal(saved.size,native?1:0);
  }
});

test('an abandoned database open cannot run a delayed write and closes a late connection',async()=>{
  const {io,saved}=localStore();
  let request;
  let closed=false;
  io.locks=null;
  io.database={open(){
    request={};
    queueMicrotask(()=>request.onblocked());
    return request;
  }};
  const tab=createCoordinator(io);
  const signed=await tab.sign(blankShift(93),0,'file');
  assert.equal(signed.durable,false);
  request.result={close(){closed=true;}};
  request.onsuccess();
  assert.equal(closed,true);
  assert.equal(saved.size,0);
  assert.deepEqual(tab.peek(blankShift(93)).calls,['file']);
});
