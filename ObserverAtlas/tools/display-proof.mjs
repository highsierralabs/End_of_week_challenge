import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {withPlate,ready} from './browser.mjs';
const path='.cache/display';await mkdir(path,{recursive:true});
await withPlate(async(browser,url)=>{
  for(const scheme of ['light','dark']){
    const p=await browser.newPage({viewport:{width:1280,height:820},forcedColors:'active',colorScheme:scheme,reducedMotion:'reduce'});
    await ready(p,url);
    assert.ok(await p.evaluate(()=>matchMedia('(forced-colors: active)').matches&&matchMedia('(prefers-reduced-motion: reduce)').matches));
    const tree=await p.locator('body').ariaSnapshot();
    for(const phrase of ['The Planetary Orrery','Turn the date rim','Mars','Time controls','Fold leaf','Earth sight'])assert.ok(tree.includes(phrase),phrase);
    await p.locator('#instrument').screenshot({path:path+'/spread-'+scheme+'.png'});
    const date=p.locator('#date');await date.fill('2022-10-30');await date.dispatchEvent('change');
    await p.locator('#openRule').focus();await p.keyboard.press('Enter');await p.locator('#rule-reading .sr-pin').focus();await p.keyboard.press('Enter');
    await date.fill('2022-12-08');await date.dispatchEvent('change');
    await p.waitForFunction(()=>document.querySelector('.sr-pin-note')?.textContent.includes('9.43° west'));
    assert.match(await p.locator('#rule-reading').ariaSnapshot(),/9\.43° west/);
    await p.locator('#expandChart').focus();await p.keyboard.press('Enter');const chart=p.locator('#chart-wide');
    await chart.getByRole('slider',{name:'Date along this fixed star field'}).waitFor();
    await chart.screenshot({path:path+'/chart-'+scheme+'.png'});
    const ruler=chart.getByRole('slider',{name:'Date along this fixed star field'});await ruler.focus();
    const before=await date.inputValue();await p.keyboard.press('End');assert.notEqual(await date.inputValue(),before);
    await p.keyboard.press('Escape');
    await p.locator('#show-cabinet').focus();await p.keyboard.press('Enter');await p.locator('[data-study=phase]').waitFor();
    const mat=await p.locator('.ca-mat').evaluate(e=>getComputedStyle(e).fill);
    assert.equal(mat,'rgb(245, 234, 208)','engraved labels need an opaque paper ground in system colours');
    await p.locator('#cabinet').screenshot({path:path+'/cabinet-'+scheme+'.png'});
    await p.setViewportSize({width:320,height:256});assert.ok(await p.locator('#cabinet').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await p.locator('[data-study=inclination]').focus();await p.keyboard.press('Enter');
    const tab=p.locator('[data-study=inclination]');assert.equal(await tab.getAttribute('aria-selected'),'true');
    await p.keyboard.press('Tab');await p.waitForFunction(()=>{const el=document.activeElement,r=el.getBoundingClientRect();return r.top>=0&&r.top<innerHeight&&r.bottom>0});
    await p.keyboard.press('Escape');await p.close();
    console.log(scheme+' palette: spread, date, bearing, chart ruler, cabinet, reduced motion, focus and 320 × 256 CSS pixel reflow passed.');
  }
});
