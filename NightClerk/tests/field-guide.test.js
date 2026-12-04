import assert from 'node:assert/strict';
import test from 'node:test';
import {routes,routeDiagram} from '../src/field-guide/routes.js';
import {WWV,exercises,leadingEdge,plotRange,pulseAt,signedMs,timingFeedback,wavePath,xAt} from '../src/field-guide/timing.js';

test('ordinary WWV trace obeys the NIST 40 ms timing window and five-cycle mark', ()=>{
  assert.equal(WWV.beforeMs+WWV.toneMs+WWV.afterMs,40);
  assert.equal(WWV.frequencyHz*WWV.toneMs/1000,5);
  for(const offset of [-4,0,6]) {
    for(const t of [-10,-.01,0,5,30]) assert.equal(pulseAt(offset+t,offset),0);
    for(let cycle=0;cycle<5;cycle++) {
      assert.ok(Math.abs(pulseAt(offset+cycle+.25,offset)-1)<1e-10);
      assert.ok(Math.abs(pulseAt(offset+cycle+.75,offset)+1)<1e-10);
    }
  }
});
test('every fictional timing error can be corrected exactly in the control range',()=>{
  for(const offset of exercises) {
    for(let adjustment=-12;adjustment<=12;adjustment++) {
      const remaining=leadingEdge(offset,adjustment);
      const answer=timingFeedback(offset,adjustment);
      assert.ok(remaining>=plotRange.min && remaining+WWV.toneMs<=plotRange.max);
      if(adjustment===-offset) assert.match(answer,/^Aligned\./);
      else assert.match(answer,new RegExp(Math.abs(remaining)+' ms '+(remaining<0?'early':'late')));
      assert.doesNotMatch(wavePath(100,remaining),/NaN|Infinity/);
    }
  }
  assert.equal(xAt(plotRange.min),plotRange.left);
  assert.equal(xAt(plotRange.max),plotRange.right);
  assert.equal(signedMs(-3),'−3 ms');
});
test('each route exposes its originating instrument and receiving record',()=>{
  assert.equal(new Set(routes.map(r=>r.id)).size,4);
  for(const r of routes) {
    const diagram=routeDiagram(r.id);
    assert.ok(diagram.includes(r.from)&&diagram.includes(r.to));
    assert.equal((diagram.match(/class="fg-route-hot"/g)||[]).length,1);
  }
});
