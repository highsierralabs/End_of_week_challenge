import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight} from '../src/cases.js';
import {makeExtendedNight,extendedStoryKeys,extraAlternates,extraLead,extraReply} from '../src/extra-duty/extra-duty.js';

const rulings=['file','watch','wake'];
const papers=slip=>slip.checks.map(check=>check.exhibit.rows);
const at=(slip,channel,t)=>slip.channels[channel].samples[t/4];

// Apply the station's publicly issued instructions to the paper rows alone.
// Only the test assertion below gets the handover, key or generated waveform.
function readClipped([_out,stamps,service,trial]){
  if(trial.every(([input,n,s])=>Math.abs(n-input)>.02 && Math.abs(s-input)>.02)) return 'wake';
  const lamps=service.filter(row=>row[2]==='Both hut pickups');
  if(lamps.length===2 && lamps.every((row,i)=>Math.abs(row[1]-stamps[i][1])<=8)) return 'file';
  return 'watch';
}
function readStepped([out,stamps,service]){
  const cam=service.filter(row=>row[2]==='Both live zero inputs');
  if(cam.length===3 && cam.every((row,i)=>Math.abs(row[1]-stamps[i][1])<=8)) return 'file';
  if(out.length===3 && out.every((row,i)=>row[2]===stamps[i][2] && Math.abs(row[1]-stamps[i][1])+4<=8)) return 'wake';
  return 'watch';
}
function readRinging([_out,stamps,service,trial]){
  if(trial.every(([,delay,departure,limit])=>delay===160 && departure>limit)) return 'wake';
  const [[route,contact,first,period]]=service;
  if(route==='Against shared mounting plate' && contact<first && first===stamps[0][1] &&
    stamps.slice(1).every((row,i)=>row[1]-stamps[i][1]===period)) return 'file';
  return 'watch';
}
const solve={clipped:readClipped,stepped:readStepped,ringing:readRinging};

test('640 expanded duty nights retain their old slots and issue nine independently resolvable stories',t=>{
  const sizes=new Set(),seen=new Set(),positions=new Set(),allKeys=new Set();
  let expanded=0,original=0;
  for(let seed=0;seed<640;seed++){
    const night=makeExtendedNight(seed),legacy=makeNight(seed);
    assert.deepEqual(extendedStoryKeys(seed),night.map(s=>s.storyKey));
    assert.deepEqual(night.map(s=>s.time),legacy.map(s=>s.time));
    assert.equal(new Set(night.map(s=>s.family)).size,5);
    assert.ok(new Set(night.map(s=>s.expected)).size>=2);
    sizes.add(night.filter(s=>s.extraDuty).length);
    for(const [slot,slip] of night.entries()){
      allKeys.add(slip.storyKey);
      if(!slip.extraDuty){original++;assert.deepEqual(slip,legacy[slot]);continue;}
      expanded++;
      assert.equal(slip.id,legacy[slot].id);
      assert.equal(slip.comparison,undefined);
      assert.deepEqual(slip.checks.map(c=>c.id),['outpost','clock','service','health']);
      for(const check of slip.checks){
        assert.ok(check.value && check.result && check.exhibit.title);
        for(const row of check.exhibit.rows) assert.equal(row.length,check.exhibit.columns.length);
      }
      assert.equal(solve[slip.family](papers(slip)),slip.expected);
      assert.ok(slip.checks[3].exhibit.receipt.includes('Drawer '+(slot%2?'B':'A')+' stored and replayed three fresh input marks'));
      seen.add(slip.storyKey+'/'+slip.expected);
      positions.add(slip.family+'/'+slot);
    }
  }
  assert.deepEqual([...sizes].sort(),[0,1,2,3]);
  assert.equal(seen.size,9);assert.equal(positions.size,15);assert.equal(allKeys.size,27);
  t.diagnostic(expanded+' new issues and '+original+' unchanged legacy issues.');
});

