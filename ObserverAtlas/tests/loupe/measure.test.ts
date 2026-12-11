import assert from 'node:assert/strict';
import test from 'node:test';
import {DAY} from '../../src/contracts.ts';
import {calendarAngle} from '../../src/tabletop/calendar.ts';
import {bounded,calendarTick,dock,paperMap,polar,readPaper,SUN} from '../../src/loupe/measure.ts';
import type {Quad,XY} from '../../src/tabletop/projection.ts';
const within=(a:number,b:number,d=1e-8)=>assert.ok(Math.abs(a-b)<d,a+' versus '+b);
function tilted(p:XY){
  const x=(p.x-320)/350,y=(p.y-320)/350,f=1+.14*x-.23*y;
  return {x:355+(252*x+42*y)/f,y:231+(18*x+184*y)/f};
}
test('four measured fiducials recover the paper across the centre, far rim and an oblique world',()=>{
  for(const project of [tilted,(p:XY)=>({x:10+.55*p.x,y:-315+.55*p.y})]){
    const quad=[[40,40],[600,40],[600,600],[40,600]].map(([x,y])=>project({x,y})) as unknown as Quad;
    const m=paperMap(quad)!;
    for(const p of [SUN,polar(82,158),polar(225,305),polar(308,32),polar(312,275)]){
      const want=project(p),got=m.forward(p),back=m.inverse(want)!;
      within(want.x,got.x);within(want.y,got.y);within(back.x,p.x);within(back.y,p.y);
      const d=.001,c=project(p),x=project({x:p.x+d,y:p.y}),y=project({x:p.x,y:p.y+d});
      const scale=Math.sqrt(Math.abs((x.x-c.x)*(y.y-c.y)-(x.y-c.y)*(y.x-c.x)))/d;
      within(m.pixelScale(p),scale,1e-6);
    }
  }
  assert.equal(paperMap([SUN,SUN,SUN,SUN]),null);
});
test('the calendar reads the actual physical day tick after its dial rotates, including leap day and the seam',()=>{
  for(const year of [1800,2020,2022,2024,2050]){
    const y0=Date.UTC(year,0,1),length=(Date.UTC(year+1,0,1)-y0)/DAY;
    for(const clock of [y0,y0+59.4*DAY,y0+(length-.1)*DAY])for(const day of [0,1,59,60,length-1]){
      const p=polar(310,90+360*day/length-calendarAngle(clock));
      assert.equal(calendarTick(p,clock),y0+day*DAY);
    }
  }
});
test('longitude, even zodiac sectors, the Sun and a dated world are distinct readings',()=>{
  const time=Date.UTC(2022,11,8),at=polar(131,75.7),medal={...at,name:'Mars' as const,radius:10};
  assert.deepEqual(readPaper(SUN,time,[medal]),{kind:'sun'});
  assert.deepEqual(readPaper(at,time,[medal]),{kind:'world',name:'Mars'});
  assert.equal(readPaper(polar(131,100),time,[medal]).kind,'paper');
  assert.deepEqual(readPaper(polar(262,359.8),time,[]),{kind:'degree',degree:0});
  const sector=readPaper(polar(281,79.2),time,[]);assert.ok(sector.kind==='sign');assert.equal(sector.name,'Gemini');within(sector.degree,79.2);
});
test('the circular field stays on the print and the glass leaves room for its source on a phone',()=>{
  const p=bounded({x:-200,y:-410});within(Math.hypot(p.x-320,p.y-320),315.5);
  for(const point of [{x:45,y:35},{x:268,y:226},{x:140,y:130}]){
    const result=dock(280,270,113,point,-1);
    assert.ok(result.centre.x>=56.5&&result.centre.x<=223.5);
    assert.ok(result.centre.y>=56.5&&result.centre.y<=213.5);
    assert.ok(Math.hypot(result.centre.x-point.x,result.centre.y-point.y)>113*.66);
    assert.equal(dock(280,270,113,point,result.index).index,result.index);
  }
});
test('a calibrated tracing sheet uses its own small Sun, close Earth medal, witness and enlarged inset',()=>{
  const t=Date.UTC(2022,11,8),earth={name:'Earth' as const,x:326,y:320,radius:2.8},witness={...polar(261,70.3),degree:70.3};
  const sheet={sunRadius:3.2,witness,inset:{x:180,y:325,width:54,height:22}};
  assert.deepEqual(readPaper(earth,t,[earth],sheet),{kind:'world',name:'Earth'});
  assert.deepEqual(readPaper(SUN,t,[earth],sheet),{kind:'sun'});
  assert.deepEqual(readPaper(witness,t,[earth],sheet),{kind:'witness',degree:70.3});
  assert.deepEqual(readPaper({x:192,y:336},t,[earth],sheet),{kind:'inset'});
  assert.equal(readPaper({x:320,y:328},t,[earth],sheet).kind,'paper');
});
