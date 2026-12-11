import test from 'node:test';
import assert from 'node:assert/strict';
import { closestTrackTime, discAt, encounters, eventMarks, orbitFrame, stateOfDisc } from '../../src/transit/model.ts';

import { almanac } from '../../src/transit/almanac.ts';
for(const id of ['venus2012','mercury2019'] as const)test(id+' agrees with the published USNO geocentric table',t=>{
  const event=encounters[id],ref=almanac[id],marks=eventMarks(event);
  assert.deepEqual(marks.map(m=>m.id),['I','II','mid','III','IV']);
  const residuals=marks.map((m,i)=>(m.time-Date.parse(ref.phases[i]))/1000);
  t.diagnostic('Seconds after almanac at I, II, centre, III and IV: '+residuals.map(n=>n.toFixed(2)).join(', '));
  assert.ok(residuals.every(v=>Math.abs(v)<20));
  const d=discAt(event,marks[2].time);
  t.diagnostic('Closest approach '+d.separation.toFixed(3)+' arcsec');
  assert.ok(Math.abs(d.separation-ref.offset)<1);
  const entering=discAt(event,marks[0].time);
  const pa=(Math.atan2(entering.east,entering.north)*180/Math.PI+360)%360;
  assert.ok(Math.abs(pa-ref.ingressAngle)<.15);
  for(const i of [0,1,3,4]){
    const sample=discAt(event,marks[i].time),limit=i===0||i===4?sample.sun+sample.planet:sample.sun-sample.planet;
    assert.ok(Math.abs(sample.separation-limit)<.001);
    assert.ok(marks[i].time>=(i===0?event.first:marks[i-1].time));
  }
  const phases=[
    ['Outside the Sun','Crossing the limb'],['Crossing the limb','Inside the solar disc'],
    ['Inside the solar disc','Crossing the limb'],['Crossing the limb','Outside the Sun']
  ];
  for(const [index,mark] of [marks[0],marks[1],marks[3],marks[4]].entries()){
    assert.deepEqual([stateOfDisc(discAt(event,mark.time-1000)),stateOfDisc(discAt(event,mark.time+1000))],phases[index]);
  }
});
test('Venus in March 2025 misses to the north over its entire four-day approach',()=>{
  const event=encounters.venus2025,marks=eventMarks(event);
  assert.equal(marks.length,1);const d=discAt(event,marks[0].time);
  assert.ok(d.north>0);assert.ok(d.separation/d.sun>30&&d.separation/d.sun<33);
  for(const row of event.rows)assert.ok(Math.hypot(row[0],row[1])>row[2]+row[3]);
  assert.equal(stateOfDisc(d),'Outside the Sun');
});
test('clicking the plotted path inverts its dated projection, including both endpoints',()=>{
  for(const event of Object.values(encounters))for(const f of [0,.012,.5,.93,1]){
    const time=event.first+(event.last-event.first)*f,sample=discAt(event,time);
    assert.ok(Math.abs(closestTrackTime(event,sample.east,sample.north)-time)<1);
  }
});
test('reference-plane rotation preserves heliocentric length and skyward latitude sign',()=>{
  const p=orbitFrame({body:'Mercury',lat:-3,lon:84.5,radius:.4},14);
  assert.ok(Math.abs(Math.hypot(...p)-.4)<1e-12);assert.ok(p[2]<0);
});
