import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight} from '../src/cases.js';
import {ledger} from '../src/library/ledger.js';
import {witnessTicket} from '../src/witness/tickets.js';

function realExamples() {
  const examples=new Map();
  for(let seed=0;seed<100 && examples.size<18;seed++)
    for(const slip of makeNight(seed)) examples.set(slip.storyKey,slip);
  return examples;
}

test('the 18 real cases preserve the authored source and recording class',()=>{
  const examples=realExamples();
  const expectedForm={
    'brass-key':'quiet', 'carbon-copy':'relay', 'saddle-triple':'timed',
    'reference-hold':'level', 'shut-shutters':'level', 'stalled-spool':'check',
    'roof-drive':'quiet', 'unpaired-teeth':'missing', 'two-combs':'timed',
    'gate-cycle':'level', 'unlogged-gap':'level', 'blind-gaps':'check',
    'brush-noise':'level', 'blind-saddle':'minute', 'live-ground':'check',
    'delay-line':'quiet', 'offset-pair':'unplaced', 'paired-field':'timed'
  };
  assert.equal(examples.size,18);
  assert.deepEqual(new Set(examples.keys()),new Set(Object.values(ledger).flat().map(r=>r.key)));
  for (const [key,slip] of examples) {
    const ticket=witnessTicket(slip);
    assert.equal(ticket.form,expectedForm[key],key);
    assert.equal(ticket.time,slip.time);
    for (const name of ['clock','input','stock','observation']) assert.ok(ticket[name]?.length,key+' '+name);
    if(!['timed','relay'].includes(ticket.form)) assert.deepEqual(ticket.marks,[],key);
  }
  const t=key=>witnessTicket(examples.get(key));
  assert.match(t('shut-shutters').input,/field disconnected/);
  assert.match(t('unpaired-teeth').stock,/roll change/);
  assert.match(t('blind-saddle').clock,/minute/);
  assert.match(t('offset-pair').clock,/ten-minute/);
  assert.match(t('carbon-copy').input,/Main hut feed/);
  for(const key of ['stalled-spool','blind-gaps','live-ground']) assert.match(t(key).clock,/after/);
});

test('separate reels retain bounded coarse timings, the relay retains exact hut positions',()=>{
  const families=new Set();
  let sawCoarserMark=false;
  for(let seed=0;seed<160;seed++) for(const slip of makeNight(seed)) {
    const ticket=witnessTicket(slip);
    if(!['timed','relay'].includes(ticket.form)) continue;
    families.add(slip.storyKey);
    const s=slip.channels[0].samples;
    const peaks=ticket.marks.map(m=>m.index);
    for(let i=0;i<peaks.length;i++) {
      const index=peaks[i];
      assert.ok(index>0 && index<s.length-1 && (!i || index>peaks[i-1]));
      assert.ok(s[index]>=s[index-1] && s[index]>=s[index+1] && s[index]>.29);
      const mark=ticket.marks[i];
      assert.equal(mark.hutMs,index*slip.durationMs/(s.length-1));
      if(ticket.form==='relay') {
        assert.equal(mark.hutMs,mark.displayMs);
        assert.equal(mark.paperMs,null);
      } else {
        assert.equal(mark.displayMs,null);
        assert.ok(mark.paperMs>=0 && mark.paperMs<=slip.durationMs);
        assert.equal(mark.paperMs%ticket.divisionMs,0);
        assert.ok(Math.abs(mark.paperMs-mark.hutMs)<=ticket.divisionMs/2);
        if(Math.abs(mark.paperMs-mark.hutMs)>2) sawCoarserMark=true;
      }
    }
    if(slip.family==='knocks') assert.equal(peaks.length,3);
    if(slip.family==='comb') assert.equal(peaks.length,parseInt(slip.traceNote,10));
    if(slip.family==='echo') assert.deepEqual(ticket.marks.map(m=>m.relativeHeight),['mark','lower']);
  }
  assert.deepEqual(families,new Set(['carbon-copy','saddle-triple','two-combs','paired-field']));
  assert.ok(sawCoarserMark);
});

test('exhibits can be issued before a ruling and never need dawn data',()=>{
  for(const slip of realExamples().values()) {
    const limited={
      storyKey:slip.storyKey,time:slip.time,durationMs:slip.durationMs,channels:slip.channels,family:slip.family
    };
    const allowed=new Proxy(limited,{get(target,key) {
      assert.ok(Object.hasOwn(target,key),'exhibit used hidden field '+String(key));
      return target[key];
    }});
    const copy=JSON.stringify(witnessTicket(allowed));
    assert.ok(!/\b(wake scientist|file event|watchlist|duty scientist)\b/i.test(copy));
  }
  for(const key of [undefined,'__proto__','new-unmapped-record']) assert.equal(witnessTicket({storyKey:key}),null);
});
