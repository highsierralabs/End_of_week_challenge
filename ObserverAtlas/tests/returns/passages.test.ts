import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY,MAX_TIME,MIN_TIME, type Planet } from '../../src/contracts.ts';
import { angleDifference } from '../../src/chart/model.ts';
import { sight } from '../../src/sky/index.ts';
import { calculate,commonFrame,latitude,interpolate,longitudeOffset,type Target } from '../../src/returns/model.ts';
import { fieldW,fieldH,sheet } from '../../src/returns/drawing.ts';
import examples from './horizons.json' with {type:'json'};

// Interpolate an independent daily JPL table. Five unwrapped values around
// each sampled extremum determine a quartic and its local derivative root.
function turningTimes(rows:number[][],start:number){
  const turns:{time:number;longitude:number;after:string}[]=[];
  for(let day=2;day<rows.length-2;day++){
    const c=rows[day][0];
    const [a,b,,d,e]=rows.slice(day-2,day+3).map(row=>angleDifference(row[0],c));
    if(b*d<=0)continue;
    const d1=(a-8*b+8*d-e)/12,d2=(-a+16*b+16*d-e)/12,d3=(-a+2*b-2*d+e)/2,d4=a-4*b-4*d+e;
    const slope=(u:number)=>d1+d2*u+d3*u*u/2+d4*u**3/6;
    let lo=-1,hi=1;const rising=slope(lo)>0;
    assert.notEqual(rising,slope(hi)>0);
    for(let k=0;k<36;k++){const m=(lo+hi)/2;if((slope(m)>0)===rising)lo=m;else hi=m;}
    const u=(lo+hi)/2;
    turns.push({time:start+(day+u)*DAY,longitude:c+d1*u+d2*u*u/2+d3*u**3/6+d4*u**4/24,after:rising?'west':'east'});
  }
  return turns;
}
test('four complete passages reproduce independent JPL station times, directions, spans and sampled coordinates',t=>{
  let minutes=0,sweepError=0,lonError=0,latError=0,ranges=0,speedError=0,rateError=0,total=0;
  for(const table of examples){
    const p=table.planet as Target,start=Date.parse(table.startUTC),end=Date.parse(table.stopUTC),turns=turningTimes(table.rows,start);
    assert.deepEqual(turns.map(s=>s.after),['west','east']);
    const pass=calculate(sight,p,(start+end)/2,'near')!;
    const midIndex=((turns[0].time+turns[1].time)/2-start)/DAY,index=Math.floor(midIndex),fraction=midIndex-index;
    const west=(i:number)=>-angleDifference(table.rows[i+1][0],table.rows[i-1][0])/2;
    const rate=west(index)*(1-fraction)+west(index+1)*fraction;
    const beta=table.rows[index][1]*(1-fraction)+table.rows[index+1][1]*fraction;
    const range=table.rows[index][2]*(1-fraction)+table.rows[index+1][2]*fraction;
    const transverse=rate*Math.PI/180*Math.cos(beta*Math.PI/180)*range*149597870.7/86400;
    speedError=Math.max(speedError,Math.abs(transverse-pass.midTransverse));rateError=Math.max(rateError,Math.abs(rate-pass.midWestRate));
    for(const [i,point] of [pass.first,pass.last].entries())minutes=Math.max(minutes,Math.abs(point.time-turns[i].time)/60000);
    sweepError=Math.max(sweepError,Math.abs(pass.sweep-angleDifference(turns[0].longitude,turns[1].longitude)));
    assert.ok(pass.days>18 && pass.days<150);
    for(const [i,row] of table.rows.entries()){
      const model=sight(p,start+i*DAY)!;
      lonError=Math.max(lonError,Math.abs(angleDifference(model.lon,row[0])));
      latError=Math.max(latError,Math.abs(latitude(model)-row[1]));
      ranges=Math.max(ranges,Math.abs(model.distance/row[2]-1));total++;
    }
  }
  t.diagnostic(JSON.stringify({samples:total,maxStationMinutes:minutes,maxSweepDegrees:sweepError,maxLonArcsec:lonError*3600,maxLatArcsec:latError*3600,maxRangeFraction:ranges,maxRateDegreesDay:rateError,maxTransverseKmS:speedError}));
  assert.ok(minutes<10);assert.ok(sweepError<.002);assert.ok(lonError<.003 && latError<.003 && ranges<.0002);
  assert.ok(rateError<.006 && speedError<.12);
});
test('successive passages advance, reverse and enclose anchors on either station',()=>{
  const a=calculate(sight,'Mars',Date.UTC(2022,11,8),'near')!,b=calculate(sight,'Mars',a.last.time,'later')!;
  assert.equal(new Date(b.first.time).getUTCFullYear(),2024);
  const prev=calculate(sight,'Mars',b.first.time,'earlier')!;
  assert.ok(Math.abs(prev.first.time-a.first.time)<5*60000);
  for(const t of [a.first.time,a.mid.time,a.last.time]){
    const near=calculate(sight,'Mars',t,'near')!;
    assert.ok(Math.abs(near.first.time-a.first.time)<5*60000);
  }
  assert.ok(b.days>a.days && b.sweep>a.sweep);
});
test('seven targets have bounded complete passages at both limits and omit incomplete fragments',()=>{
  const checked=(p:Planet,time:number)=>{assert.ok(time>=MIN_TIME && time<=MAX_TIME);return sight(p,time)};
  for(const p of ['Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune'] as Target[]){
    const lo=calculate(checked,p,MIN_TIME,'near')!,hi=calculate(checked,p,MAX_TIME,'near')!;
    assert.ok(lo.first.time>MIN_TIME && !lo.earlier);assert.ok(hi.last.time<MAX_TIME && !hi.later);
    assert.equal(calculate(checked,p,lo.first.time,'earlier'),null);assert.equal(calculate(checked,p,hi.last.time,'later'),null);
  }
});
test('zero meridian seam, actual latitude, matched bead fractions and equal-degree axes survive a cross-planet overlay',()=>{
  const mer=calculate(sight,'Mercury',Date.UTC(2025,3,1),'near')!,mars=calculate(sight,'Mars',Date.UTC(2022,11,8),'near')!;
  assert.ok(mer.first.lon<15 && mer.last.lon>350);assert.equal(longitudeOffset(mer.first,mer),0);
  assert.ok(Math.abs(mer.sweep+longitudeOffset(mer.last,mer))<1e-12);
  const frame=commonFrame([mer,mars],fieldW,fieldH);
  assert.ok(Math.abs((frame.right-frame.left)/fieldW-(frame.top-frame.bottom)/fieldH)<1e-10);
  for(const p of [mer,mars]){
    for(const point of [...p.before,...p.west,...p.after]){
      const x=-longitudeOffset(point,p);assert.ok(x>=frame.left && x<=frame.right && point.lat>=frame.bottom && point.lat<=frame.top);
    }
    assert.equal(interpolate(p,0).time,p.first.time);assert.equal(interpolate(p,1).time,p.last.time);assert.ok(Math.abs(interpolate(p,.5).time-p.mid.time)<=1);
  }
  const svg=sheet([{passage:mars,side:0},{passage:mer,side:1}],frame,.5,'test');
  assert.match(svg,/data-path="0"/);assert.match(svg,/data-path="1"/);assert.match(svg,/WEST/);
});