test('printed centers, levels, directions and positive crests agree with actual samples in both channels',()=>{
  for(let seed=0;seed<180;seed++){
    for(const slip of makeExtendedNight(seed).filter(s=>s.extraDuty)){
      const [out,clock,service]=papers(slip);
      for(const [i,channel] of slip.channels.entries()){
        assert.equal(channel.samples.length,301);
        assert.ok(channel.samples.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
        if(slip.family==='clipped'){
          for(const [,t] of clock){
            const top=i ? .74 : .82;
            let lo=t,hi=t;
            while(at(slip,i,lo-4)===top) lo-=4;
            while(at(slip,i,hi+4)===top) hi+=4;
            assert.ok(hi-lo>=16);
            assert.equal((hi+lo)/2,t);
            assert.ok(at(slip,i,lo-4)<top && at(slip,i,hi+4)<top);
          }
        }else if(slip.family==='stepped'){
          const base=i ? .14 : .18, levels=i?[.28,.42,base]:[.36,.52,base];
          assert.equal(at(slip,i,0),base);
          for(const [n,[,t,direction]] of clock.entries()){
            assert.equal(at(slip,i,t),levels[n]);
            assert.equal(at(slip,i,t)>at(slip,i,t-4)?'Up':'Down',direction);
            if(service[n]?.[2]==='Both live zero inputs') assert.equal(Number(service[n][3].split(' / ')[i]),at(slip,i,t));
          }
          if(out.length===3)for(const [j,row] of out.entries())assert.equal(Math.abs(row[1]-clock[j][1])+4,8);
        }else{
          const base=i ? .42 : .48;
          let last=Infinity;
          for(const [,t] of clock){
            const y=at(slip,i,t);
            assert.ok(y>at(slip,i,t-4) && y>at(slip,i,t+4));
            assert.ok(y>base && y<last);
            last=y;
          }
          if(service[0][0]==='Against shared mounting plate')assert.equal(at(slip,i,service[0][1]),base);
          if(out[0][2]>0)assert.equal(out[0][1]-clock[0][1],2*(clock[1][1]-clock[0][1]));
        }
      }
    }
  }
});

test('for all nine histories both siblings reuse the capture, change the lead reading and supply a distinct letter for every decision',()=>{
  const titles=new Set(),letters=new Set(),keys=new Set();
  for(let seed=0;seed<120;seed++){
    for(const slip of makeExtendedNight(seed).filter(s=>s.extraDuty)){
      if(keys.has(slip.storyKey))continue;
      keys.add(slip.storyKey);titles.add(slip.title);
      const variants=extraAlternates(slip);
      assert.equal(variants.length,2);
      assert.equal(new Set([slip,...variants].map(s=>s.expected)).size,3);
      for(const sibling of variants){
        for(const field of ['id','time','family','title','entry','traceNote','durationMs','channels','extraCapture'])assert.equal(sibling[field],slip[field]);
        assert.notEqual(sibling.checks,slip.checks);
        const lead=extraLead(sibling);
        assert.notEqual(lead.value,slip.checks.find(c=>c.id===lead.id).value);
        assert.equal(solve[sibling.family](papers(sibling)),sibling.expected);
        assert.equal(sibling.checks[3].exhibit.receipt,slip.checks[3].exhibit.receipt);
      }
      for(const call of rulings){
        const letter=extraReply(slip,call);
        assert.ok(letter.author && letter.note);
        assert.deepEqual(extraReply(slip,call),letter);
        letters.add(letter.note);
      }
    }
  }
  assert.equal(keys.size,9);assert.equal(titles.size,3);assert.equal(letters.size,27);
});

test('unsigned seed boundaries remain reproducible; ordinary cases have no additional reply or lead',()=>{
  for(const seed of [0,41207,0x80000000,0xffffffff])assert.deepEqual(makeExtendedNight(seed),makeExtendedNight(seed));
  for(const seed of [-1,2**32,1.2,NaN,'1']){
    assert.throws(()=>extendedStoryKeys(seed),RangeError);
    assert.throws(()=>makeExtendedNight(seed),RangeError);
  }
  const legacy=makeNight(0)[0];
  assert.deepEqual(extraAlternates(legacy),[]);assert.equal(extraLead(legacy),null);assert.equal(extraReply(legacy,'watch'),null);
  const added=makeExtendedNight(0).find(s=>s.extraDuty);
  assert.equal(extraReply(added,'something else'),null);
});
