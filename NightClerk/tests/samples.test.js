import assert from 'node:assert/strict';
import test from 'node:test';
import {makeNight} from '../src/cases.js';
import {makeComparisonNight} from '../src/comparison/comparison.js';
import {makeReliefNight} from '../src/relief/relief.js';
import {amplitudeAt,referenceInterval} from '../src/recorder.js';
import {sampleCsv,sampleLink} from '../src/samples/csv.js';

function rows(slip) {
  const [header,...data]=sampleCsv(slip).trimEnd().split('\n');
  assert.equal(header,'channel,sample_index,sample_count,capture_duration_ms,relative_time_ms,normalized_amplitude');
  return data.map(line=>{
    const [channel,...numbers]=line.split(',');
    assert.equal(numbers.length,5);
    return [channel,...numbers.map(Number)];
  });
}

test('each CSV value recovers the native channel sample, index, time base and endpoints',()=>{
  const odd={durationMs:1.7,channels:[{samples:[0.35]},{samples:[-0,Number.MIN_VALUE,1/3,0.3,0.30000000000000004,1,0.7]}]};
  const empty={durationMs:10,channels:[{samples:[]},{samples:[1]}]};
  for(const slip of [odd,empty,...makeNight(41207),...makeComparisonNight(41207),...makeReliefNight(41207)]) {
    const all=rows(slip);
    assert.equal(all.length,slip.channels.reduce((n,channel)=>n+channel.samples.length,0));
    for(const [i,channel] of slip.channels.entries()) {
      const lane=all.filter(row=>row[0]===['A','B'][i]);
      assert.equal(lane.length,channel.samples.length);
      lane.forEach(([,index,count,duration,time,value],j)=>{
        assert.equal(index,j);
        assert.equal(count,channel.samples.length);
        assert.equal(duration,slip.durationMs);
        assert.equal(time,count===1?0:(j/(count-1))*slip.durationMs);
        assert.equal(value,channel.samples[j]);
      });
      if(lane.length) assert.equal(lane[0][4],0);
      if(lane.length>1) assert.equal(lane.at(-1)[4],slip.durationMs);
    }
  }
});

test('unequal native grids reconstruct the interpolated probe and reversed pinned interval',()=>{
  const slip={durationMs:12,channels:[{samples:[0,.25,.5,.75,1]},{samples:[.2,.8]}]};
  const data=rows(slip);
  const a=data.filter(row=>row[0]==='A');
  const b=data.filter(row=>row[0]==='B');
  const time=a[1][4];
  const delta=time-a[3][4];
  const bValue=b[0][5]+(b[1][5]-b[0][5])*(time-b[0][4])/(b[1][4]-b[0][4]);
  assert.equal(time,3);
  assert.equal(delta,-6);
  assert.equal(referenceInterval(3,1,4,12,{start:0,end:1}).deltaMs,delta);
  assert.equal(amplitudeAt(slip.channels[0].samples,time/12),a[1][5]);
  assert.equal(amplitudeAt(slip.channels[1].samples,time/12),bValue);
});

test('capture filename uses public night and local event time; the payload uses only native data',()=>{
  const slip={...makeNight(41207)[0],time:'20:12',title:'PRIVATE',storyKey:'ANSWER',expected:'wake',
    opened:['future-event'],note:'secret-note',finding:'hidden-result'};
  const csv=sampleCsv(slip);
  for(const code of ['0000VSN','C-0000VSN','C2-0000VSN']) {
    const markup=sampleLink(slip,code);
    assert.ok(markup.includes('download="sable-ridge-synthetic-'+code+'-2012.csv"'));
    assert.equal(decodeURIComponent(markup.match(/charset=utf-8,([^"]+)/)[1]),csv);
    assert.doesNotMatch(markup,/PRIVATE|ANSWER|future-event|secret-note|hidden-result|wake/);
  }
  const malformed=sampleLink({...slip,time:'secret-note'},'future-event');
  assert.match(malformed,/download="sable-ridge-synthetic-capture\.csv"/);
  assert.doesNotMatch(malformed,/secret-note|future-event/);
});
