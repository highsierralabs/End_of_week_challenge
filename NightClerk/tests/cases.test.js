import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {instrumentReturns,makeNight} from '../src/cases.js';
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

test('existing shift identities, times, calls and sampled traces survive the evidence revision',()=>{
  // Recorded from the original implementation before changing its evidence.
  const hash=createHash('sha256');
  for (const seed of [0,12,431,41207,0xffffffff]) {
    hash.update(JSON.stringify(makeNight(seed).map(s=>[s.storyKey,s.time,s.title,s.durationMs,s.channels,s.expected])));
  }
  assert.equal(hash.digest('hex'),'84855f5aad7a24a0ce56b0473b72e073c5ff98b69d6e09ad2909affe933fc524');
});

test('adjacent peak timings printed on the slips and the return clock match the recorded samples',()=>{
  let equalGaps=0, timedReturns=0;
  for (let seed=0;seed<128;seed++) for (const slip of makeNight(seed)) {
    if (slip.family!=='knocks' && slip.family!=='echo') continue;
    const samples=slip.channels[0].samples;
    const groups=[];
    for (let i=0;i<samples.length;i++) {
      if(samples[i]<=0.32) continue;
      let j=i+1;
      while(j<samples.length && samples[j]>0.32) j++;
      const crest=Math.max(...samples.slice(i,j));
      groups.push(samples.indexOf(crest,i));
      i=j-1;
    }
    const gaps=groups.slice(1).map((value,i)=>Math.round((value-groups[i])*slip.durationMs/(samples.length-1)));
    if(slip.family==='knocks') {
      assert.equal(gaps.length,2);
      assert.ok(slip.traceNote.includes(gaps[0]+' ms and '+gaps[1]+' ms'));
      if(gaps[0]===gaps[1]) equalGaps++;
    } else {
      assert.equal(gaps.length,1);
      assert.ok(slip.traceNote.includes(gaps[0]+' ms'));
      if(slip.storyKey==='delay-line') {
        timedReturns++;
        assert.equal(slip.checks.find(c=>c.id==='clock').value,gaps[0]+' ms return');
        assert.match(slip.checks.find(c=>c.id==='service').result,/one test pulse at the first peak/);
        assert.match(slip.checks.find(c=>c.id==='health').result,/bypass/);
      }
    }
  }
  assert.ok(equalGaps>0);
  assert.ok(timedReturns>0);
});

test('each handoff documents verified recording after a fault without disclosing the previous ruling',()=>{
  const faults=new Set(['stalled-spool','blind-gaps','live-ground']);
  const handoffs=new Set();
  for(let seed=0;seed<128;seed++) {
    const night=makeNight(seed);
    for(let i=0;i<night.length;i++) {
      const health=night[i].checks.find(c=>c.id==='health').result;
      const drawer=i%2?'B':'A';
      const context=i===0?'Before event 01, drawer A opened the shift.':
        'Between events 0'+i+' and 0'+(i+1)+', standby covered the change from drawer '+(i%2?'A':'B')+' to drawer '+drawer+'.';
      const suffix=health.slice(health.indexOf(context));
      assert.ok(suffix.startsWith(context));
      assert.ok(suffix.includes('Drawer '+drawer+' stored and replayed three fresh input marks at acceptance.'));
      assert.ok(suffix.includes('no further readback between acceptance and this slip’s follow-up test'));
      for (const alternative of ledger[night[i].family]) {
        // The archive substitutes a different event reconstruction on this same slot.
        const returned=instrumentReturns(alternative,night[i],i).find(c=>c.id==='health').result;
        assert.equal(returned,alternative.checks.find(c=>c.id==='health').result+' '+suffix);
      }
      if(i>0 && faults.has(night[i-1].storyKey)) handoffs.add(night[i-1].storyKey);
    }
  }
  assert.deepEqual(handoffs,faults);
  const shutter=ledger.shelf.find(r=>r.key==='shut-shutters');
  assert.match(shutter.checks[0].result,/field pickup was disconnected/);
});
