import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight, instrumentReturns} from '../src/cases.js';
import {ledger} from '../src/library/ledger.js';
import {peakGapsMs} from '../src/library/traces.js';
import {getExhibit} from '../src/exhibits/exhibit.js';
import {witnessTicket} from '../src/witness/tickets.js';
import {alternateHistories,decidingReading} from '../src/light-table/histories.js';

test('all 36 ordered sibling comparisons preserve the signed strip and regenerate their own complete records',()=>{
  const pairs=new Set();
  const options=new Map();
  for(const seed of [41207,0xffffffff,...Array.from({length:90},(_,i)=>i)]) {
    for(const [slot,slip] of makeNight(seed).entries()) {
      const before=JSON.stringify(slip);
      const histories=alternateHistories(slip);
      assert.equal(histories.length,2);
      assert.deepEqual(new Set([slip,...histories].map(s=>s.expected)),new Set(['file','watch','wake']));
      for(const other of histories) {
        pairs.add(slip.storyKey+' → '+other.storyKey);
        assert.equal(other.family,slip.family);assert.notEqual(other.storyKey,slip.storyKey);
        assert.equal(other.channels,slip.channels);assert.equal(other.durationMs,slip.durationMs);
        assert.equal(other.time,slip.time);assert.equal(other.traceNote,slip.traceNote);
        const source=ledger[slip.family].find(r=>r.key===other.storyKey);
        assert.deepEqual(other.checks,instrumentReturns(source,slip,slot));
        const lead=decidingReading(other);
        assert.ok(lead && lead.result && lead.value,'deciding record '+other.storyKey);
        assert.notEqual(lead.value,slip.checks.find(r=>r.id===lead.id).value);
        assert.ok(witnessTicket(other),'Juniper paper '+other.storyKey);
        for(const id of ['clock','service','health'])assert.ok(getExhibit(other,id));
        assert.equal(other.finding,source.finding);
        assert.equal(other.decisive,source.decisive);
        other.checks[0].value='private to this alternate';
        assert.equal(JSON.stringify(slip),before);
      }
      if(!options.has(slip.storyKey))options.set(slip.storyKey,new Set());
      options.get(slip.storyKey).add(histories[0].expected);
    }
  }
  assert.equal(pairs.size,36);
  for(const values of options.values()) assert.equal(values.size,2);
});

test('a delay-line alternative derives its bench setting from the untouched local pair',()=>{
  let count=0;
  for(let seed=0;seed<40;seed++) for(const slip of makeNight(seed)) {
    const other=alternateHistories(slip).find(record=>record.storyKey==='delay-line');
    if(!other) continue;
    const [gap]=peakGapsMs(slip.channels[0],slip.durationMs);
    assert.equal(other.checks.find(c=>c.id==='clock').value,gap+' ms return');
    assert.ok(getExhibit(other,'clock').rows.some(([,value])=>value===gap+' ms'));
    count++;
  }
  assert.ok(count>10);
});

test('unknown and non-duty slips have no hypothetical histories',()=>{
  const slip=makeNight(41207)[0];
  for(const value of [null, {...slip,id:'packet-1'},{...slip,storyKey:undefined},{...slip,family:'constructor'}]) {
    assert.deepEqual(alternateHistories(value),[]);
  }
});
