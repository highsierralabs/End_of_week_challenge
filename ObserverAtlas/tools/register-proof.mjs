import {withPlate,ready} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const pics=process.argv.includes('--pictures');
if(pics)await mkdir('shots',{recursive:true});
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium']){
 await withPlate(async(b,url)=>{
 const page=await b.newPage({viewport:{width:1340,height:860}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));await ready(page,url);const q=k=>page.locator('[data-rg="'+k+'"]');
 assert.match(await page.locator('#openRegister').innerText(),/Taurus/);await page.locator('#openRegister').click();
 await q('choose').waitFor();assert.equal(await q('choose').inputValue(),'Tau');assert.equal(await q('choose').locator('option').count(),88);
 await q('star').selectOption('0');assert.match(await q('reading').innerText(),/RA/);await page.locator('[data-map-focus]').waitFor();
 await q('figure').evaluate(x=>x.decode());if(pics)await page.screenshot({path:'shots/register-'+engine+'.png'});
 await q('index').click();await page.locator('.rg-index [data-symbol="Vir"]').click();assert.equal(await q('choose').inputValue(),'Vir');assert.equal(await q('return').isEnabled(),true);
 await q('choose').selectOption('Ser');await page.locator('[data-map-boundary]').waitFor();assert.match(await q('name').innerText(),/Serpens/);await q('return').click();
 await q('later').click();await page.waitForFunction(()=>document.querySelector('.rg-message')?.textContent.includes('crosses'),{},{timeout:25000});
 const outgoing=await q('choose').inputValue();assert.notEqual(outgoing,'Tau');await q('use').click();assert.equal(await page.locator('#register-dialog').isVisible(),false);assert.notEqual(await page.locator('#date').inputValue(),'2022-12-08');
 await page.locator('#planet').selectOption('Earth');await page.locator('#openRegister').click();await q('choose').waitFor();assert.ok(await q('later').isDisabled());assert.match(await q('actual').innerText(),/observer/);await page.keyboard.press('Escape');
 await page.setViewportSize({width:360,height:790});await page.locator('#nearPlanet').selectOption('Mars');await page.locator('#openRegister').click();await q('choose').waitFor();await q('choose').selectOption('Ori');await q('figure').evaluate(x=>x.decode());assert.equal(await page.locator('#register-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);if(pics)await page.screenshot({path:'shots/register-phone-'+engine+'.png'});
 await page.locator('#closeRegister').click();assert.deepEqual(errors,[]);await page.close();console.log(engine+' register PASS · 88 fields, stars, crossing and clock handoff, Earth, narrow layout')
 },engine)
}
