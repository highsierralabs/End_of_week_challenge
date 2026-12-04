import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {blankShift,ORDERS} from '../src/core.js';
import {dutyStoryKeys,makeNight} from '../src/cases.js';
import {drawSlips,replyFor} from '../src/roster/dispatch.js';
import {codeOf,identify,dailyPosting} from '../src/roster/identity.js';
import {makeExtendedNight,extendedStoryKeys} from '../src/extra-duty/extra-duty.js';
import {sampleCsv} from '../src/samples/csv.js';
import {parseTransfer,transferText} from '../src/transfer/file.js';
import {createCoordinator} from '../src/coordination/coordinator.js';
import {pickFreshDuty} from '../src/roster/fresh.js';

test('an archived matching transfer activates under the signature guard and a stale import cannot select itself',async()=>{
  const legacy=blankShift(77),extended=blankShift(77,'extended');
  legacy.calls=['wake'];
  const incoming=structuredClone(extended);
  incoming.calls=['file'];
  const archive=new Map([[codeOf(legacy),legacy]]);
  let active=legacy;
  const coordinator=createCoordinator({
    locks:{request:(_key,run)=>Promise.resolve().then(run)},
    readLatest:(seed,edition)=>archive.get(codeOf({seed,edition})),
    write:(shift,activate)=>{archive.set(codeOf(shift),shift);if(activate)active=shift;return true;}
  });
  await coordinator.importShift(extended,incoming);
  assert.deepEqual(active,legacy);
  assert.deepEqual(archive.get(codeOf(extended)),incoming);
  await coordinator.importShift(extended,incoming,{activate:true});
  assert.deepEqual(active,incoming);
  await coordinator.activate(legacy);
  await coordinator.sign(incoming,1,'watch');
  assert.equal((await coordinator.importShift(extended,incoming,{activate:true})).status,'conflict');
  assert.deepEqual(active,legacy);
  await coordinator.activate(incoming);
  assert.deepEqual(active.calls,['file','watch']);
});

test('bounded D2 rotations skip an occupied D2 seed even with a repeating random source',()=>{
  const row={shift:blankShift(0xffffffff,'extended')};
  let draws=0;
  assert.equal(pickFreshDuty([row],()=>{draws++;return 0xffffffff;},'extended'),0);
  assert.equal(draws,24);
});

test('D2 keeps original duty identities, daily route and four baseline legacy recordings',()=>{
  const legacy=[0,1,41207,0xffffffff].map(seed=>makeNight(seed).map(({time,storyKey,channels,expected})=>({time,storyKey,channels,expected})));
  assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),'8f86f2be161ed80f9f2f0032dd3a8e60e858284dfe9a79b81d6681bfc5536418');
  for(const seed of [0,1,41207,0xffffffff]) {
    const classic=blankShift(seed),extended=blankShift(seed,'extended');
    const code=codeOf(extended);
    assert.equal(code,'D2-'+codeOf(classic));
    assert.deepEqual(identify(code.toLowerCase()),{seed,edition:'extended'});
    assert.deepEqual(parseTransfer(transferText(extended)),extended);
    assert.deepEqual(drawSlips(extended),makeExtendedNight(seed));
    assert.deepEqual(drawSlips(classic),makeNight(seed));
  }
  assert.equal(identify(codeOf(dailyPosting(new Date('2026-12-04T23:59:59Z')))).edition,'duty');
});

test('the D2 key and full generator agree and all nine new stories supply three distinct dawn replies',()=>{
  const classic=new Set(),fresh=new Map();
  for(let seed=0;seed<256;seed++) for(const key of dutyStoryKeys(seed)) classic.add(key);
  assert.equal(classic.size,18);
  for(let seed=0;seed<128;seed++) {
    const slips=makeExtendedNight(seed),keys=extendedStoryKeys(seed);
    assert.equal(slips.length,5);
    assert.deepEqual(keys,slips.map(s=>s.storyKey));
    assert.equal(new Set(keys).size,5);
    for(const slip of slips) if(!classic.has(slip.storyKey) && !fresh.has(slip.storyKey)) fresh.set(slip.storyKey,slip);
  }
  assert.equal(fresh.size,9);
  const families=new Map();
  for(const slip of fresh.values()) {
    const outcomes=families.get(slip.family)??new Set();
    outcomes.add(slip.expected);families.set(slip.family,outcomes);
    const replies=ORDERS.map(o=>replyFor(slip,o.id));
    assert.equal(new Set(replies.map(r=>r.note)).size,3);
    assert.ok(replies.every(r=>r.author.trim() && r.note.trim() && !/undefined|NaN/.test(r.note)));
    assert.deepEqual(slip.checks.map(r=>r.id),['outpost','clock','service','health']);
    assert.ok(slip.decisive && slip.finding && slip.traceNote);
    assert.equal(sampleCsv(slip).trimEnd().split('\n').length-1,slip.channels.reduce((n,c)=>n+c.samples.length,0));
  }
  assert.equal(families.size,3);
  for(const cases of families.values()) assert.deepEqual(cases,new Set(['file','watch','wake']));
});
