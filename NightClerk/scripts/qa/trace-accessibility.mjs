import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';
const site=await serve();
// Compare the actual rendered glyph with a second capture of its exact backdrop.
// Edge antialiasing yields partial pixels, so report both p90 and strong pixel count.
async function pixels(page,region,selector){
  const box=page.locator(region).first();
  const before=await box.screenshot({animations:'disabled',scale:'css'});
  const style=await page.addStyleTag({content:selector+'{visibility:hidden !important}'});
  const after=await box.screenshot({animations:'disabled',scale:'css'});
  await style.evaluate(el=>el.remove());
  return page.evaluate(async ([on,off])=>{
    async function decode(encoded){
      const im=new Image();
      im.src='data:image/png;base64,'+encoded;
      await im.decode();
      const canvas=document.createElement('canvas');
      canvas.width=im.width;canvas.height=im.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(im,0,0);
      return ctx.getImageData(0,0,im.width,im.height).data;
    }
    const [a,b]=await Promise.all([decode(on),decode(off)]);
    const gamma=Array.from({length:256},(_,n)=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
    const Y=(data,i)=>gamma[data[i]]*.2126+gamma[data[i+1]]*.7152+gamma[data[i+2]]*.0722;
    let high=0,changed=0,peak=1; const ratios=[];
    for(let i=0;i<a.length;i+=4) {
      if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2]) continue;
      const l=Y(a,i),r=Y(b,i);
      const ratio=(Math.max(l,r)+.05)/(Math.min(l,r)+.05);
      if(ratio>=3) high++;
      peak=Math.max(peak,ratio); changed++;ratios.push(ratio);
    }
    ratios.sort((x,y)=>x-y);
    return {changed,high,peak:Number(peak.toFixed(2)),p90:Number((ratios[Math.floor(.9*ratios.length)]??1).toFixed(2))};
  },[before.toString('base64'),after.toString('base64')]);
}

async function enter(page,selector) {
  await page.locator(selector).first().press('Enter');
}

async function auditControls(page) {
  const slider=page.getByRole('slider',{name:'Inspect recording time'});
  assert.match(await slider.getAttribute('aria-valuetext'),/North head.*South head/i);
  const result=page.locator('.nt-result');
  assert.equal(await result.getAttribute('role'),'status');
  assert.equal(await result.locator('dd').count(),3);
  await enter(page,'.nc-paper-panel summary');
  assert.ok(await page.locator('.nc-paper-panel li').count()>0);
  await enter(page,'.nc-rec-description>summary');
  assert.match(await page.locator('.nc-rec-description').innerText(),/North head/);
  await enter(page,'.nc-rec-zoom [data-factor="4"]');
  assert.equal(await page.getByRole('button',{name:'Zoom 4 times'}).getAttribute('aria-pressed'),'true');
  await slider.press('End');
  assert.match(await page.locator('.nc-rec-ref-time').textContent(),/before window/);
  assert.equal(await slider.getAttribute('aria-valuenow'),await slider.getAttribute('aria-valuemax'));
  const focus=await slider.evaluate(el=>{
    const s=getComputedStyle(el);
    return el===document.activeElement && el.matches(':focus-visible') && s.outlineStyle!=='none' && parseFloat(s.outlineWidth)>=2;
  });
  assert.ok(focus,'Keyboard time probe has a visible focus indicator.');
  await page.locator('.nc-replay-play').press('Enter');
  assert.equal(await page.locator('.nc-rec-playing').count(),1);
  assert.equal(await page.locator('.nc-rec-tracebox').first().evaluate(el=>getComputedStyle(el,'::before').display),'none');
  await page.getByRole('button',{name:'Pause capture'}).press('Enter');
}

async function reflow(page) {
  // Double the app's explicit 16px root. A percentage here can instead
  // resolve against the engine's configured default font size.
  await page.addStyleTag({content:'html{font-size:32px!important}'});
  await page.waitForFunction(()=>getComputedStyle(document.documentElement).fontSize==='32px');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const result=await page.evaluate(()=>{
    const rec=document.querySelector('.nc-rec'),bounds=rec.getBoundingClientRect(),clipped=[];
    const active=rec.querySelectorAll('button,select,input,summary,h3,.nc-rec-reading,.nc-rec-time');
    for(const el of active){
      const box=el.getBoundingClientRect();
      if(box.width && (box.left<bounds.left-1 || box.right>bounds.right+1)) clipped.push(el.getAttribute('aria-label')||el.textContent.trim());
    }
    return {rootFont:getComputedStyle(document.documentElement).fontSize,pageFits:document.documentElement.scrollWidth<=innerWidth,clipped};
  });
  assert.equal(result.rootFont,'32px');
  assert.equal(result.pageFits,true);
  assert.deepEqual(result.clipped,[]);
}

