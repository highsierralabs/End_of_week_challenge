import assert from 'node:assert/strict';
import test from 'node:test';
import {dutyStoryKeys,makeNight} from '../src/cases.js';
import {blankShift,randomSource} from '../src/core.js';
import {pickFreshDuty} from '../src/roster/fresh.js';
import {openShelf} from '../src/logbook/shelf.js';

const entry=(seed,count=5,edition='duty')=>({shift:{seed,edition,calls:Array(count).fill('watch')}});
const draw32=random=>Math.floor(random()*2**32);
const overlap=(a,b)=>a.filter(key=>b.includes(key)).length;

test('lightweight story metadata exactly matches issued slips, including the authored opener and uint32 boundaries',()=>{
  for(const seed of [41207,0xffffffff,0x80000000,...Array.from({length:512},(_,i)=>i)]) {
    assert.deepEqual(dutyStoryKeys(seed),makeNight(seed).map(s=>s.storyKey));
  }
  for(const seed of [-1,2**32,3.4,null,'1']) assert.throws(()=>dutyStoryKeys(seed),RangeError);
});

test('the first draw survives an empty ordinary archive, including an inaccessible local shelf',()=>{
  for(const history of [undefined,null,[],openShelf(null).list(),[entry(0,5,'comparison'),entry(0,5,'relief')]]){
    let draws=0;
    assert.equal(pickFreshDuty(history,()=>{draws++;return 0;}),0);
    assert.equal(draws,1);
  }
  const unavailable=openShelf(null);
  assert.equal(unavailable.keep(blankShift(0)),false);
  assert.equal(pickFreshDuty(unavailable.list(),()=>0),1);
  assert.throws(()=>pickFreshDuty([],()=>Infinity),RangeError);
});

test('only presented stories matter on a partial duty desk; choices and notes are never inspected',()=>{
  const previous=15;
  const keys=dutyStoryKeys(previous);
  const candidate=Array.from({length:100},(_,i)=>i).find(seed=>seed!==previous &&
    !dutyStoryKeys(seed).includes(keys[0]) && overlap(dutyStoryKeys(seed),keys)>0);
  const row=entry(previous,0);
  row.shift.calls=new Proxy([], {get(_target,k){if(k==='length') return 0; throw Error('Read a signed decision');}});
  Object.defineProperty(row.shift,'margins',{get(){throw Error('Read notes');}});
  let reads=0;
  assert.equal(pickFreshDuty([row],()=>{reads++;return candidate;}),candidate);
  assert.equal(reads,1);
  const clean=Array.from({length:300},(_,i)=>i).find(seed=>seed!==candidate && overlap(dutyStoryKeys(seed),keys)===0);
  let n=0;
  assert.equal(pickFreshDuty([entry(previous)],()=>n++?clean:candidate),clean);
});

test('collision handling is bounded, wraps through zero and preserves distinct posting identities',()=>{
  const history=[entry(0xffffffff),entry(0),entry(1),entry(2,5,'comparison')];
  let calls=0;
  assert.equal(pickFreshDuty(history,()=>{calls++;return 0xffffffff;}),2);
  assert.ok(calls<=24);
  calls=0;
  assert.equal(pickFreshDuty([entry(1)],()=>{calls++;return 2;}),2);
  assert.ok(calls<=24);
});

test('a seeded cohort sees more stories and fewer consecutive repeats across five fresh postings',t=>{
  const people=1024;
  const sums=Object.fromEntries(['uniform','ranked'].map(mode=>[mode,{three:0,five:0,adjacent:0}]));
  for(let person=0;person<people;person++){
    const source=randomSource(person);
    const postingSeeds=Array.from({length:5},()=>draw32(source));
    for(const mode of ['uniform','ranked']){
      const history=[],seen=new Set();
      let prior=[];
      for(const [index,seed] of postingSeeds.entries()){
        const candidates=randomSource(seed);
        const draw=()=>draw32(candidates);
        const chosen=mode==='uniform'?draw():pickFreshDuty(history,draw);
        const keys=dutyStoryKeys(chosen);
        sums[mode].adjacent+=overlap(prior,keys);
        for(const key of keys) seen.add(key);
        if(index===2) sums[mode].three+=seen.size;
        history.unshift(entry(chosen));
        prior=keys;
      }
      sums[mode].five+=seen.size;
    }
  }
  // Wide acceptance margins separate a useful rotation from statistical noise.
  assert.ok(sums.ranked.three>sums.uniform.three+people*2);
  assert.ok(sums.ranked.five>sums.uniform.five+people*1.5);
  assert.ok(sums.ranked.adjacent<sums.uniform.adjacent/4);
  for(const [mode,totals] of Object.entries(sums)){
    t.diagnostic(mode+' over '+people+' five-night runs: '+(totals.three/people).toFixed(2)+
      ' distinct after three; '+(totals.five/people).toFixed(2)+' after five; '+
      (totals.adjacent/(people*4)).toFixed(3)+' repeats per adjacent night');
  }
});
