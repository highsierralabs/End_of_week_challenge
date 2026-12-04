import assert from 'node:assert/strict';
import test from 'node:test';
import {makeComparisonNight} from '../src/comparison/comparison.js';
import {channelsFor} from '../src/comparison/model.js';
import {makeReliefNight} from '../src/relief/relief.js';
import {issuePaper} from '../src/relief/paper.js';
import {issueRing} from '../src/relief/ring.js';
import {rehearingsFor} from '../src/rehearing/records.js';

const number=value=>Number(String(value).match(/-?\d+/)[0]);
const span=value=>String(value).match(/\d+/g).map(Number);

// Independently solve the two proposed experiments from the printed receipts.
// Also verify their actual boundary values instead of trusting a reason string.
function readTicket(kind,checks,b) {
  const [out,clock,service,health]=checks.map(c=>c.exhibit.rows);
  switch (kind) {
    case 'clock': {
      assert.equal(service.length,2);
      assert.equal(checks[2].value,'Isolated test load');
      assert.equal(out[0][0],'Juniper pickup');
      const offset=number(checks[1].value);
      const worst=clock.map((row,i)=>{
        const t=number(out[0][i+1])-offset;
        assert.equal(t,number(row[2]));
        return Math.abs(t-number(row[1]))+number(row[3]);
      });
      assert.equal(worst[1],16+b);
      return worst.every(v=>v<=16)?'wake':'watch';
    }
    case 'gate': {
      assert.equal(out[0][2],'—');
      assert.ok(service.every(row=>row[1]==='Shared hut input'));
      const errors=clock.map((row,i)=>Math.abs(number(row[1])-number(service[i][2])));
      assert.deepEqual(errors,[4,8+4*b]);
      return errors.every(v=>v<=8)?'file':'watch';
    }
    case 'counter': {
      assert.equal(health[1][1]-health[1][2],1-b);
      assert.equal(health[1][1]-health[1][3],1);
      return health.every(([,sent,tap,stored])=>sent===tap && stored<tap)?'wake':'watch';
    }
    case 'gain': {
      const scale=clock[1][1],limit=number(clock[1][2]);
      const errors=health.map(([,meter,stored])=>number(stored)-number(meter)*scale);
      assert.deepEqual(errors,[limit+1,-limit-b]);
      return errors.every(v=>Math.abs(v)>limit)?'wake':'watch';
    }
    case 'coverage': {
      assert.equal(checks[2].value,'Isolated test load');
      assert.equal(out[0][0],'Juniper field sampler');
      const marks=span(out[0][1]);
      const complete=clock.map((row,i)=>{
        const [lo,hi]=span(row[2]), [early,late]=span(row[1]);
        assert.equal(marks[i],number(row[0]));
        assert.ok(lo<=marks[i] && marks[i]<=hi,'A printed local mark must be inside its acquisition gate.');
        assert.equal(lo-early,i===1?b:0);
        assert.equal(hi,late);
        return lo<=early && hi>=late;
      });
      return complete.every(Boolean)?'wake':'watch';
    }
    case 'paper': {
      const errors=health.map(([,wanted,wheel])=>wheel-wanted);
      assert.deepEqual(errors,[2,1+b]);
      return health.every(([,wanted,wheel,limit])=>Math.abs(wheel-wanted)>limit)?'wake':'watch';
    }
    case 'ring': {
      const size=clock[1][1];
      for (const [,issued,slot] of health) assert.equal(slot,issued%size);
      assert.equal(health[0][1]-health[0][3],1);
      assert.equal(health[1][1]-health[1][3],b*size);
      return health.every(([,issued,,read])=>issued!==read)?'wake':'watch';
    }
    default: throw Error(kind);
  }
}

test('both experiments preserve the signed trace and have independently supported, different outcomes',()=>{
  const families=new Set();
  for (let seed=0; seed<512; seed++) {
    const slips=[...makeComparisonNight(seed),...makeReliefNight(seed).filter(s=>s.relief)];
    for (const slip of slips) {
      families.add(slip.family);
      const before=JSON.stringify([slip.comparison,slip.checks]);
      const {sets,paper}=rehearingsFor(slip);
      assert.notEqual(sets[0].expected,sets[1].expected);
      for (const [b,h] of sets.entries()) {
        assert.ok(h.changed.includes(paper));
        assert.equal(h.expected,readTicket(slip.family,h.checks,b));
        assert.equal(h.channels,slip.channels);
        assert.equal(h.traceNote,slip.traceNote);
        const derived=slip.family==='paper'?issuePaper(h.comparison).channels:
          slip.family==='ring'?issueRing(h.comparison).channels:channelsFor(h.comparison);
        assert.deepEqual(derived,slip.channels);
        assert.equal(h.checks[3].exhibit.receipt,slip.checks[3].exhibit.receipt);
      }
      assert.equal(JSON.stringify([slip.comparison,slip.checks]),before);
      const diff=Object.keys(sets[0].comparison).filter(key=>
        JSON.stringify(sets[0].comparison[key])!==JSON.stringify(sets[1].comparison[key]));
      assert.equal(diff.length,1);
    }
  }
  assert.equal(families.size,7);
  assert.equal(rehearingsFor({}),null);
});
