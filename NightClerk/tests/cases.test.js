import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight} from '../src/cases.js';
import {ledger} from '../src/library/ledger.js';
import {shapeNames} from '../src/library/traces.js';

const afterDusk = time => {
  const [hours,minutes] = time.split(':').map(Number);
  return (60*(hours+4)+minutes)%1440;
};

test('the opening docket is replayable and the original checks stay isolated',()=>{
  const first=makeNight(41207);
  const replay=makeNight(41207);
  assert.deepEqual(first,replay);
  assert.equal(first[0].title,'Three knocks');
  assert.equal(first[0].family,'knocks');
  assert.match(first[0].traceNote,/Three peaks/);
  const groups=[];
  for(let i=0;i<first[0].channels[0].samples.length;i++) {
    const line=first[0].channels[0].samples;
    if(line[i]>0.35 && (i===0 || line[i-1]<=0.35)) groups.push(i);
  }
  assert.equal(groups.length,3);
  first[0].checks[0].value = 'changed';
  first[0].channels[0].samples[0] = 10;
  assert.deepEqual(makeNight(41207),replay);
});

test('every authored morphology has independent, open and locally explained counterparts',()=>{
  assert.deepEqual(new Set(shapeNames),new Set(Object.keys(ledger)));
  const keys = new Set();
  for (const [shape,records] of Object.entries(ledger)) {
    assert.deepEqual(new Set(records.map(r=>r.expected)),new Set(['file','watch','wake']),shape);
    for(const record of records) {
      assert.ok(!keys.has(record.key));
      keys.add(record.key);
      assert.ok(record.decisive.length>50 && record.finding.length>50);
      assert.deepEqual(record.checks.map(c=>c.id),['outpost','clock','service','health']);
      for (const check of record.checks) for (const field of ['label','result','value','instrument']) assert.ok(check[field]?.length,record.key+' '+field);
    }
  }
});

test('256 nights produce complete, varied, bounded and chronologically ordered records',()=>{
  const encountered=new Set(), orders=new Set(), profiles=new Set();
  const seeds=[0xffffffff,0x80000000,...Array.from({length:254},(_,i)=>i)];
  for(const seed of seeds) {
    const shifts=makeNight(seed);
    assert.equal(shifts.length,5);
    assert.equal(new Set(shifts.map(s=>s.id)).size,5);
    assert.equal(new Set(shifts.map(s=>s.family)).size,5);
    const times=shifts.map(s=>afterDusk(s.time));
    assert.deepEqual(times,[...times].sort((a,b)=>a-b));
    assert.equal(new Set(times).size,5);
    orders.add(shifts.map(s=>s.family).join(' '));
    const profile=shifts.map(s=>s.expected);
    assert.ok(new Set(profile).size>=2);
    profiles.add(profile.join(' '));
    for (const slip of shifts) {
      encountered.add(slip.finding);
      assert.equal(slip.channels.length,2);
      assert.ok(slip.durationMs>0);
      assert.equal(slip.channels[0].samples.length,slip.channels[1].samples.length);
      for (const channel of slip.channels) {
        assert.equal(channel.samples.length,384);
        assert.ok(channel.samples.every(s=>Number.isFinite(s) && s>=0 && s<=1));
        assert.ok(Math.max(...channel.samples)-Math.min(...channel.samples)>0.23,slip.family);
      }
      assert.notDeepEqual(slip.channels[0].samples,slip.channels[1].samples);
    }
  }
  assert.equal(encountered.size,Object.values(ledger).flat().length);
  assert.ok(orders.size>125);
  assert.ok(profiles.size>85);
});
test('invalid seeds are rejected at the generation boundary',()=>{
  for(const seed of [-1,2**32,null,NaN,1.5,'42']) assert.throws(()=>makeNight(seed),RangeError);
});
