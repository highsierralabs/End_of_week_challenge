import assert from 'node:assert/strict';
import test from 'node:test';
import {makeReliefNight,reliefReply} from '../src/relief/relief.js';
import {makeComparisonNight} from '../src/comparison/comparison.js';

// Work only from the visitor's four printed tables. The ring decoder physically
// deals the final lap into address slots; the generation code uses a congruence.
function readPaper([ruler,timer,card,trials]) {
  const limit=trials[0][3];
  const good=trials.map(([,target,wheel])=>Math.abs(target-wheel)<=limit);
  const commanded=timer.map(([,start,end],i)=>card[i][2]*(end-start)/1000);
  const measured=ruler.slice(1).map(([,position],i)=>position-ruler[i][1]);
  const errors=measured.map((advance,i)=>advance-commanded[i]);
  const active=card.every(row=>row[1]==='Chart capstan');
  const explained=active&&errors.every(error=>Math.abs(error)<=limit);
  return {answer:good.every(Boolean)&&explained?'file':good.some(Boolean)?'watch':'wake',errors,good,commanded,measured};
}

function readRing([pulls,counter,slots,trials]) {
  const last=counter[0][1], size=counter[1][1];
  const memory=new Array(size);
  for(let serial=last-size+1;serial<=last;serial++) memory[serial%size]=serial;
  const same=slots.map(([pull,slot,stored],i)=>{
    assert.equal(pull,pulls[i][0]);
    assert.equal(slot,pulls[i][2]%size);
    return memory[slot]===stored;
  });
  const healthy=trials.map(([,written,address,read])=>{
    assert.equal(address,written%size);
    return written===read;
  });
  const answer=healthy.every(Boolean)&&same.every(Boolean)?'file':healthy.some(Boolean)?'watch':'wake';
  return {answer,healthy,last,size};
}

const tables=slip=>slip.checks.map(c=>c.exhibit.rows);
const afterDusk=time=>{const [h,m]=time.split(':').map(Number);return (h*60+m+240)%1440;};

test('issued papers reproduce 1,200 new calls across 600 nights, with all three calls on both instruments',()=>{
  const outcomes=new Set(),edgeChecks=new Set(),placements=new Set();
  for(let seed=0;seed<600;seed++) {
    const night=makeReliefNight(seed),legacy=makeComparisonNight(seed);
    assert.equal(night.length,5);
    assert.equal(new Set(night.map(s=>s.family)).size,5);
    assert.equal(new Set(night.map(s=>s.id)).size,5);
    assert.equal(night.filter(s=>s.relief).length,2);
    placements.add(night.findIndex(s=>s.family==='paper')+'/'+night.findIndex(s=>s.family==='ring'));
    assert.deepEqual(night.map(s=>s.id),legacy.map(s=>s.id));
    assert.deepEqual(night.map(s=>s.time),legacy.map(s=>s.time));
    for(let i=0;i<5;i++) {
      const slip=night[i];
      if(i) assert.ok(afterDusk(slip.time)>afterDusk(night[i-1].time));
      if(!slip.relief) {
        assert.deepEqual(slip,legacy[i]); // Same 600 original seeds covered by the independent C- worksheet tests.
        continue;
      }
      assert.deepEqual(slip.checks.map(c=>c.id),['outpost','clock','service','health']);
      assert.equal(slip.checks[3].exhibit.receipt,legacy[i].checks[3].exhibit.receipt);
      for(const check of slip.checks) {
        assert.ok(check.result && check.label && check.instrument && check.value && check.exhibit.title);
        for(const row of check.exhibit.rows)assert.equal(row.length,check.exhibit.columns.length);
      }
      const printed=tables(slip);
      if(slip.family==='paper') {
        const {answer,errors,good}=readPaper(printed);
        assert.equal(answer,slip.expected);
        if(errors.some(e=>Math.abs(e)===1)&&answer==='file')edgeChecks.add('inclusive');
        if(errors[0]!==0&&errors[0]===-errors[1]&&Math.abs(errors[0])>1&&answer==='watch')edgeChecks.add('cancelled travel error');
        if(good[0]!==good[1]&&answer==='watch')edgeChecks.add('mixed transport repeats');
      } else {
        const {answer,last,size,healthy}=readRing(printed);
        assert.equal(answer,slip.expected);
        if(healthy[0]!==healthy[1]&&answer==='watch')edgeChecks.add('mixed ring repeats');
        if(answer==='file'&&printed[0].some(row=>row[2]===last-size+1))edgeChecks.add('oldest retained');
        if(answer==='file'&&printed[0].some(row=>row[2]===last-size))edgeChecks.add('last displaced');
      }
      outcomes.add(slip.family+'/'+slip.expected);
      for(const call of ['watch','wake','file']) assert.ok(reliefReply(slip,call).note.includes(slip.handoverObservation));
      assert.equal(new Set(['watch','wake','file'].map(call=>reliefReply(slip,call).note)).size,3);
    }
  }
  assert.equal(outcomes.size,6);
  assert.equal(placements.size,20);
  assert.deepEqual(edgeChecks,new Set(['inclusive','cancelled travel error','mixed transport repeats','mixed ring repeats','oldest retained','last displaced']));
});

test('paired recorder samples reproduce actual ruler punches, requested tags, returned tags and accurate times',()=>{
  for(let seed=0;seed<200;seed++) {
    const night=makeReliefNight(seed);
    const paper=night.find(s=>s.family==='paper'), ring=night.find(s=>s.family==='ring');
    const printed=tables(paper);
    const {commanded,measured}=readPaper(printed);
    for(const [i,distances] of [commanded,measured].entries()) {
      const values=paper.channels[i].samples, interval=paper.durationMs/(values.length-1);
      let total=0;
      for(let j=0;j<2;j++) {
        assert.ok(Math.abs(values[printed[1][j][1]/interval]*64-total)<1e-9);
        total+=distances[j];
        assert.ok(Math.abs(values[printed[1][j][2]/interval]*64-total)<1e-9);
      }
    }
    const [pulls,counter,slots]=tables(ring);
    const newest=counter[0][1], capacity=counter[1][1], zero=newest-2*capacity-2, scale=2*capacity+4;
    for(const [i,pull] of pulls.entries()){
      const frame=pull[1]/4;
      assert.equal(ring.channels[0].samples[frame-1],0);
      for(const [lane,serial] of [[0,pull[2]],[1,slots[i][2]]]) {
        const level=ring.channels[lane].samples[frame];
        assert.equal(Math.round(level*scale+zero),serial);
        assert.equal(Math.round(Number(level.toFixed(3))*scale+zero),serial);
      }
      assert.ok(ring.channels[0].samples[frame+1]>0);
    }
    for(const slip of [ring,paper]) for(const {samples} of slip.channels) {
      assert.ok(samples.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
    }
  }
});

test('boundary seeds, stable return labels and independent generation',()=>{
  for(const seed of [0,1,0x80000000,0xffffffff,41207]) {
    const first=makeReliefNight(seed);
    assert.deepEqual(first,makeReliefNight(seed));
    first[0].channels[0].samples[0]=10;
    assert.notEqual(makeReliefNight(seed)[0].channels[0].samples[0],10);
    for(const original of makeComparisonNight(seed)) assert.equal(reliefReply(original,'watch'),null);
    assert.equal(reliefReply(first.find(s=>s.relief),'unknown'),null);
  }
  for(const seed of [-1,2**32,NaN,1.5,'10']) assert.throws(()=>makeReliefNight(seed),RangeError);
});
