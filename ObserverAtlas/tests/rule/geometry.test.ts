import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANETS,OPENING_TIME,type Astronomy } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { bearingChange } from '../../src/sightline/model.ts';
import { layout,pivot,dragFraction,origin,ruleUnit,compassRadius } from '../../src/rule/model.ts';
import { inked } from '../../src/rule/engrave.ts';
import reference from '../sky/horizons.json' with {type:'json'};

test('91 projected Earth-to-target directions reproduce independent simultaneous JPL vectors including all outer planets',t=>{
  let angle=0,mark=0,witness=0;
  for(const [i,day] of reference.dates.entries())for(const planet of PLANETS){
    if(planet==='Earth')continue;
    const g=layout(astro,{time:Date.parse(day+'T00:00:00Z'),planet});
    const e=reference.bodies.Earth.orbit[i],p=reference.bodies[planet].orbit[i],dx=p[0]-e[0],dy=p[1]-e[1];
    const ref=(Math.atan2(dy,dx)*180/Math.PI+360)%360;
    angle=Math.max(angle,Math.abs(bearingChange(ref,g.bearing)!));
    for(const [m,v] of [[g.earth,e],[g.target!,p]] as const)mark=Math.max(mark,Math.hypot(m.x-(320+v[0]*g.scale),m.y-(320-v[1]*g.scale)));
    witness=Math.max(witness,Math.hypot(g.witness!.x-(320+compassRadius*dx/Math.hypot(dx,dy)),g.witness!.y-(320-compassRadius*dy/Math.hypot(dx,dy))));
    const u=ruleUnit(g.bearing!);assert.ok(Math.abs(u.x*(g.target!.y-g.earth.y)-u.y*(g.target!.x-g.earth.x))<1e-10);
    assert.ok(Math.abs(Math.hypot(g.witness!.x-320,g.witness!.y-320)-compassRadius)<1e-10);
    assert.deepEqual(pivot(g,0),{x:g.earth.x,y:g.earth.y});assert.deepEqual(pivot(g,1),origin);
    assert.ok(Math.abs(dragFraction(g.earth,g.earth,origin,0)-1)<1e-12);
    for(const m of g.marks)assert.ok(Math.hypot(m.x-320,m.y-320)<185);
  }
  t.diagnostic('Largest JPL difference: '+(angle*3600).toFixed(2)+' arcsec in longitude, '+mark.toFixed(4)+' sheet unit in a mark, '+witness.toFixed(4)+' sheet unit on the compass.');
  assert.ok(angle<.012 && mark<.06 && witness<.06);
});
test('Mars pin reads westward drift; Earth has no geocentric sight; Neptune preserves real centres in its close-up',()=>{
  const october=layout(astro,{planet:'Mars',time:Date.UTC(2022,9,30)}),december=layout(astro,{planet:'Mars',time:OPENING_TIME});
  assert.ok(Math.abs(bearingChange(october.bearing,december.bearing)!+9.4273162)<.02);
  const earth=layout(astro,{planet:'Earth',time:OPENING_TIME});assert.equal(earth.bearing,null);assert.equal(earth.witness,null);assert.equal(earth.target,null);assert.ok(!inked(earth,0,null).includes('data-rule-alidade'));
  const n=layout(astro,{planet:'Neptune',time:OPENING_TIME});assert.ok(n.inset);assert.deepEqual([n.inset.a.name,n.inset.b.name],['Sun','Earth']);assert.ok(n.sun.radius+n.earth.radius<Math.hypot(n.earth.x-320,n.earth.y-320));
  assert.match(inked(n,.5,null),/data-rule-inset/);assert.match(inked(n,.5,null),/data-rule-caption="Neptune"/);
});
test('coincident projected directions are explicitly undefined even with a vertical displacement',()=>{
  const synthetic:Astronomy={stars:[],sight:()=>null,orbit:(body)=>({body,lon:0,lat:body==='Earth'?0:60,radius:body==='Earth'?1:2})};
  const g=layout(synthetic,{planet:'Mars',time:OPENING_TIME});assert.equal(g.bearing,null);assert.equal(g.witness,null);assert.ok(g.range!>1.7);
  assert.match(inked(g,.5,null),/Coincident centres/);
});
