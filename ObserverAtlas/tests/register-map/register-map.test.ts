import assert from 'node:assert/strict';
import test from 'node:test';
import {astro} from '../../src/sky/index.ts';
import {DAY,MIN_TIME,MAX_TIME} from '../../src/contracts.ts';
import type {Astronomy,Planet} from '../../src/contracts.ts';
import {region,field,projection,symbols,findCrossing} from '../../src/register-map/geometry.ts';
import type {Direction,XY} from '../../src/register-map/geometry.ts';
import horizons from '../../references/register/horizons.json' with {type:'json'};

test('All 28 independent JPL geocentric constellation IDs agree at 00:00 UTC',()=>{
  for(const [planet,dates] of Object.entries(horizons))for(const [date,sym] of Object.entries(dates)){
    const p=astro.sight(planet as Planet,Date.parse(date+'T00:00:00Z'))!;
    assert.equal(region(p.ra,p.dec).symbol,sym,planet+' '+date);
  }
});
test('Bright stars, celestial poles, the 0h seam and IAU Latin spelling',()=>{
  for(const [name,symbol] of [['Aldebaran','Tau'],['Regulus','Leo'],['Antares','Sco'],['Polaris','UMi'],['Betelgeuse','Ori'],['Fomalhaut','PsA']]){
    const s=astro.stars.find(s=>s.name===name)!;assert.equal(region(s.ra,s.dec).symbol,symbol);
  }
  assert.equal(region(300,90).symbol,'UMi');assert.equal(region(10,-90).symbol,'Oct');
  assert.deepEqual(region(-.01,3),region(359.99,3));
  assert.equal(field('Ant')?.name,'Antlia');assert.equal(field('PsA')?.name,'Piscis Austrinus');
  assert.equal(field('constructor'),null);
});
test('Stereographic round trip, north up and east left across 0h',()=>{
  const c={ra:359,dec:27},p=projection(c);
  assert.ok(p.forward({ra:2,dec:27})!.x<0);assert.ok(p.forward({ra:359,dec:30})!.y<0);
  for(const s of [c,{ra:2,dec:86},{ra:7,dec:-87},{ra:113,dec:-21}]){
    const q=p.inverse(p.forward(s)!);assert.ok(Math.abs(((q.ra-s.ra+540)%360)-180)<1e-8);assert.ok(Math.abs(q.dec-s.dec)<1e-8);
  }
  assert.equal(p.forward({ra:179,dec:-27}),null);
});
function contains(point:XY,loop:XY[]){
  let inside=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++){
    const a=loop[i],b=loop[j];
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }return inside;
}
function edgeDistance(p:XY,a:XY,b:XY){
  const x=b.x-a.x,y=b.y-a.y,d=x*x+y*y,t=d?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/d)):0;
  return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);
}
test('All 88 projected outlines match the classifier on a field lattice; visible lines resolve to 0.2 master-plate pixel',()=>{
  assert.equal(symbols.length,88);
  assert.equal(field('Ser')!.loops.length,2);
  let n=0;
  for(const symbol of symbols){
    const f=field(symbol)!,p=projection(f.centre);
    const loops=f.loops.map(loop=>loop.map(s=>p.forward(s)!));
    for(const loop of loops)for(const q of loop)assert.ok(Math.hypot(q.x,q.y)<f.radius);
    for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
      const q={x:f.radius*(i+.17)/9,y:f.radius*(j-.21)/9};
      const truth=p.inverse(q);const inside=loops.some(l=>contains(q,l));
      if((region(truth.ra,truth.dec).symbol===symbol)!==inside){
        const min=Math.min(...loops.flatMap(l=>l.map((a,k)=>edgeDistance(q,a,l[(k+1)%l.length]))));
        assert.ok(min/f.radius*210<.2,'Polygon disagrees far from edge '+symbol+' '+JSON.stringify(q));
      }n++;
    }
    // At the midpoint of each printed chord, the lookup must change within 0.2 SVG pixels to each side.
    for(const loop of loops)for(let k=0;k<loop.length;k++){
      const a=loop[k],b=loop[(k+1)%loop.length],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
      if(d/f.radius*210<.6)continue; // a vertex neighbourhood can meet more than two regions
      const offset=.2*f.radius/210,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      const sample=(sign:number)=>p.inverse({x:mid.x-sign*dy/d*offset,y:mid.y+sign*dx/d*offset});
      const inside=(s:Direction)=>region(s.ra,s.dec).symbol===symbol;
      assert.notEqual(inside(sample(1)),inside(sample(-1)),symbol+' edge '+k);
    }
  }assert.equal(n,25432);
});
test('Crossings preserve chronological labels and return the requested side, within a minute of the other side',()=>{
  const at=Date.UTC(2022,11,8),next=findCrossing(astro,'Mars',at,1)!;
  assert.equal(next.from,'Tau');assert.equal(next.to,'Gem');
  const inSky=(t:number)=>{const p=astro.sight('Mars',t)!;return region(p.ra,p.dec).symbol};
  assert.equal(inSky(next.time),'Gem');assert.equal(inSky(next.time-60000),'Tau');
  const prev=findCrossing(astro,'Mars',next.time+DAY,-1)!;
  assert.equal(prev.from,'Tau');assert.equal(prev.to,'Gem');
  assert.equal(inSky(prev.time),'Tau');assert.equal(inSky(prev.time+60000),'Gem');
  assert.ok(Math.abs(prev.time-next.time)<=120000);
  assert.equal(findCrossing(astro,'Mars',MIN_TIME,-1),null);assert.equal(findCrossing(astro,'Mars',MAX_TIME,1),null);
  assert.equal(findCrossing(astro,'Earth',at,1),null);
  assert.equal(findCrossing(astro,'Mars',MAX_TIME+1000,-1),null);
  const empty: Astronomy={...astro,sight:()=>null};
  assert.equal(findCrossing(empty,'Venus',at,-1),null);
});