async function auditPalette(browser,name,forced,scheme){
  const context=await browser.newContext({viewport:{width:320,height:720},reducedMotion:'reduce',colorScheme:scheme,forcedColors:forced?'active':'none'});
  try {
    const page=await context.newPage();
    await page.goto(site.url+'?night=000001I');
    assert.equal(await page.evaluate(()=>matchMedia('(forced-colors:active)').matches),forced);
    const drawer=page.locator('.reading[data-id=outpost]');
    await drawer.locator(':scope > summary').press('Enter');
    const offer=drawer.getByRole('button',{name:/^Lay .* on recorder$/});
    await offer.press('Enter');
    assert.equal(await offer.getAttribute('aria-pressed'),'true');
    assert.ok(await page.locator('.nc-paper-panel strong').evaluate(el=>el===document.activeElement));
    const plot=page.getByRole('slider',{name:'Inspect recording time'});
    await enter(page,'.nc-rec-compare>summary');
    await enter(page,'.nc-rec-overlay');
    await enter(page,'.nc-threshold>summary');
    await page.locator('.nt-rule').waitFor({state:'attached'});
    await plot.press('Home');await plot.press('PageDown');
    await enter(page,'.nc-rec-set-pin');await plot.press('PageDown');
    const area='.nc-rec-ch0 .nc-rec-tracebox';
    const glyphs={
      A:[area,'.nc-rec-ch0 .nc-rec-ink'],B:[area,'.nc-rec-ch1 .nc-rec-ink'],
      threshold:[area,'.nt-rule'],cursor:[area,'.nc-rec-crosshair'],
      pin:[area,'.nc-rec-pinmark'],paperBand:[area,'.nc-paper-band'],issued:['.wt-track','.wt-mark']
    };
    const contrast={};
    for(const [key,[region,selector]] of Object.entries(glyphs)) {
      const stats=await pixels(page,region,selector);
      // Fractional positions can antialias the same one-pixel cursor across
      // two columns. Require a run of strong pixels from the rendered mark.
      const minimum=['A','B','threshold','issued','paperBand'].includes(key)?20:7;
      assert.ok(stats.high>=minimum,name+' '+scheme+' '+key+' '+JSON.stringify(stats));
      contrast[key]=stats.p90;
    }
    const style=await page.locator('.nc-rec-ink').evaluateAll(paths=>paths.map(path=>getComputedStyle(path).strokeDasharray));
    assert.equal(style[0],'none');
    assert.notEqual(style[1],'none');
    await auditControls(page);
    await reflow(page);
    console.log(name,forced?'forced colors':'normal colors',scheme,'90th-percentile changed-pixel contrast',JSON.stringify(contrast));
  } finally {await context.close();}
}

// This pass reaches the controls from the document start by ordinary Tab or
// Shift+Tab, including the return from the lower evidence drawer to the plot.
async function keyboardRoute(browser) {
  const page=await browser.newPage({viewport:{width:320,height:720},forcedColors:'active',reducedMotion:'reduce'});
  try {
    await page.goto(site.url+'?night=C-0000004');
    async function reach(selector,backward=false) {
      for(let i=0;i<80;i++){
        if(await page.evaluate(sel=>document.activeElement.matches(sel),selector)) return;
        await page.keyboard.press(backward?'Shift+Tab':'Tab');
      }
      throw Error('Keyboard could not reach '+selector);
    }
    await reach('.reading[data-id=clock] > summary');await page.keyboard.press('Enter');
    await page.locator('.reading[data-id=clock] .nc-paper-offer').waitFor();
    await reach('.reading[data-id=clock] .nc-paper-offer');await page.keyboard.press('Enter');
    await page.locator('.nc-paper-panel').waitFor();
    assert.ok(await page.locator('.nc-paper-panel strong').evaluate(el=>el===document.activeElement));
    const box='.nc-rec-ch0 .nc-rec-tracebox';
    for(const cls of ['.nc-paper-window','.nc-paper-required']){
      const contrast=await pixels(page,box,cls);
      assert.ok(contrast.high>=5 && contrast.p90>=3,cls+' '+JSON.stringify(contrast));
    }
    await reach('.nc-rec-zoom [data-factor="2"]',true);await page.keyboard.press('Enter');
    await reach('.nc-rec-plot');await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.nc-rec-plot').getAttribute('aria-valuenow'),'1');
    await reach('.nc-paper-panel summary');await page.keyboard.press('Enter');
    assert.match(await page.locator('.nc-paper-panel ul').innerText(),/Open aperture.*Required interval/s);
    await reach('.nc-paper-clear');await page.keyboard.press('Enter');
    assert.ok(await page.locator('.nc-rec-plot').evaluate(el=>el===document.activeElement));
  } finally {await page.close();}
}

try {
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    const browser=await engine.launch();
    try {
      for(const forced of [false,true]) for(const scheme of ['light','dark']) await auditPalette(browser,name,forced,scheme);
      if(name==='chromium') await keyboardRoute(browser);
    } finally {await browser.close();}
  }
  console.log('PASS rendered evidence in three engines, light and dark preferences, forced palettes, reduced-motion replay, 320px keyboard access and 200% root text.');
} finally {await site.close();}
