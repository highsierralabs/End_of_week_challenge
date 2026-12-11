import {withPlate,ready} from './browser.mjs';
import assert from 'node:assert/strict';import {mkdir} from 'node:fs/promises';
const shots=process.argv.includes('--pictures');if(shots)await mkdir('shots',{recursive:true});
await withPlate(async(browser,url)=>{
 const p=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});await ready(p,url);
 assert.equal(await p.title(),'The Observer’s Atlas · A planetary orrery');assert.equal(await p.locator('#date').inputValue(),'2022-12-08');assert.equal(await p.locator('.world:visible').count(),8);
 if(shots){await p.screenshot({path:'shots/desktop.png',fullPage:true});await p.setViewportSize({width:1366,height:768});await p.screenshot({path:'shots/laptop.png',fullPage:true})}
 await p.locator('#nextDay').click();assert.equal(await p.locator('#date').inputValue(),'2022-12-09');
 await p.locator('#prevDay').click();await p.locator('#rate').selectOption('30');await p.locator('#play').click();await p.waitForFunction(()=>document.querySelector('#date').value!=='2022-12-08');await p.locator('#play').click();
 await p.locator('#inner').click();assert.equal(await p.locator('.world:visible').count(),4);await p.locator('#planet').selectOption('Neptune');assert.equal(await p.locator('#bodyName').innerText(),'Neptune');assert.equal(await p.locator('.world:visible').count(),8);
 await p.locator('.world[data-planet="Earth"]').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#planet').inputValue(),'Earth');
 await p.locator('#fold').click();await p.locator('#unfold').click();assert.equal(await p.locator('#unfold').isVisible(),false);
 await p.locator('#tilt').click();await p.locator('#zoomIn').click();await p.locator('#home').click();
 await p.locator('#guide').click();await p.locator('#lesson').click();assert.equal(await p.locator('#planet').inputValue(),'Mars');
 await p.locator('.dial-target').focus();await p.keyboard.press('ArrowLeft');assert.equal(await p.locator('#date').inputValue(),'2022-12-07');
 await p.locator('#expandChart').click();assert.equal(await p.locator('#chart-wide svg').first().isVisible(),true);await p.keyboard.press('Escape');
 await p.locator('#openSights').click();await p.getByRole('button',{name:'Pin Earth at sight I'}).click();assert.ok((await p.locator('#sightlines').innerText()).includes('east'));await p.locator('#closeSights').click();
 await p.locator('#show-cabinet').click();await p.locator('#openEyepiece').click();assert.equal(await p.locator('[data-ey=dateInput]').inputValue(),'2025-02-01');await p.locator('#closeEyepiece').click();await p.getByRole('tab',{name:'Orbital planes'}).click();await p.getByRole('tab',{name:'Proportions'}).click();if(shots)await p.screenshot({path:'shots/cabinet.png'});await p.keyboard.press('Escape');
 await p.locator('#date').fill('2050-12-31');await p.locator('#nextDay').click();assert.equal(await p.locator('#date').inputValue(),'2050-12-31');
 await p.close();const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});phone.on('pageerror',e=>errors.push(e.message));await ready(phone,url);
 assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(shots)await phone.screenshot({path:'shots/phone.png',fullPage:true});await phone.locator('#show-cabinet').tap();await phone.getByRole('tab',{name:'Phases'}).tap();await phone.locator('#closeCabinet').tap();await phone.close();
 assert.deepEqual(errors,[]);console.log('smoke: PASS (production copy under /End_of_week_challenge/observer-atlas/, desktop + touch)');
});
