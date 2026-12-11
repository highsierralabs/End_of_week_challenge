import {withPlate,ready} from './browser.mjs';import assert from 'node:assert/strict';
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium'])await withPlate(async(b,url)=>{
 const p=await b.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await ready(p,url);
 let allow,found;const intercepted=new Promise(r=>found=r),delay=new Promise(r=>allow=r);
 await p.route(/\/assets\/sightline-[^/]+\.js$/,async r=>{found();await delay;await r.continue()});
 await p.locator('#openSights').click();await Promise.race([intercepted,new Promise((_,r)=>{const t=setTimeout(()=>r(Error('No delayed sightline chunk')),5000);t.unref()})]);await p.locator('#closeSights').click();allow();
 await p.locator('#openSights').click();await p.locator('#sightlines [data-mode=fixed]').click();await p.locator('#closeSights').click();await p.waitForFunction(()=>!document.querySelector('#sightlines').childElementCount);assert.equal(await p.locator('#sightlines').innerHTML(),'');
 await p.locator('#show-cabinet').click();await p.route(/\/assets\/eyepiece-[^/]+\.js$/,r=>r.abort());
 await p.locator('#openEyepiece').click();await p.locator('#eyepiece .edition-error').waitFor();assert.match(await p.locator('#eyepiece .edition-error a').getAttribute('href'),/world=Mars/);await p.locator('#closeEyepiece').click();await p.locator('#closeCabinet').click();
 await p.locator('#nextDay').click();assert.equal(await p.locator('#date').inputValue(),'2022-12-09');
 await p.locator('#zoomIn').click();await p.locator('#zoomIn').click();assert.match(await p.locator('.world[data-planet=Mars] image').getAttribute('href'),/\.\/art\//);await p.locator('#home').click();assert.match(await p.locator('.world[data-planet=Mars] image').getAttribute('href'),/miniatures/);
 assert.deepEqual(errors,[]);await p.close();console.log(engine+' lazy leaves PASS · close during fetch, reopen, failed module fallback, live main clock, high-resolution engravings')
},engine);
