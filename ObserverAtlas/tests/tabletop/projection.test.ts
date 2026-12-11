import {test} from 'node:test';import assert from 'node:assert/strict';import {paperBearing,unproject,type Quad} from '../../src/tabletop/projection.ts';
const toScreen=(x:number,y:number)=>({x:(112+376*x+43*y)/(1+.19*x+.28*y),y:(54-25*x+305*y)/(1+.19*x+.28*y)});
const quad=[toScreen(0,0),toScreen(1,0),toScreen(1,1),toScreen(0,1)] as const;
test('tilted paper recovers all quarter turns and samples between them',()=>{for(let a=-180;a<180;a+=5){let r=a*Math.PI/180,p=toScreen(.5+.5*Math.cos(r),.5+.5*Math.sin(r));let got=paperBearing(p,quad)!;assert.ok(Math.abs(((got-a+540)%360)-180)<1e-8)}});
test('degenerate camera does not change the date',()=>{assert.equal(unproject({x:3,y:0},Array(4).fill({x:0,y:0}) as unknown as Quad),null)});
