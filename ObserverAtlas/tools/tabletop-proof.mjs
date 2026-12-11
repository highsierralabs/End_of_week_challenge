import assert from 'node:assert/strict';import {withPlate,ready} from './browser.mjs';
const D=86400000;let turns=0;
async function sample(p,x,y){return p.locator('#wheel').evaluate((s,[x,y])=>{const marker=document.createElementNS('http://www.w3.org/2000/svg','rect');marker.setAttribute('x',x);marker.setAttribute('y',y);marker.setAttribute('width','.002');marker.setAttribute('height','.002');marker.setAttribute('fill','none');s.append(marker);const r=marker.getBoundingClientRect();marker.remove();return [r.x+r.width/2,r.y+r.height/2]},[x,y])}
await withPlate(async(b,url)=>{
 const p=await b.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});await ready(p,url);const play=await p.locator('#play').boundingBox();assert.ok(play.y+play.height<768,'laptop transport visible');
 for(let pose=0;pose<2;pose++){
 if(pose)await p.locator('#tilt').click();for(let j=0;j<4;j++){
 await p.locator('#date').fill('2022-12-08');await p.evaluate(()=>scrollTo(0,0));
 const a=(-90+j*90)*Math.PI/180,point=k=>sample(p,320+285*Math.cos(a+k*Math.PI/2),320+285*Math.sin(a+k*Math.PI/2));
 await p.mouse.move(...await point(0));await p.mouse.down();for(let k=1;k<=12;k++)await p.mouse.move(...await point(k/12));await p.mouse.up();
 const delta=(Date.parse(await p.locator('#date').inputValue())-Date.UTC(2022,11,8))/D;assert.ok(Math.abs(delta-91.31)<=1,'quarter-turn in pose '+pose+' quadrant '+j+' produced '+delta);turns++}
 }
 for(const width of [320,390,720,721,1024,1366]){await p.setViewportSize({width,height:width<400?680:768});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width)}
 await p.close();
 const phone=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await ready(phone,url);await phone.getByRole('button',{name:'Play time'}).tap();await phone.waitForFunction(()=>document.querySelector('#date').value!=='2022-12-08');const face=await phone.locator('#wheel').boundingBox();assert.ok(face.y+face.height>face.height*.7&&face.y<844-face.height*.7,'wheel in view while playing on phone');await phone.getByRole('button',{name:'Pause time'}).tap();await phone.getByRole('button',{name:'Open the reader’s guide'}).tap();assert.ok(await phone.locator('#reader').isVisible());await phone.close();console.log('tabletop: PASS ('+turns+' measured quarter-turns, 6 widths, mobile play + guide)')});
