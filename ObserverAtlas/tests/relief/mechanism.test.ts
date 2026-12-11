import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANETS } from '../../src/contracts.ts';
import { ORBITS,PAPER,PLATES,POSES,boxPoints,fitDistance,heightFor,wheelPose } from '../../src/relief/mechanism.ts';
import { Vector3 } from 'three';
import { orbit } from '../../src/sky/index.ts';
test('all eight pierced wheels remain stacked in heliocentric order with air between the paper',()=>{
  assert.equal(PLATES.length,8);
  for(const lift of [-1,0,.35,1,2]){
    assert.ok(heightFor(0,lift)>heightFor(7,lift));
    for(let i=1;i<8;i++)assert.ok(heightFor(i-1,lift)-heightFor(i,lift)>PAPER);
  }
  assert.equal(heightFor(0,-1),heightFor(0,0));assert.equal(heightFor(0,2),heightFor(0,1));
  for(let i=1;i<8;i++)assert.ok(ORBITS[i]>PLATES[i-1].rim);
});
test('the date changes the angular position and lift changes only the height',()=>{
  const axis=new Vector3(0,1,0);
  for(const body of PLANETS)for(const date of ['2022-10-30','2022-12-08','2023-01-12']){
    const angle=orbit(body,Date.parse(date+'T00:00:00Z')).lon;
    const p=wheelPose(body,angle,0),q=wheelPose(body,angle,1);
    assert.equal(p.rotation,q.rotation);assert.ok(q.height>=p.height);
    const arm=new Vector3(ORBITS[PLANETS.indexOf(body)],0,0).applyAxisAngle(axis,p.rotation);
    const measured=(Math.atan2(-arm.z,arm.x)*180/Math.PI+360)%360;
    assert.ok(Math.abs(measured-angle)<1e-10);
  }
});
test('camera fit increases distance for a narrower page and taller assembly',()=>{
  for(const dir of Object.values(POSES)){
    const low=boxPoints(-4,4,0,1,-3,3),high=boxPoints(-4,4,0,4,-3,3);
    const at=[0,.5,0] as const;
    const d=fitDistance(low,at,dir,1.8,34);
    assert.ok(d>0&&Number.isFinite(d));
    assert.ok(fitDistance(low,at,dir,.65,34)>=d);
    assert.ok(fitDistance(high,at,dir,1.8,34)>=d);
  }
});
