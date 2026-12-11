import assert from 'node:assert/strict';
import test from 'node:test';
import {DAY,MIN_TIME,MAX_TIME} from '../../src/contracts.ts';
import {angleDifference} from '../../src/chart/model.ts';
import {aspect,calendarWindow,crossing,globeAxis,horizonLatitude,opening,zones,type SightLine} from '../../src/saturn/model.ts';
import {halfRing,pixelsPerArcsec,projection} from '../../src/saturn/engrave.ts';
import fixture from './horizons.json' with {type:'json'};

test('33 independent Horizons epochs check Earth and solar elevation, of-date pole PA, Earth range and diameter',t=>{
  let max=[0,0,0,0,0];
  for(const sample of fixture){
    const a=aspect(Date.parse(sample.utc)),delta=[a.earth-horizonLatitude(sample.obsD),a.sun-horizonLatitude(sample.sunD),angleDifference(a.pole,sample.pole),a.au-sample.au,a.disc-sample.disc];
    max=max.map((v,i)=>Math.max(v,Math.abs(delta[i])));
    assert.ok(Math.abs(a.minor/a.ring-opening(a.earth))<1e-12);
    assert.ok(Math.abs(a.ring/a.disc-136770/60268)<1e-7);
  }
  t.diagnostic('Epochs '+fixture.length+' · maximum absolute residuals [Earth degrees, solar degrees, pole degrees, au, arcsec] '+JSON.stringify(max));
  assert.ok(max[0]<.005 && max[1]<.005 && max[2]<.001 && max[3]<.0005 && max[4]<.002);
});
test('crossings are distinct from equinoxes and match independent daily sign brackets',t=>{
  let largestHours=0;
  for(const [from,who,date] of [['2009-09-01','earth','2009-09-04'],['2025-03-01','earth','2025-03-23'],['2025-05-01','sun','2025-05-06']] as const){
    const first=crossing(Date.parse(from),who,1)!;
    assert.equal(new Date(first).toISOString().slice(0,10),date);
    const rev=crossing(first+DAY,who,-1)!;assert.ok(Math.abs(rev-first)<=60000);
    const index=fixture.findIndex(row=>row.utc===date),lo=fixture[index],hi=fixture[index+1],key=who==='earth'?'obsD':'sunD';
    assert.ok(lo[key]*hi[key]<0);
    const ref=Date.parse(date)+DAY*Math.abs(lo[key])/(Math.abs(lo[key])+Math.abs(hi[key]));
    largestHours=Math.max(largestHours,Math.abs(ref-first)/3600000);
    assert.ok(Math.abs(aspect(first)[who])<.0001);
    assert.ok(Math.abs(aspect(first)[who==='earth'?'sun':'earth'])>.3);
  }
  t.diagnostic('Largest difference against independent daily interpolation: '+largestHours.toFixed(3)+' hours.');
  assert.ok(largestHours<2.2);
  assert.equal(new Date(crossing(Date.UTC(1995,4,1),'earth',1)!).toISOString().slice(0,7),'1995-05');
  assert.equal(new Date(crossing(Date.UTC(1995,6,1),'earth',1)!).toISOString().slice(0,7),'1995-08');
  assert.equal(new Date(crossing(Date.UTC(1995,10,1),'earth',1)!).toISOString().slice(0,7),'1996-02');
  for(const who of ['earth','sun'] as SightLine[]){assert.equal(crossing(MIN_TIME,who,-1),null);assert.equal(crossing(MAX_TIME,who,1),null);}
});
test('both hemispheres put the near ring in front of the globe and preserve a single angular ruler',()=>{
  for(const [date,south] of [['2003-02-01',false],['2017-10-16',true]] as const){
    const a=aspect(Date.parse(date)),html=projection(a,false,2);
    const ordered=['data-layer="far"','data-layer="globe"','data-layer="near"'].map(key=>html.indexOf(key));
    assert.ok(ordered[0]>=0 && ordered[0]<ordered[1] && ordered[1]<ordered[2]);
    assert.ok(html.includes('data-layer="near" data-south="'+south+'"'));assert.ok(html.includes('rotate('+(-a.pole)+')'));
    assert.ok(html.includes('data-sky-scale="'+pixelsPerArcsec+'"'));
    assert.match(projection(a,true,0),/translate\(-172 -66\) scale\(\.48\)/);
  }
  assert.equal(opening(0),0);assert.ok(Math.abs(globeAxis(90)-1)<1e-12);assert.equal(globeAxis(0),54364/60268);
  assert.match(halfRing(1,2,0,1),/A2 0/);assert.equal(zones[2].name,'Cassini Division');
  for(const time of [MIN_TIME,MAX_TIME])for(const zoom of [true,false]){
    const w=calendarWindow(time,zoom);assert.ok(w.start>=MIN_TIME && w.end<=MAX_TIME && w.start<=time && w.end>=time);
  }
});
