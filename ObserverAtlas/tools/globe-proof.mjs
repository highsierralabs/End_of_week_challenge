import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {withPlate,ready} from './browser.mjs';

const engine=process.argv.find(v=>['chromium','firefox','webkit'].includes(v))??'chromium';
const pictures=process.argv.includes('--pictures'),shots=new URL('../.cache/globe-pictures/',import.meta.url);
if(pictures)await mkdir(shots,{recursive:true});
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function capture(p,name){if(pictures)await p.locator('#globe-dialog').screenshot({path:fileURLToPath(new URL(name+'.png',shots))});}
async function enter(p,touch=false){
  const use=async locator=>touch?locator.tap():locator.click();
  await use(p.locator('#openRegister'));await p.locator('[data-rg="choose"]').waitFor();
  await use(p.locator('#openGlobe'));await p.locator('.cg[data-symbol]').waitFor();await settle(p);
}
async function imagePin(canvas){
  // The centre of the painted vermilion planet is the same pigment on both sides.
  return canvas.evaluate(el=>{
    const img=el.getContext('2d').getImageData(0,0,el.width,el.height),cols=img.width,p=img.data;
    const matching=(x,y)=>{const i=4*(y*cols+x);return p[i]===182&&p[i+1]===94&&p[i+2]===60;};
    let xsum=0,ysum=0,n=0;
    for(let y=2;y<img.height-2;y++)for(let x=2;x<cols-2;x++)if(matching(x,y)&&matching(x-1,y)&&matching(x+1,y)&&matching(x,y-1)&&matching(x,y+1)){xsum+=x;ysum+=y;n++;}
    return n>=5?{x:xsum/n/el.width,y:ysum/n/el.height}:null;
  });
}
async function starValue(plate,prefix){
  return plate.locator('.cg-star').evaluate((s,v)=>[...s.options].find(o=>o.text.startsWith(v+' · ')).value,prefix);
}
await withPlate(async(browser,url)=>{
  const p=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const clear=CanvasRenderingContext2D.prototype.clearRect;window.globePaints=0;
    CanvasRenderingContext2D.prototype.clearRect=function(...args){if(this.canvas.classList.contains('cg-canvas'))window.globePaints++;return clear.apply(this,args);};
  });
  await ready(p,url);await enter(p);
  const plate=p.locator('.cg'),canvas=plate.locator('.cg-canvas'),date=plate.locator('.cg-calendar');
  const pick=plate.locator('.cg-region'),star=plate.locator('.cg-star'),planet=plate.locator('.cg-planet');
  assert.equal(await pick.inputValue(),'Tau');assert.equal(await pick.locator('option').count(),88);
  assert.equal(await date.inputValue(),'2022-12-08');assert.equal(await plate.getAttribute('data-sight'),'near');
  await p.waitForLoadState('networkidle');await settle(p);await capture(p,'outside');
  const before=await imagePin(canvas);assert.ok(before);
  const centre=await plate.locator('.cg-aim').innerText();await plate.locator('[data-side="inside"]').click();await settle(p);
  const after=await imagePin(canvas);assert.ok(after);
  assert.ok(Math.abs(before.x+after.x-1)<.006&&Math.abs(before.y-after.y)<.006,JSON.stringify([before,after]));
  assert.equal(await plate.locator('.cg-aim').innerText(),centre);assert.match(await plate.locator('.cg-explain').innerText(),/east runs left/);
  await capture(p,'inside');
  const frames=await p.evaluate(()=>window.globePaints);await p.waitForTimeout(240);assert.equal(await p.evaluate(()=>window.globePaints),frames);

  await pick.selectOption('Oct');await settle(p);assert.equal(await plate.getAttribute('data-sight'),'far');
  assert.equal(await imagePin(canvas),null);const polar=await canvas.screenshot();
  await plate.locator('.cg-rear').check();await settle(p);assert.ok(!polar.equals(await canvas.screenshot()));
  await pick.selectOption('Ser');await settle(p);assert.equal(await plate.getAttribute('data-symbol'),'Ser');
  await plate.locator('[data-cg="planet"]').click();await settle(p);
  assert.equal(await pick.inputValue(),'Tau');const aimed=await imagePin(canvas);assert.ok(aimed&&Math.abs(aimed.x-.5)<.003);
  const sirius=await starValue(plate,'Sirius');await star.selectOption(sirius);await settle(p);
  assert.match(await plate.locator('.cg-star-reading').innerText(),/Sirius .*mag/);assert.equal(await pick.inputValue(),'CMa');
  // Clear the highlight, then pick the actual catalogue star at the inked centre of the hemisphere.
  await star.selectOption('');await settle(p);
  const bb=await canvas.boundingBox(),rad=Math.min(bb.width*.408,(bb.height-26)/2.47);
  await p.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2-.145*rad);await settle(p);assert.equal(await star.inputValue(),sirius);
  // HYG 4.1 HIP 33977 is a magnitude 3.02 star with no proper name near Sirius.
  const dr=Math.PI/180,delta=(105.7561-101.2872)*dr,d=-23.8333*dr,d0=-16.7161*dr;
  const hx=-Math.cos(d)*Math.sin(delta),hy=-(Math.cos(d0)*Math.sin(d)-Math.sin(d0)*Math.cos(d)*Math.cos(delta));
  await p.mouse.click(bb.x+bb.width/2+rad*hx,bb.y+bb.height/2-.145*rad+rad*hy);await settle(p);
  assert.match(await plate.locator('.cg-star-reading').innerText(),/HIP 33977 .*mag 3.02/);
  await canvas.focus();await canvas.press('ArrowRight');await settle(p);const turned=await plate.locator('.cg-aim').innerText();
  await canvas.press('Shift+ArrowDown');await canvas.press('+');await settle(p);assert.notEqual(await plate.locator('.cg-aim').innerText(),turned);
  await canvas.press('Home');await settle(p);assert.equal(await plate.locator('[data-cg="minus"]').isDisabled(),true);
  const origin=await plate.locator('.cg-aim').innerText();
  await p.mouse.move(bb.x+bb.width*.4,bb.y+bb.height*.45);await p.mouse.down();
  await p.mouse.move(bb.x+bb.width*.60,bb.y+bb.height*.58,{steps:8});await p.mouse.up();await settle(p);
  assert.notEqual(await plate.locator('.cg-aim').innerText(),origin);

  await date.fill('2023-01-01');await settle(p);assert.equal(await p.locator('#date').inputValue(),'2023-01-01');
  await plate.locator('[data-step="7"]').click();assert.equal(await date.inputValue(),'2023-01-08');
  await plate.locator('.cg-range').focus();await plate.locator('.cg-range').press('ArrowRight');await settle(p);
  assert.equal(await date.inputValue(),'2023-01-09');assert.equal(await p.locator('#date').inputValue(),'2023-01-09');
  await planet.selectOption('Earth');await settle(p);assert.equal(await plate.getAttribute('data-sight'),'earth');assert.ok(await plate.locator('[data-cg="planet"]').isDisabled());
  await planet.selectOption('Saturn');await settle(p);assert.equal(await p.locator('#planet').inputValue(),'Saturn');
  await plate.locator('[data-cg="planet"]').click();await settle(p);assert.equal(await plate.getAttribute('data-sight'),'near');
  await date.fill('2050-12-31');await settle(p);assert.ok(await plate.locator('[data-step="7"]').isDisabled());
  await p.locator('#closeGlobe').click();await p.waitForFunction(()=>!document.querySelector('.cg'));
  assert.ok(await p.locator('#register-dialog').evaluate(d=>d.open));assert.equal(await p.evaluate(()=>document.activeElement.id),'openGlobe');
  await p.locator('[data-rg="choose"]').selectOption('UMi');await p.locator('#openGlobe').click();await p.locator('.cg[data-symbol="UMi"]').waitFor();
  await canvas.focus();await canvas.press('Shift+ArrowUp');await settle(p);assert.match(await plate.locator('.cg-explain').innerText(),/north celestial pole.*counterclockwise/);
  await plate.locator('[data-side="inside"]').click();assert.match(await plate.locator('.cg-explain').innerText(),/north celestial pole.*clockwise/);
  await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('.cg'));
  const closed=await p.evaluate(()=>window.globePaints);await p.waitForTimeout(200);assert.equal(await p.evaluate(()=>window.globePaints),closed);
  await p.locator('#closeRegister').click();await p.close();

  for(const width of [320,390]){
    const phone=await browser.newPage({viewport:{width,height:760},hasTouch:true,reducedMotion:'reduce'});
    phone.on('pageerror',e=>errors.push(e.message));await ready(phone,url);await enter(phone,true);
    const m=phone.locator('.cg'),mc=m.locator('.cg-canvas');await capture(phone,'phone-'+width);
    const dims=await phone.locator('#globe-dialog').evaluate(d=>[d.clientWidth,d.scrollWidth]);assert.ok(dims[1]<=dims[0]+1);
    await m.locator('[data-side="inside"]').tap();await settle(phone);assert.equal(await m.getAttribute('data-side'),'inside');
    if(engine==='chromium'&&width===390){
      const cdp=await phone.context().newCDPSession(phone),b=await mc.boundingBox(),x=b.x+b.width/2,y=b.y+b.height*.45;
      const begin=await m.locator('.cg-aim').innerText();
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+42,y:y+18,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle(phone);
      assert.notEqual(await m.locator('.cg-aim').innerText(),begin);
      const pts=dx=>[{x:x-dx,y,id:1},{x:x+dx,y,id:2}];
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pts(21)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pts(34)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();await settle(phone);
      assert.equal(await m.locator('[data-cg="minus"]').isEnabled(),true);
    }
    await m.locator('[data-step="7"]').tap();assert.equal(await m.locator('.cg-calendar').inputValue(),'2022-12-15');
    await phone.locator('#closeGlobe').tap();await phone.locator('#closeRegister').tap();await phone.close();
  }
  assert.deepEqual(errors,[]);console.log(engine,'globe passed: mirror, occlusion, picks, date, shared state, parent focus, idle and responsive layout');
},engine);
