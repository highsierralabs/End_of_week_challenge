import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME, PLANETS } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import {
  angleDifference, chartWindow, findStation, longitudeRate, nearestTime, projectTrail, sampleTrail, wrapAngle
} from '../../src/chart/model.ts';

const rect={x:30,y:22,width:284,height:157};
test('the dated plate unwraps a midnight right-ascension crossing and keeps east left',()=>{
  const start=Date.UTC(2000,0,1),end=start+10*DAY;
  const trail=sampleTrail(time=>({ra:wrapAngle(356+(time-start)/DAY),dec:3,lon:1}),start,end);
  assert.equal(trail.samples[0].ra,356);
  assert.equal(trail.samples.at(-1)!.ra,366);
  const view=projectTrail(trail,rect);
  assert.ok(view.project(1,3).x<view.project(359,3).x);
  assert.ok(view.project(1,3).y>view.project(1,4).y);
  assert.ok(trail.samples.every(s=>view.contains(view.project(s.ra,s.dec))));
  assert.equal(angleDifference(359,1),-2);
});
test('window stays fixed between block boundaries and fits within the supported ephemeris',()=>{
  for (const planet of PLANETS){
    const a=chartWindow(planet,MIN_TIME), b=chartWindow(planet,MAX_TIME);
    assert.equal(a.start,MIN_TIME);assert.equal(b.end,MAX_TIME);
    assert.ok(a.end-a.start===b.end-b.start);
    assert.deepEqual(chartWindow(planet,OPENING_TIME),chartWindow(planet,OPENING_TIME+60000));
  }
});
test('station search finds the two reversals flanking the Mars 2022 opposition',()=>{
  const read=(t:number)=>astro.sight('Mars',t)!;
  const {start,end}=chartWindow('Mars',OPENING_TIME);
  const trail=sampleTrail(read,start,end);
  assert.equal(trail.stations.length,2);
  const [a,b]=trail.stations;
  assert.equal(a.after,'retrograde');assert.equal(b.after,'direct');
  assert.ok(a.time<OPENING_TIME && OPENING_TIME<b.time);
  assert.ok(longitudeRate(read,a.time-DAY)>0 && longitudeRate(read,a.time+DAY)<0);
  assert.ok(longitudeRate(read,b.time-DAY)<0 && longitudeRate(read,b.time+DAY)>0);
  const back=findStation(read,OPENING_TIME,-1)!, next=findStation(read,OPENING_TIME,1)!;
  assert.ok(Math.abs(back.time-a.time)<10*60000);assert.ok(Math.abs(next.time-b.time)<10*60000);
  assert.ok(findStation(read,back.time,1)!.time>back.time+60*DAY);
});
test('longitudes that cross zero retain a direct derivative',()=>{
  const read=(time:number)=>{
    const v=wrapAngle(359+(time-OPENING_TIME)/DAY);
    return {lon:v,ra:v,dec:0};
  };
  const span=chartWindow('Venus',OPENING_TIME);
  assert.equal(sampleTrail(read,span.start,span.end).stations.length,0);
  assert.equal(findStation(read,OPENING_TIME,1),null);
  assert.equal(findStation(read,MIN_TIME,-1),null);
  assert.equal(findStation(read,MAX_TIME,1),null);
  assert.ok(longitudeRate(read,OPENING_TIME+DAY)>.99);
});
test('intervals at the atlas ends never sample past a date bound',()=>{
  function read(time:number) {
    assert.ok(time>=MIN_TIME && time<=MAX_TIME);
    const ra=wrapAngle((time-MIN_TIME)/DAY);
    return {ra,dec:0,lon:ra};
  }
  findStation(read,MAX_TIME-2*DAY,1);
  findStation(read,MIN_TIME+2*DAY,-1);
});
test('picking the line interpolates the closest dated segment',()=>{
  const points=[{x:0,y:0,time:0},{x:4,y:0,time:40},{x:4,y:6,time:100}];
  assert.deepEqual(nearestTime(points,{x:5,y:3}),{distance:1,time:70});
  assert.deepEqual(nearestTime(points,{x:-1,y:0}),{distance:1,time:0});
});
test('every opening trail fits a narrow and a wide plate',()=>{
  for(const planet of PLANETS.filter(p=>p!=='Earth')) {
    const span=chartWindow(planet,OPENING_TIME);
    const trail=sampleTrail(t=>astro.sight(planet,t)!,span.start,span.end);
    for(const rect of [{x:25,y:22,width:170,height:115},{x:31,y:22,width:800,height:300}]) {
      const p=projectTrail(trail,rect);
      assert.ok(trail.samples.every(s=>p.contains(p.project(s.ra,s.dec))),planet);
    }
  }
});
