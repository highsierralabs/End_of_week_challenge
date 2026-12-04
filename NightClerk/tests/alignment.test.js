import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight} from '../src/cases.js';
import {witnessTicket} from '../src/witness/tickets.js';
import {makeComparisonNight} from '../src/comparison/comparison.js';
import {makeExtendedNight} from '../src/extra-duty/extra-duty.js';
import {makeReliefNight} from '../src/relief/relief.js';
import {placeMark,registerPaper,witnessPaper} from '../src/alignment/papers.js';

test('independent reel divisions and exact copied samples use their own published coordinates',()=>{
  let nonIntegralCopy=false,coarse=false;
  const unsupported=new Set(),supported=new Set();
  for(let seed=0;seed<50;seed++) for(const slip of makeNight(seed)) {
    const ticket=witnessTicket(slip),paper=witnessPaper(ticket);
    if(!['timed','relay'].includes(ticket.form)) {assert.equal(paper,null);unsupported.add(ticket.form);continue;}
    supported.add(ticket.form);
    const samples=slip.channels[0].samples;
    for(const [i,mark] of paper.marks.entries()) {
      const pos=ticket.marks[i].index;
      assert.ok(samples[pos]>=samples[pos-1] && samples[pos]>=samples[pos+1]);
      const t=pos*slip.durationMs/(samples.length-1);
      if(ticket.form==='relay') {
        assert.deepEqual([mark.lo,mark.hi],[t,t]);
        nonIntegralCopy ||= Math.round(t)!==t;
      } else {
        const center=Math.round(t/20)*20;
        assert.deepEqual([mark.lo,mark.hi],[center-10,center+10]);
        coarse ||= Math.abs(center-t)>2;
      }
    }
  }
  assert.ok(coarse && nonIntegralCopy);
  assert.deepEqual(supported,new Set(['relay','timed']));
  assert.deepEqual(unsupported,new Set(['quiet','minute','level','missing','unplaced','check']));
});

function read(seed,id) {
  return makeComparisonNight(seed)[0].checks.find(r=>r.id===id);
}

test('quantitative overlays follow only the opened paper and its printed transfer',()=>{
  const local=read(8,'outpost');
  assert.equal(registerPaper(local),null); // These are uncorrected local clock stamps.
  const worksheet=read(8,'clock'),corrected=registerPaper(worksheet);
  const bounds=worksheet.exhibit.rows.map(row=>{
    const center=parseFloat(row[2]),error=parseFloat(row[3].slice(1));
    return [center-error,center+error];
  });
  assert.deepEqual(corrected.marks.map(m=>[m.lo,m.hi]),bounds);
  for(const id of ['clock','outpost']) assert.equal(registerPaper(read(63,id)),null);
  assert.equal(registerPaper(read(55,'clock')),null);
  const relay=read(55,'outpost');
  assert.deepEqual(registerPaper(relay).marks.map(m=>m.lo),relay.exhibit.rows[0].slice(1).map(parseFloat));
  const gate=read(0,'outpost');
  assert.deepEqual(registerPaper(gate).marks.map(m=>[m.lo,m.hi]),gate.exhibit.plot[1].windows);
  assert.equal(registerPaper(read(11,'outpost')),null);
  assert.equal(registerPaper(read(38,'outpost')),null);
  const exposure=read(4,'clock');
  assert.deepEqual(registerPaper(exposure).marks.map(m=>[m.kind,m.lo,m.hi]),exposure.exhibit.plot.flatMap(
    lane=>lane.windows.map(pair=>[lane.name==='Open'?'window':'required',...pair])));
  assert.ok(registerPaper(read(8,'service')).marks.some(m=>m.hi<0));
});

test('new-edition families without an approved time transfer stay unplaced',()=>{
  const families=new Set();
  for(let seed=0;seed<12;seed++) {
    for(const slip of [...makeExtendedNight(seed),...makeReliefNight(seed)]) {
      if(!slip.extraDuty && !slip.relief) continue;
      families.add(slip.family);
      for(const reading of slip.checks) assert.equal(registerPaper(reading),null);
    }
  }
  assert.deepEqual(families,new Set(['clipped','stepped','ringing','paper','ring']));
});

test('zoom clips intervals at either edge and preserves a true offscreen stamp',()=>{
  assert.deepEqual(placeMark({lo:-4,hi:-4},0,100),{location:'before window'});
  assert.deepEqual(placeMark({lo:140,hi:150},10,110),{location:'after window'});
  assert.deepEqual(placeMark({lo:5,hi:35},10,110),{location:'partly in window',left:0,right:.25});
  assert.deepEqual(placeMark({lo:85,hi:115},10,110),{location:'partly in window',left:.75,right:1});
  assert.deepEqual(placeMark({lo:10,hi:10},10,110),{location:'in window',left:0,right:0});
  assert.deepEqual(placeMark({lo:110,hi:110},10,110),{location:'in window',left:1,right:1});
});
