import assert from 'node:assert/strict';
import test from 'node:test';
import reference from '../sky/horizons.json' with {type:'json'};
import archive from '../../src/almanac/horizons.json' with {type:'json'};
import {AU_KM,compareVector,daily,dates,dayAtClock,fromVector,hours,nearestSample,reckon,signed,times} from '../../src/almanac/model.ts';
import {MAX_TIME,MIN_TIME,OPENING_TIME,PLANETS} from '../../src/contracts.ts';
import {astro} from '../../src/sky/index.ts';

test('The independent reference archive reaches the production sheet without a changed numerical value',()=>{
  assert.deepEqual(archive,reference);assert.equal(dates.length,13);
  assert.equal(times[nearestSample(OPENING_TIME)],OPENING_TIME);
});
test('The civil day keeps its UTC clock, leap date and date fences; printed right ascension wraps after rounding',()=>{
  const clock=Date.UTC(1900,0,1,23,15,17,123);
  assert.equal(dayAtClock('2024-02-29',clock),Date.UTC(2024,1,29,23,15,17,123));
  assert.equal(dayAtClock('2023-02-29',clock),null);assert.equal(dayAtClock('',clock),null);
  assert.equal(dayAtClock('2050-12-31',clock),MAX_TIME);
  assert.equal(hours(359.9999),'00h 00m');assert.equal(hours(359.9999,true),'00h 00m 00s');
  assert.equal(hours(15*(2+31/60+58/3600),true),'02h 31m 58s');assert.equal(hours(-15),'23h 00m');
  assert.equal(signed(-.00001,2),'0.00');assert.equal(signed(-.1,2),'−0.10');
});
test('Angular, radial and full three-dimensional vector discrepancies retain distinct units',()=>{
  const radial=compareVector({lon:0,lat:0,range:2},[1,0,0]);
  assert.equal(radial.angle,0);assert.equal(radial.rangeKm,AU_KM);assert.equal(radial.offsetKm,AU_KM);
  const reverse=compareVector({lon:90,lat:0,range:1},[2,0,0]);
  assert.equal(reverse.angle,90*3600);assert.equal(reverse.rangeKm,-AU_KM);
  assert.ok(Math.abs(reverse.offsetKm/AU_KM-Math.sqrt(5))<1e-12);
  const exact=fromVector([.2,-.5,.8]);
  assert.ok(compareVector(exact,[.2,-.5,.8]).offsetKm<1e-6);
});
test('All eight daily rows preserve the atlas drift convention and endpoints',()=>{
  const sampled:number[]=[];
  const guarded={...astro,sight:(...args:Parameters<typeof astro.sight>)=>{sampled.push(args[1]);return astro.sight(...args)}};
  for(const t of [MIN_TIME,OPENING_TIME,MAX_TIME])for(const p of PLANETS){
    const row=daily(guarded,p,t);assert.ok(row.orbit.radius>0);assert.equal(row.sight===null,p==='Earth');assert.equal(row.drift===null,p==='Earth');
  }
  assert.ok(Math.min(...sampled)>=MIN_TIME);assert.ok(Math.max(...sampled)<=MAX_TIME);
  assert.ok(daily(astro,'Mars',OPENING_TIME).drift!<0);assert.ok(daily(astro,'Mars',Date.UTC(2023,2,1)).drift!>0);
});
test('All 104 solar and 91 Earth readings reproduce the fixture and full vector offset from direct Cartesian subtraction',()=>{
  const rad=Math.PI/180;let solar=0,sky=0;
  for(const planet of PLANETS)for(let i=0;i<dates.length;i++){
    const bench=reckon(astro,planet,i),record=reference.bodies[planet];
    const check=(v:typeof bench.orbit,vec:number[])=>{
      const {lon,lat,range}=v.model;
      const expected=Math.hypot(range*Math.cos(lat*rad)*Math.cos(lon*rad)-vec[0],range*Math.cos(lat*rad)*Math.sin(lon*rad)-vec[1],range*Math.sin(lat*rad)-vec[2])*AU_KM;
      assert.ok(Math.abs(expected-v.offsetKm)<.00001);
      assert.ok(Math.abs(v.rangeKm/v.ref.range/AU_KM)<.001);
    };
    check(bench.orbit,record.orbit[i]);assert.ok(bench.orbit.angle<60);solar++;
    if('sight' in record){
      assert.ok(bench.sight&&bench.light);check(bench.sight,record.sight[i]);assert.ok(bench.sight.angle<90);assert.ok(Math.abs(bench.light.points)<.1);sky++;
    }else{assert.equal(bench.sight,null);assert.equal(bench.light,null)}
  }
  assert.equal(solar,104);assert.equal(sky,91);
});
