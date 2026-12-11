import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { fieldFor, greatCircle, motionReading, sampleTrail, separationDegrees } from '../../src/chart/model.ts';

test('one field holds the complete Mars passage through both stations and inclusive ruler ends',()=>{
  const initial=fieldFor('Mars',OPENING_TIME);
  for(let t=initial.start;t<=initial.end;t+=DAY/4)assert.equal(fieldFor('Mars',t,initial),initial);
  const next=fieldFor('Mars',initial.end+1,initial);
  assert.notEqual(next,initial);assert.ok(next.start<initial.end && next.end>initial.end);
  assert.notEqual(fieldFor('Venus',OPENING_TIME,initial),initial);
  assert.equal(fieldFor('Neptune',MIN_TIME).start,MIN_TIME);
  assert.equal(fieldFor('Mercury',MAX_TIME).end,MAX_TIME);
});
test('direction uses apparent ecliptic longitude while the plotted equatorial coordinates can move north',()=>{
  const read=(time:number)=>({ra:10+(time-OPENING_TIME)/DAY,dec:20+(time-OPENING_TIME)/DAY,lon:50-(time-OPENING_TIME)/DAY});
  const result=motionReading(read,OPENING_TIME,[]);
  assert.equal(result.motion,'retrograde');assert.equal(result.rate,-1);
});
test('dated reading distinguishes approach, reversal, westward passage and recovery',()=>{
  const field=fieldFor('Mars',OPENING_TIME),read=(t:number)=>astro.sight('Mars',t)!;
  const {stations}=sampleTrail(read,field.start,field.end);
  assert.equal(stations.length,2);
  assert.equal(motionReading(read,OPENING_TIME,stations).motion,'retrograde');
  for(const s of stations){
    assert.equal(motionReading(read,s.time-DAY*.49,stations).station,s);
    assert.equal(motionReading(read,s.time+DAY*.49,stations).motion,'station');
    assert.equal(motionReading(read,s.time+DAY*.51,stations).motion,s.after);
    assert.equal(motionReading(read,s.time-DAY*.51,stations).motion,s.after==='direct'?'retrograde':'direct');
  }
});
test('a great-circle ruler crosses zero right ascension and retains its scale towards a pole',()=>{
  const zero={ra:0,dec:0};
  assert.equal(separationDegrees(zero,zero),0);
  assert.ok(Math.abs(separationDegrees({ra:359,dec:0},{ra:1,dec:0})-2)<1e-12);
  assert.ok(Math.abs(separationDegrees({ra:0,dec:60},{ra:180,dec:60})-60)<1e-12);
  assert.ok(Math.abs(separationDegrees(zero,{ra:180,dec:0})-180)<1e-12);
  assert.ok(separationDegrees({ra:5,dec:90},{ra:179,dec:90})<1e-12);
  const a={ra:344,dec:28}, b={ra:20,dec:-13};
  const via=greatCircle(a,b);
  assert.deepEqual(via[0],a);assert.deepEqual(via.at(-1),b);
  assert.ok(via.length>2);
  const whole=separationDegrees(a,b), step=whole/(via.length-1);
  for(let i=1;i<via.length;i++)assert.ok(Math.abs(separationDegrees(via[i-1],via[i])-step)<1e-10);
});

test('a sight at the end of a printed date range recognises a station just beyond it',()=>{
  const end=OPENING_TIME+DAY*3, turning=end+DAY/4;
  const read=(t:number)=>{
    const days=(t-turning)/DAY;
    return {ra:15,dec:15,lon:180+days*days};
  };
  const trail=sampleTrail(read,OPENING_TIME,end);
  const near=motionReading(read,end,trail.stations);
  assert.equal(near.motion,'station');
  assert.ok(Math.abs(near.station!.time-turning)<5*60000);
});
