import assert from 'node:assert/strict';
import test from 'node:test';
import {direction,dragAim,ecliptic,formatRA,frame,nearestMark,vector,visibleChord} from '../../src/globe/geometry.ts';
import {field,region} from '../../src/register-map/geometry.ts';
import {astro} from '../../src/sky/index.ts';
import {OPENING_TIME} from '../../src/contracts.ts';
const close=(a:number,b:number,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,a+' versus '+b);
test('a north-up observer and an outside mapmaker see the same hemisphere with opposite east tangents',()=>{
  for(const centre of [{ra:0,dec:0},{ra:359.8,dec:32},{ra:214,dec:-65},{ra:55,dec:90},{ra:180,dec:-90}]){
    const outside=frame(centre,'outside'),inside=frame(centre,'inside');
    for(const sky of [{ra:1,dec:8},{ra:359.99,dec:-14.5},centre,{ra:30,dec:90},{ra:15,dec:-90}]){
      const a=outside.project(vector(sky)),b=inside.project(vector(sky));close(a.x,-b.x);close(a.y,b.y);close(a.z,b.z);
      if(a.z>1e-8)for(const f of [outside,inside]){
        const p=f.project(vector(sky)),q=f.inverse(p.x,p.y);assert.ok(q);
        const u=vector(sky),v=vector(q);for(let i=0;i<3;i++)close(u[i],v[i],1e-7);
      }
    }
    close(outside.project(vector(centre)).z,1);
    close(outside.project(outside.east).x,1);close(inside.project(inside.east).x,-1);
    close(outside.project(outside.north).y,-1);assert.equal(outside.inverse(1.1,.3),null);
  }
});
test('clipped arcs stop on the spherical limb without a chord across a hidden hemisphere',()=>{
  const f=frame({ra:0,dec:0},'outside');
  const front=f.project(vector({ra:78,dec:21})),back=f.project(vector({ra:112,dec:31}));
  const near=visibleChord(front,back)!,far=visibleChord(front,back,true)!;
  assert.equal(near[0],front);assert.equal(far[1],back);assert.deepEqual(near[1],far[0]);
  close(near[1].z,0);close(Math.hypot(near[1].x,near[1].y),1);
  const hidden=f.project(vector({ra:175,dec:4}));
  assert.equal(visibleChord(back,hidden),null);assert.equal(visibleChord(front,front,true),null);
  assert.equal(visibleChord(back,hidden,true)![0],back);
});
test('a globe sight lands inside its checked register region on either face',()=>{
  const sight=astro.sight('Mars',OPENING_TIME)!;const symbol=region(sight.ra,sight.dec).symbol;
  assert.equal(symbol,'Tau');
  for(const side of ['inside','outside'] as const){
    const f=frame(field(symbol)!.centre,side);
    const mark=f.project(vector(sight));assert.ok(mark.z>0);
    const recovered=f.inverse(mark.x,mark.y)!;assert.equal(region(recovered.ra,recovered.dec).symbol,'Tau');
    const antipode=f.project(vector({ra:sight.ra+180,dec:-sight.dec}));assert.ok(antipode.z<0);
  }
  assert.equal(field('Ser')!.loops.length,2);
});
test('the J2000 ecliptic passes through the equinox and the solstices at the obliquity',()=>{
  const vernal=direction(ecliptic(0)),north=direction(ecliptic(90)),south=direction(ecliptic(270));
  close(vernal.ra,0);close(vernal.dec,0);close(north.ra,90);close(north.dec,23.4393,5e-5);
  close(south.dec,-north.dec);assert.deepEqual(formatRA(359.9999),'0h 00m');
});
test('drag reverses horizontal motion on changing sides and remains finite at a pole',()=>{
  const a={ra:0,dec:30},p=dragAim(a,'outside',.25,.14),q=dragAim(a,'inside',.25,.14);
  close(p.ra+q.ra,360);close(p.dec,q.dec);assert.ok(p.dec>a.dec);
  const pole=dragAim({ra:359.9,dec:90},'inside',.5,1);assert.ok(Number.isFinite(pole.ra));assert.equal(pole.dec,90);
  const marks=[{x:2,y:3,item:'near'},{x:21,y:34,item:'far'}];
  assert.equal(nearestMark(marks,2,4,5),'near');assert.equal(nearestMark(marks,200,40,5),null);
});
