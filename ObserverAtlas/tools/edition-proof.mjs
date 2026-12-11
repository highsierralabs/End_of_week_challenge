import {withPlate,ready} from './browser.mjs';
import assert from 'node:assert/strict';
const worlds=['Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune'];
const dates=['1800-01-01','1850-04-20','1900-03-01','2000-02-29','2009-09-04','2022-12-08','2025-03-23','2050-12-31'];
const engines=process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium'];
for(const engine of engines)await withPlate(async(b,url)=>{
 const p=await b.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'}),err=[],net=new Set(),bad=[];
 p.on('pageerror',e=>err.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.add(new URL(r.url()).origin)});p.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()])});
 await ready(p,url);
 for(let k=0;k<8;k++){
  const time=dates[k],world=worlds[k];await p.locator('#date').fill(time);await p.locator('#planet').selectOption(world);
  assert.equal(await p.locator('#bodyName').textContent(),world);
  const hash=new URLSearchParams({at:time+'T00:00:00.000Z',world,orbits:'all'}).toString();
  await p.locator('#openRegister').click();await p.locator('[data-rg=choose]').waitFor();const name=await p.locator('[data-rg=name]').textContent();
  if(world==='Earth')assert.match(await p.locator('[data-rg=actual]').innerText(),/Earth is the observer/);
  else {assert.ok(name);assert.match(await p.locator('[data-rg=actual]').innerText(),new RegExp(world+' is in'))}
  await p.locator('#openGlobe').click();await p.locator('.cg').waitFor();await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.locator('#openAlmanac').click();await p.locator('[data-alm=day]').waitFor();assert.equal(await p.locator('[data-alm=day]').inputValue(),time);
  await p.locator('#almanac button[data-world="'+world+'"]').click();assert.equal(await p.locator('#planet').inputValue(),world);assert.equal(await p.locator('#date').inputValue(),time);
  if(k%2===0){await p.locator('#fold').click();await p.locator('#unfold').click();await p.locator('#fold').waitFor()}
  await p.locator('#openPress').click();await p.locator('.print-form').waitFor();await p.locator('#closePress').click();
  if(k===0||k===7){await p.goto('about:blank');await ready(p,url+'#'+hash);assert.equal(await p.locator('#planet').inputValue(),world);assert.equal(await p.locator('#date').inputValue(),time)}
 }
 await p.locator('#inner').click();assert.equal(await p.locator('#planet').inputValue(),'Mars');await p.locator('#planet').selectOption('Neptune');assert.equal(await p.locator('#all').getAttribute('aria-pressed'),'true');
 await p.setViewportSize({width:360,height:740});await p.locator('#nearPlanet').selectOption('Earth');await p.locator('#seeSky').click();await p.locator('.sky-earth-action').first().click();assert.equal(await p.locator('#nearPlanet').inputValue(),'Mars');
 assert.deepEqual(err,[]);assert.deepEqual(bad,[]);assert.deepEqual([...net],[new URL(url).origin]);assert.equal(await p.evaluate(async()=>'serviceWorker' in navigator?(await navigator.serviceWorker.getRegistrations()).length:0),0);
 await p.close();const plain=await b.newContext({javaScriptEnabled:false}),staticPage=await plain.newPage();await staticPage.goto(url);assert.ok(await staticPage.getByRole('heading',{name:'The Observer’s Atlas'}).isVisible());assert.ok(await staticPage.locator('noscript img').evaluate(i=>i.complete&&i.naturalWidth>0));assert.ok(await staticPage.getByRole('link',{name:'download the reference tables'}).isVisible());await plain.close();console.log(engine+' reader journeys PASS · eight planets and dates, Earth, regional and numeric sheets, date return, no external requests or unrequested service worker')
},engine);
