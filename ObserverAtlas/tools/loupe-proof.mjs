import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {withPlate,ready} from './browser.mjs';

const engine=process.argv.find(v=>['chromium','firefox','webkit'].includes(v))??'chromium';
const shots=new URL('../.cache/loupe-pictures/',import.meta.url),pictures=process.argv.includes('--pictures');
if(pictures)await mkdir(shots,{recursive:true});
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const day=86400000;
const point=(r,deg)=>({x:320+r*Math.cos(deg*Math.PI/180),y:320-r*Math.sin(deg*Math.PI/180)});
async function capture(p,label){if(pictures)await p.screenshot({path:fileURLToPath(new URL(label+'.png',shots))});}
async function paper(p,position){
  return p.locator('#wheel').evaluate((s,{x,y})=>{
    // An independent physical probe at the requested point. Its size is negligible in paper units.
    const dot=document.createElementNS('http://www.w3.org/2000/svg','rect');dot.setAttribute('x',x);dot.setAttribute('y',y);
    dot.setAttribute('width','.001');dot.setAttribute('height','.001');dot.setAttribute('fill','none');s.append(dot);
    const b=dot.getBoundingClientRect();dot.remove();return {x:b.x+b.width/2,y:b.y+b.height/2};
  },position);
}
async function medal(p,name){return p.locator('#wheel .world[data-planet="'+name+'"]').evaluate(el=>{const m=el.transform.baseVal.getItem(0).matrix;return {x:m.e,y:m.f};});}
async function lens(p){return p.locator('.lg-image').evaluate(el=>{const v=el.viewBox.baseVal;return {x:v.x+v.width/2,y:v.y+v.height/2,pixels:el.getBoundingClientRect().width,span:v.width};});}
async function alignment(p,want,power,tip=''){
  await settle(p);
  const target=await lens(p),source=await paper(p,want);
  assert.ok(Math.hypot(target.x-want.x,target.y-want.y)<.12,tip+' lens centre '+JSON.stringify([target,want]));
  const glass=await p.locator('.lg-reticle circle').boundingBox();
  assert.ok(Math.hypot(glass.x+glass.width/2-source.x,glass.y+glass.height/2-source.y)<.9,tip+' source alignment');
  const a=await paper(p,{x:want.x+1,y:want.y}),b=await paper(p,{x:want.x,y:want.y+1});
  const local=Math.sqrt(Math.abs((a.x-source.x)*(b.y-source.y)-(a.y-source.y)*(b.x-source.x)));
  const measured=target.pixels/(target.span*local);
  assert.ok(Math.abs(measured-power)<power*.016,tip+' actual magnification '+measured);
}
async function place(p,position,touch=false){
  const screen=await paper(p,position);if(touch)await p.touchscreen.tap(screen.x,screen.y);else await p.mouse.click(screen.x,screen.y);
  await settle(p);return screen;
}
await withPlate(async(browser,url)=>{
 const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));await ready(p,url);
 const launch=p.locator('#openLoupe'),focus=p.locator('.lg-focus'),power=p.locator('.lg-power'),surface=p.locator('.lg-surface'),date=p.locator('#date'),text=p.locator('#loupe-reading');
 assert.equal(await p.locator('.lg-image').count(),0);
 const baseline=await p.locator('#wheel .world').count();await launch.click();
 assert.equal(await launch.getAttribute('aria-expanded'),'true');await settle(p);
 assert.match(await text.innerText(),/Mars · 75\.66° heliocentric longitude/);
 assert.equal(await p.locator('.lg-image use').getAttribute('href'),'#wheel');
 assert.match(await p.locator('#wheel .oa-sun').getAttribute('href'),/art\/sun\.webp$/);
 for(let i=0;i<3;i++){
   if(i===1)await p.locator('#tilt').click();
   if(i===2){await p.locator('#zoomIn').click();await p.locator('#zoomIn').click();}
   await focus.selectOption('sun');await alignment(p,{x:320,y:320},4,'Sun pose '+i);
   await focus.selectOption('selected');const mars=await medal(p,'Mars');await alignment(p,mars,4,'Mars pose '+i);
   const time=await date.inputValue();
   const here=await place(p,mars);assert.equal(await focus.inputValue(),'free');
   // Mouse device coordinates can round to the nearest pixel before pointer dispatch.
   const placed=await lens(p),mark=await paper(p,placed);
   assert.ok(Math.hypot(mark.x-here.x,mark.y-here.y)<1.6);assert.match(await text.innerText(),/Mars ·/);assert.equal(await date.inputValue(),time);
 }
 await capture(p,'tilted');
 await focus.selectOption('caption');await settle(p);assert.match(await text.innerText(),/Mars ·/);
 await power.selectOption('8');await focus.selectOption('selected');await alignment(p,await medal(p,'Mars'),8);
 await p.locator('#home').click();await settle(p);
 await focus.selectOption('Mercury');await settle(p);
 assert.match(await text.innerText(),/Mercury ·/);await p.locator('.lg-observe').click();await settle(p);assert.equal(await p.locator('#planet').inputValue(),'Mercury');
 await focus.selectOption('Neptune');await p.locator('#inner').click();await settle(p);assert.equal(await focus.inputValue(),'selected');assert.ok(await focus.locator('option[value="Neptune"]').evaluate(o=>o.disabled));
 await p.locator('#all').click();await p.locator('#planet').selectOption('Mars');await power.selectOption('4');
 await focus.selectOption('calendar');await settle(p);assert.match(await text.innerText(),/8 December 2022/);
 await date.fill('2024-12-08');await settle(p);
 const start=Date.UTC(2024,0,1),days=366,turn=(Date.UTC(2024,11,8)-start)/day,leap=(Date.UTC(2024,1,29)-start)/day;
 const leapPoint=point(309,90+360*(leap-turn)/days);
 await place(p,leapPoint);assert.match(await text.innerText(),/29 February 2024/);assert.equal(await date.inputValue(),'2024-12-08');
 await p.getByRole('button',{name:'Next day mark'}).click();await settle(p);assert.match(await text.innerText(),/1 March 2024/);assert.equal(await date.inputValue(),'2024-12-08');
 await place(p,point(258,150));assert.match(await text.innerText(),/150° · nearest longitude graduation/);
 await place(p,point(283,75));assert.match(await text.innerText(),/Gemini/);
 await surface.focus();await surface.press('Home');await alignment(p,{x:320,y:320},4);
 await surface.press('ArrowRight');await alignment(p,{x:324,y:320},4);await surface.press('Shift+ArrowDown');await alignment(p,{x:324,y:336},4);
 await surface.press('End');await alignment(p,await medal(p,'Mars'),4);await capture(p,'laptop');
 await p.locator('#play').click();await p.waitForFunction(()=>document.querySelector('#date').value!=='2024-12-08');
 await p.locator('#play').click();await settle(p);await alignment(p,await medal(p,'Mars'),4,'moving clock');
 await p.waitForTimeout(310);await p.locator('.lg-image').evaluate(el=>{
   window.loupePaints=0;window.loupeObserver=new MutationObserver(()=>window.loupePaints++);window.loupeObserver.observe(el,{attributes:true,attributeFilter:['viewBox']});
 });await p.waitForTimeout(180);assert.equal(await p.evaluate(()=>window.loupePaints),0);
 await p.evaluate(()=>window.loupeObserver.disconnect());
 await p.keyboard.press('Escape');assert.equal(await p.locator('.lg-overlay').count(),0);assert.equal(await p.evaluate(()=>document.activeElement.id),'openLoupe');
 assert.equal(await p.locator('#wheel .world').count(),baseline);assert.match(await p.locator('#wheel .oa-sun').getAttribute('href'),/miniatures\/sun\.webp$/);
 // The date rim and the original planet buttons recover their ordinary pointer actions immediately.
 await date.fill('2022-12-08');await p.locator('#wheel').scrollIntoViewIfNeeded();
 const first=await paper(p,point(285,100));await p.mouse.move(first.x,first.y);await p.mouse.down();
 for(let i=1;i<=8;i++){const next=await paper(p,point(285,100-45*i/8));await p.mouse.move(next.x,next.y);}
 await p.mouse.up();const delta=(Date.parse(await date.inputValue())-Date.UTC(2022,11,8))/day;assert.ok(Math.abs(delta-45.65)<=1.1);
 const jupiter=await paper(p,await medal(p,'Jupiter'));await p.mouse.click(jupiter.x,jupiter.y);assert.equal(await p.locator('#planet').inputValue(),'Jupiter');
 await launch.click();
 const tracing=p.locator('#openRule');
 if(await tracing.count()||process.argv.includes('--rule')){
   assert.equal(await tracing.count(),1);await date.fill('2022-12-08');await p.locator('#planet').selectOption('Mars');await tracing.click();await settle(p);
   const layer=p.locator('#oa-rule'),ruleTarget=p.locator('[name="rule-target"]');
   const rulePoint=async name=>layer.locator('g[data-rule-world="'+name+'"]').evaluate(el=>{const m=el.transform.baseVal.getItem(0).matrix;return {x:m.e,y:m.f};});
   const mars=await rulePoint('Mars'),ordinary=await medal(p,'Mars');assert.ok(Math.hypot(mars.x-ordinary.x,mars.y-ordinary.y)>2);
   await focus.selectOption('selected');await alignment(p,mars,4,'Mars on tracing');
   await focus.selectOption('witness');await settle(p);
   const bearing=await layer.evaluate(el=>({x:Number(el.dataset.witnessX),y:Number(el.dataset.witnessY),degree:Number(el.dataset.bearing)}));
   await alignment(p,bearing,4,'transferred Earth sight');assert.match(await text.innerText(),/geometric ecliptic longitude from Earth/);
   assert.ok((await text.innerText()).startsWith(bearing.degree.toFixed(2)+'°'));
   const alidade=layer.locator('[data-rule-alidade]'),throughEarth=await alidade.getAttribute('transform');
   await p.locator('#sr-slide').focus();await p.locator('#sr-slide').press('End');await settle(p);
   assert.notEqual(await alidade.getAttribute('transform'),throughEarth);await alignment(p,bearing,4,'witness after parallel transfer');
   await capture(p,'witness');
   await ruleTarget.selectOption('Neptune');await settle(p);await focus.selectOption('caption');await settle(p);
   const caption=await layer.locator('[data-rule-caption="Neptune"]').evaluate(el=>{const b=el.getBBox();return {x:b.x+b.width/2,y:b.y+b.height/2};});
   await alignment(p,caption,4,'tracing caption');assert.match(await text.innerText(),/Neptune/);
   const earth=await rulePoint('Earth');assert.ok(Math.hypot(earth.x-320,earth.y-320)<12);
   await focus.selectOption('Earth');await alignment(p,earth,4,'closely spaced Earth');await place(p,earth);assert.match(await text.innerText(),/Earth · .*heliocentric/);
   await focus.selectOption('sun');await alignment(p,{x:320,y:320},4);assert.match(await text.innerText(),/Sun ·/);
   const detail=await layer.locator('[data-rule-inset]').evaluate(el=>{const b=el.getBBox();return {x:b.x+b.width/2,y:b.y+b.height/2};});
   await place(p,detail);assert.match(await text.innerText(),/enlarged detail/);
   await focus.selectOption('witness');await ruleTarget.selectOption('Earth');await settle(p);
   assert.equal(await focus.inputValue(),'selected');assert.ok(await focus.locator('[value="witness"]').evaluate(o=>o.disabled));assert.match(await text.innerText(),/Earth ·/);
   await tracing.click();await settle(p);assert.equal(await layer.count(),0);
   await alignment(p,await medal(p,'Earth'),4,'return from tracing');
 }
 await p.locator('#closeLoupe').click();assert.equal(await launch.getAttribute('aria-expanded'),'false');await p.close();

 for(const width of [320,390]){
   const mobile=await browser.newPage({viewport:{width,height:760},hasTouch:true,reducedMotion:'reduce'});
   mobile.on('pageerror',e=>errors.push(e.message));await ready(mobile,url);await mobile.locator('#openLoupe').tap();await settle(mobile);
   await alignment(mobile,await medal(mobile,'Mars'),4);await capture(mobile,'phone-'+width);
   assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const source=await paper(mobile,await medal(mobile,'Earth'));await mobile.touchscreen.tap(source.x,source.y);await settle(mobile);
   assert.match(await mobile.locator('#loupe-reading').innerText(),/Earth ·/);
   const before=await mobile.locator('#date').inputValue();
   if(engine==='chromium'){
     const cdp=await mobile.context().newCDPSession(mobile),a=await paper(mobile,point(282,25)),b=await paper(mobile,point(282,65));
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x,y:a.y,id:1}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:b.x,y:b.y,id:1}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();await settle(mobile);
     assert.match(await mobile.locator('#loupe-reading').innerText(),/Gemini/);assert.equal(await mobile.locator('#date').inputValue(),before);
   }
   await mobile.locator('.lg-focus').selectOption('calendar');await settle(mobile);await capture(mobile,'calendar-'+width);
   if(width===320&&await mobile.locator('#openRule').count()){
     await mobile.locator('#openRule').tap();
     await mobile.locator('#oa-rule').waitFor({state:'attached',timeout:3500});
     await mobile.waitForFunction(()=>!document.querySelector('.lg-focus option[value="witness"]').disabled);
     await mobile.locator('.lg-focus').selectOption('witness');await settle(mobile);
     assert.match(await mobile.locator('#loupe-reading').innerText(),/geometric ecliptic longitude from Earth/);
     assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     await mobile.locator('#openRule').tap();
     await mobile.locator('#oa-rule').waitFor({state:'detached',timeout:3500});
   }
   await mobile.locator('#closeLoupe').tap();assert.equal(await mobile.locator('.lg-image').count(),0);await mobile.close();
 }
 assert.deepEqual(errors,[]);console.log(engine,'reading glass passed: live engraving, four-point mapping, powers, calendar, follow, keyboard, touch, normal rim and idle');
},engine);
