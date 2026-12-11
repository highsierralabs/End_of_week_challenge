import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_TIME, MAX_TIME, OPENING_TIME, PLANETS } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { AU, buildWalk, dateStamp, earthBead, length, settingValue, SOLAR_DIAMETER, windowSpan } from '../../src/scalewalk/model.ts';
import { fieldSheet } from '../../src/scalewalk/field.ts';
import { tape } from '../../src/scalewalk/engrave.ts';
import reference from '../sky/horizons.json' with {type:'json'};

const close=(a:number,b:number,tol=1e-11)=>assert.ok(Math.abs(a-b)<=tol*Math.max(Math.abs(a),Math.abs(b),1e-20),a+' ≠ '+b);
test('two calibrations invert exactly and all real discs share the radial scale at both date bounds',()=>{
  for(const day of [MIN_TIME,OPENING_TIME,MAX_TIME]){
    for(const size of [.01,2,20,100,1e6]){
      const walk=buildWalk(astro,day,{anchor:'route',value:size});
      const bead=buildWalk(astro,day,{anchor:'earth',value:settingValue(walk,'earth')});
      close(walk.end,size);close(bead.scale,walk.scale);close(settingValue(bead,'route'),size);
      close(walk.stations[0].diameter/walk.scale,SOLAR_DIAMETER);
      let last=-1,gaps=0;
      for(const s of walk.stations){
        assert.ok(s.mark>last);last=s.mark;gaps+=s.gap;
        close(s.mark,s.au*AU*walk.scale);assert.ok(walk.low<=s.mark-s.diameter/2 && walk.high>=s.mark+s.diameter/2);
        assert.ok(windowSpan(walk,'route',1)>walk.high-walk.low);
        close(windowSpan(walk,'disc',s.diameter*4),s.diameter*4);
      }
      close(gaps,size);
    }
  }
  for(const value of [NaN,Infinity,0,-1]) assert.throws(()=>buildWalk(astro,OPENING_TIME,{anchor:'route',value}));
});
test('field marks agree with 104 independent Sun-relative JPL vectors, including actual Neptune distance',t=>{
  let maximum=0;
  reference.dates.forEach((day,i)=>{
    const walk=buildWalk(astro,Date.parse(day+'T00:00:00Z'),earthBead);
    close(walk.stations[3].diameter,.001);
    for(const [j,p] of PLANETS.entries()){
      const wanted=Math.hypot(...reference.bodies[p].orbit[i])*149597870700*.001/12742016.8;
      const residual=Math.abs(walk.stations[j+1].mark-wanted);
      assert.ok(residual/wanted<.0001);maximum=Math.max(maximum,residual);
    }
  });
  t.diagnostic('Largest difference on the 1 mm Earth route: '+maximum.toFixed(5)+' m.');
});
test('field card carries physical units and honest print gauge; caliper width uses the same pixel/metre scale',()=>{
  const walk=buildWalk(astro,OPENING_TIME,earthBead), earth=walk.stations[3], span=earth.diameter*4;
  const strip=tape(walk,360,earth.mark,span,'Earth','disc');
  const match=strip.match(/data-disc="Earth"[^>]+ cx="([^"]+)" cy="110" r="([^"]+)"/);
  assert.ok(match);close(+match[1],180);close(+match[2]*2,earth.diameter/span*360);
  const svg=fieldSheet(walk,OPENING_TIME,.75);
  assert.match(svg,/width="190mm" height="249mm"/);assert.match(svg,/cx="153.5" cy="194" r="0.5"/);
  assert.match(svg,/M10 212H60/);assert.ok(PLANETS.every(p=>svg.includes('>'+p+'</text>')));
  assert.match(fieldSheet(buildWalk(astro,OPENING_TIME,{anchor:'earth',value:31}),OPENING_TIME,1),/Bead exceeds/);
  assert.equal(length(.0001),'100 µm');assert.equal(dateStamp(OPENING_TIME+120000),'2022-12-08 00:02:00');
});
