import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {withPlate,ready} from './browser.mjs';

const engine=process.argv.find(arg=>['chromium','webkit','firefox'].includes(arg))??'chromium';
const pictures=process.argv.includes('--pictures');
const shots=new URL('../.cache/relief-pictures/',import.meta.url);
if(pictures)await mkdir(shots,{recursive:true});

async function trackContexts(page,disabled=false){
  await page.addInitScript(disabled=>{
    const original=HTMLCanvasElement.prototype.getContext;
    const contexts=[];let draws=0;
    window.reliefContextCount=()=>({total:contexts.length,live:contexts.filter(gl=>!gl.isContextLost()).length});
    window.reliefDraws=()=>draws;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      const ours=kind==='webgl2'&&this.classList.contains('relief-canvas');
      if(ours&&disabled)return null;
      const gl=original.call(this,kind,...args);
      if(ours&&gl&&!contexts.includes(gl)){
        contexts.push(gl);
        for(const call of ['drawArrays','drawElements']){
          const draw=gl[call];gl[call]=function(...args){draws++;return draw.apply(this,args);};
        }
      }
      return gl;
    };
  },disabled);
}
async function capture(p,label){
  if(pictures)await p.locator('#relief-dialog').screenshot({path:fileURLToPath(new URL(label+'.png',shots))});
}
async function open(p,touch=false){
  const button=p.locator('#openRelief');if(touch)await button.tap();else await button.click();
  const plate=p.locator('.relief');
  await p.waitForFunction(()=>['ready','fallback'].includes(document.querySelector('.relief')?.dataset.renderer),undefined,{timeout:45000});
  return plate;
}
async function close(p){
  await p.locator('#closeRelief').click();
  await p.waitForFunction(()=>!document.querySelector('.relief-canvas')&&!document.querySelector('.relief')&&window.reliefContextCount().live===0);
}
async function dateControl(plate){
  const date=plate.locator('.relief-date');
  const old=await date.inputValue();
  await plate.locator('[data-step="1"]').click();assert.notEqual(await date.inputValue(),old);
  const first=await date.inputValue();
  await plate.locator('.relief-play').click();
  await date.page().waitForFunction(old=>document.querySelector('.relief-date').value!==old,first);
  await plate.locator('.relief-play').click();
  assert.equal(await plate.locator('.relief-play').getAttribute('aria-pressed'),'false');
  return date.inputValue();
}
await withPlate(async(browser,url)=>{
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));await trackContexts(p);await ready(p,url);
  assert.deepEqual(await p.evaluate(()=>window.reliefContextCount()),{total:0,live:0});
  assert.ok(!await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>/\/stage-[\w-]+\.js/.test(r.name))));
  const start=Date.now(),plate=await open(p);
  assert.equal(await plate.getAttribute('data-renderer'),'ready',await plate.locator('.relief-fallback-note').textContent());
  console.log(engine,'first 3D open',Date.now()-start,'ms');
  assert.deepEqual(await p.evaluate(()=>window.reliefContextCount()),{total:1,live:1});
  const canvas=plate.locator('canvas'),lift=plate.locator('.relief-lift');
  await capture(p,'bound');const bound=await canvas.screenshot();
  await p.waitForTimeout(200);const calls=await p.evaluate(()=>window.reliefDraws());assert.ok(calls>0);
  await p.waitForTimeout(240);assert.equal(await p.evaluate(()=>window.reliefDraws()),calls);
  await plate.getByRole('button',{name:'Lift discs'}).click();assert.equal(await lift.inputValue(),'100');
  await plate.locator('[data-pose="edge"]').click();assert.equal(await plate.getAttribute('data-pose'),'edge');
  assert.ok(!bound.equals(await canvas.screenshot()));await capture(p,'lifted');
  await plate.locator('.relief-hinge').focus();await plate.locator('.relief-hinge').press('End');
  assert.equal(await plate.locator('.relief-hinge').inputValue(),'72');await plate.locator('[data-pose="leaf"]').click();
  await capture(p,'leaf');
  await plate.locator('.relief-planet').selectOption('Jupiter');
  assert.match(await plate.locator('.relief-reading').innerText(),/Disc V · /);
  await plate.locator('.relief-detail').click();await capture(p,'detail');
  await plate.locator('.relief-marker span').waitFor();
  const medal=await plate.locator('.relief-marker').evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y};});
  await p.mouse.click(medal.x,medal.y);assert.equal(await plate.getAttribute('data-pose'),'free');
  await plate.locator('.relief-planet').selectOption('Mars');
  await p.mouse.click(medal.x,medal.y);assert.equal(await plate.locator('.relief-planet').inputValue(),'Jupiter');
  await canvas.focus();await canvas.press('ArrowLeft');assert.equal(await plate.getAttribute('data-pose'),'free');
  await canvas.press('+');await canvas.press('Home');assert.equal(await plate.getAttribute('data-pose'),'folio');
  const rect=await canvas.boundingBox();
  await p.mouse.move(rect.x+rect.width*.4,rect.y+rect.height*.6);await p.mouse.down();
  await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.52,{steps:5});await p.mouse.up();
  assert.equal(await plate.getAttribute('data-pose'),'free');
  await plate.locator('.relief-date').fill('2024-01-01');
  assert.match(await plate.locator('.relief-date').getAttribute('title'),/2024/);
  const date=await dateControl(plate);
  await close(p);assert.equal(await p.locator('#date').inputValue(),date);
  assert.equal(await p.locator('#planet').inputValue(),'Jupiter');
  await open(p);
  await p.evaluate(()=>document.querySelector('.relief-canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await p.waitForSelector('.relief[data-renderer="fallback"]');assert.ok(await plate.locator('.relief-diagram svg').isVisible());
  assert.equal(await plate.locator('.relief-canvas').count(),0);
  await plate.locator('.relief-retry').click();await p.waitForSelector('.relief[data-renderer="ready"]');
  await close(p);
  await open(p);await close(p);
  assert.deepEqual(await p.evaluate(()=>window.reliefContextCount()),{total:4,live:0});
  console.log(engine,'4 WebGL2 contexts created and released, including live context loss and retry');
  await p.close();

  const early=await browser.newPage();await trackContexts(early);
  let release;
  const permission=new Promise(ok=>{release=ok;});
  await early.route(/\/stage-[\w-]+\.js/,async route=>{await permission;await route.continue();});
  await ready(early,url);await early.locator('#openRelief').click();await early.waitForSelector('.relief-loading');
  await close(early);release();await early.unrouteAll({behavior:'wait'});
  assert.deepEqual(await early.evaluate(()=>window.reliefContextCount()),{total:0,live:0});
  await open(early);await close(early);await early.close();

  for(const width of [320,390]){
    const phone=await browser.newPage({viewport:{width,height:760},hasTouch:true,reducedMotion:'reduce'});
    phone.on('pageerror',e=>errors.push(e.message));await trackContexts(phone);await ready(phone,url);
    const m=await open(phone,true);assert.equal(await m.getAttribute('data-renderer'),'ready');
    assert.equal(await m.getAttribute('data-pose'),'wheel');
    const dim=await phone.locator('#relief-dialog').evaluate(d=>[d.clientWidth,d.scrollWidth]);
    assert.ok(dim[1]<=dim[0]+1,dim.join('/'));await capture(phone,'phone-'+width);
    if(engine==='chromium'&&width===390){
      const cdp=await phone.context().newCDPSession(phone),area=await m.locator('canvas').boundingBox();
      const x=area.x+area.width/2,y=area.y+area.height/2;
      const points=(dx,dy)=>[{x:x-dx,y:y+dy,id:1},{x:x+dx,y:y-dy,id:2}];
      const before=await m.locator('canvas').screenshot();
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(24,0)});
      for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(24+i*6,i*3)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
      assert.equal(await m.getAttribute('data-pose'),'free');assert.ok(!before.equals(await m.locator('canvas').screenshot()));
    }
    await m.locator('.relief-lift-toggle').tap();await m.locator('[data-pose="edge"]').tap();
    assert.equal(await m.locator('.relief-lift').inputValue(),'100');
    await m.locator('canvas').focus();await m.locator('canvas').press('Home');
    assert.equal(await m.getAttribute('data-pose'),'wheel');
    await close(phone);await phone.close();
  }
  const off=await browser.newPage();await trackContexts(off,true);await ready(off,url);const f=await open(off);
  assert.equal(await f.getAttribute('data-renderer'),'fallback');assert.ok(await f.locator('.relief-diagram svg').isVisible());
  await f.locator('.relief-planet').selectOption('Venus');assert.match(await f.locator('.relief-reading').innerText(),/Disc II · /);
  await f.locator('.relief-lift-toggle').click();await off.waitForFunction(()=>document.querySelector('.relief-lift').value==='100');
  assert.equal(await f.locator('[data-pose="leaf"]').isDisabled(),true);
  await dateControl(f);await close(off);await off.close();
  assert.deepEqual(errors,[]);console.log(engine,'desktop, 320px, 390px, disabled-WebGL cutaway passed');
},engine);
