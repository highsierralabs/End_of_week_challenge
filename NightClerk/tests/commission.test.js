import test from 'node:test';
import assert from 'node:assert/strict';
import {instruments,measure} from '../src/commission/bench.js';

test('time base matches a nine-point analytical fixture and a between-sample probe',()=>{
  const baseline=measure('time','nominal');
  assert.deepEqual(baseline.rows.map(row=>row.observed),['50 ms','100 ms','0.500','200 ms']);
  assert.ok(baseline.rows.every(row=>row.match));
  assert.deepEqual(measure('time','long').rows.map(row=>row.observed),['55 ms','110 ms','0.418','220 ms']);
  assert.deepEqual(measure('time','short').rows.map(row=>row.observed),['45 ms','90 ms','0.600','180 ms']);
});

test('the gain acceptance band is inclusive and two attenuated returns fail',()=>{
  assert.deepEqual(measure('gain','nominal').rows.map(row=>row.observed),['20 counts','40 counts','×2','Accepted']);
  const edge=measure('gain','edge');
  assert.deepEqual(edge.rows.map(row=>row.observed),['20 counts','42 counts','×2.1','Accepted']);
  assert.ok(edge.rows.every(row=>row.match));
  const low=measure('gain','loss');
  assert.deepEqual(low.rows.map(row=>row.observed),['20 counts','34 counts','×1.7','Outside band']);
  assert.deepEqual(low.rows.map(row=>row.match),[true,false,false,false]);
});

test('identical-looking prints may be relayed or lack full coverage; absent paper draws no line',()=>{
  const nominal=measure('source','nominal');
  assert.deepEqual(nominal.rows.map(row=>row.observed),['Juniper pickup','2','2 of 2','Supported']);
  const relay=measure('source','relay');
  assert.equal(relay.lanes[1].path,nominal.lanes[1].path);
  assert.deepEqual(relay.rows.map(row=>row.observed),['Hut relay','2','2 of 2','Unresolved']);
  const clip=measure('source','clip');
  assert.equal(clip.lanes[1].path,nominal.lanes[1].path);
  assert.deepEqual(clip.rows.map(row=>row.observed),['Juniper pickup','2','1 of 2','Unresolved']);
  const missing=measure('source','missing');
  assert.equal(missing.lanes[1].path,null);
  assert.deepEqual(missing.rows.map(row=>row.observed),['No reel','No record','2 of 2','Unresolved']);
});

test('every bench condition has a bounded plot and explicitly labeled quantities',()=>{
  let settings=0;
  for(const instrument of instruments) {
    for(const [key] of instrument.settings) {
      const result=measure(instrument.id,key);
      assert.equal(result.rows.length,({ring:5,offset:2,counter:3})[instrument.id]??4);
      if('lanes' in result) {
        for(const lane of result.lanes){
          assert.ok(lane.span>0 && lane.span<=result.maxMs);
          if(lane.path) assert.doesNotMatch(lane.path,/NaN|Infinity/);
        }
      }
      assert.ok(result.rows.every(row=>row.label&&row.target&&row.observed));
      settings++;
    }
  }
  assert.equal(settings,32);
  assert.throws(()=>measure('time','unknown'));
  assert.throws(()=>measure('constructor','nominal'));
});
