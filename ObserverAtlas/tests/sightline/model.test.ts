import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, MIN_TIME, MAX_TIME } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { FIRST_MARS,LAST_MARS,bearingChange,comparison,fromAtlas,observations,projection,scaleBar,scene,sighting,withCivilDay } from '../../src/sightline/model.ts';
import jpl from '../sky/horizons.json' with {type:'json'};

function original(body:'Earth'|'Mars',day:string) {
  const [x,y,z]=jpl.bodies[body].orbit[jpl.dates.indexOf(day)];
  return {x,y,z};
}

test('geometric compass bearings and pinned Earth reproduce the JPL vector triangle',()=>{
  const first=scene(astro,'Mars',FIRST_MARS),last=scene(astro,'Mars',LAST_MARS);
  const from={earth:original('Earth','2022-10-30'),target:original('Mars','2022-10-30')};
  const to={earth:original('Earth','2022-12-08'),target:original('Mars','2022-12-08')};
  for (const pin of [false,true]){
    const observed=comparison(first,last,pin),reference=comparison(from,to,pin);
    assert.ok(Math.abs(observed.change!-reference.change!)<.02);
    assert.ok(Math.abs(observed.second.range-reference.second.range)<.0003);
    assert.equal(observed.change!>0,pin);
  }
  assert.ok(Math.abs(comparison(from,to,false).change!+9.4273162)<1e-6);
  assert.ok(Math.abs(comparison(from,to,true).change!-29.8092556)<1e-6);
});
test('bearing wraps through zero, both axes share a length and pinning cannot move the first sight',()=>{
  assert.equal(bearingChange(359,1),2); assert.equal(bearingChange(1,359),-2);
  const first=scene(astro,'Mars',FIRST_MARS);
  assert.equal(comparison(first,first,true).change,0);
  const frame=projection([first.earth,first.target],480,300,40);
  const x=frame.project({x:1,y:0}),y=frame.project({x:0,y:1}),origin=frame.origin;
  assert.ok(Math.abs((x.x-origin.x)-(origin.y-y.y))<1e-12);
  assert.ok(scaleBar(frame.scale,90)*frame.scale<=90);
  assert.equal(sighting({x:0,y:0,z:0},{x:0,y:0,z:1}).bearing,null);
  assert.equal(bearingChange(null,12),null);
});
test('subday pins survive date edits, leap day, endpoints and near inferior conjunction',()=>{
  const t=Date.UTC(2022,9,30,13,19,13,125);
  assert.equal(withCivilDay(t,'2024-02-29'),Date.UTC(2024,1,29,13,19,13,125));
  assert.equal(withCivilDay(t,'2023-02-29'),null);
  assert.equal(withCivilDay(t,'2050-12-31'),MAX_TIME);
  assert.equal(fromAtlas(t).end,t);
  for(const time of [MIN_TIME,MAX_TIME]) {const p=fromAtlas(time);assert.ok(p.start>=MIN_TIME&&p.end<=MAX_TIME&&p.start<p.end)}
  const venus=scene(astro,'Venus',Date.UTC(2012,5,6));
  assert.ok(sighting(venus.earth,venus.target).range>.28 && sighting(venus.earth,venus.target).range<.30);
});
test('real travel arcs contain both endpoints and limit long-baseline work',()=>{
  const p={start:FIRST_MARS,end:LAST_MARS};
  const short=observations(astro,'Mars',p),long=observations(astro,'Mercury',{start:MIN_TIME,end:MAX_TIME});
  assert.equal(short.continuous,true);assert.equal(short.arcs[0].length,(LAST_MARS-FIRST_MARS)/DAY+1);
  assert.deepEqual(short.arcs[0].at(-1),scene(astro,'Mars',LAST_MARS));
  assert.equal(long.continuous,false);assert.equal(long.arcs.length,2);
  assert.ok(long.arcs.every(arc=>arc.length===13));
});
