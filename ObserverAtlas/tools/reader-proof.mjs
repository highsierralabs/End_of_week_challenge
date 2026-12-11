import {withPlate,ready} from './browser.mjs';import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const pictures=process.argv.includes('--pictures');if(pictures)await mkdir('shots',{recursive:true});
const sheets={globe:'.cg',returns:'.rc',saturn:'.sa',notebook:'.nb',field:'.sky-wide',sights:'.sl-map',register:'.rg-field',eyepiece:'.ey-bench',transit:'[data-tr="sky"]',walk:'.sw-settings',cabinet:'[data-study=phase]',planes:'[data-study=inclination]',proportions:'[data-study=scale]',almanac:'.alm',press:'.print-form',kit:'#kit form, #kit svg, #kit button',relief:'.relief-planet'};
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium'])await withPlate(async(b,url)=>{
 const page=await b.newPage({viewport:{width:1280,height:860},reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await ready(page,url);
 await page.locator('#guide').click();if(pictures)await page.screenshot({path:'shots/reader-'+engine+'.png'});
 for(const [plate,selector] of Object.entries(sheets)){
  await page.locator('#reader [data-plate="'+plate+'"]').click();await page.locator('dialog[open] '+selector.split(', ').join(', dialog[open] ')).first().waitFor();
  if(plate==='proportions')assert.equal(await page.locator('[data-study=scale]').getAttribute('aria-selected'),'true');
  while(await page.locator('dialog[open]').count())await page.keyboard.press('Escape');await page.locator('#guide').click();
 }
 await page.keyboard.press('Escape');await page.locator('#planet').selectOption('Jupiter');await page.locator('#date').fill('1991-03-24');await page.locator('#guide').click();await page.locator('[data-tab=observations]').click();
 for(const n of [0,1,2]){
  await page.locator('[data-tour="'+n+'"]').click();await page.locator('.rd-bookmark:not([hidden])').waitFor();assert.match(await page.locator('.rd-bookmark small').innerText(),/1 OF 3/i);
  for(let i=0;i<3;i++){
   await page.locator('.rd-bookmark summary').click();assert.ok(await page.locator('.rd-bookmark details').evaluate(d=>d.open));
   if(n===0&&i===2){await page.locator('[data-mode=fixed]').click();assert.match(await page.locator('[data-shift]').innerText(),/29.8/)}
   if(n===1&&i!==2)assert.equal(await page.locator('[data-ey=dateInput]').inputValue(),i?'2025-03-17':'2024-10-01');
   if(n===2&&i===0){assert.equal(await page.locator('[aria-label="Cabinet specimen"]').inputValue(),'Jupiter');assert.equal(await page.locator('[data-measure]').inputValue(),'Earth')}
   if(n===2&&i===1)await page.locator('[data-preset=earth]').click();
   await page.locator('[data-move=forward]').click();
   if(i<2)await page.waitForFunction(i=>document.querySelector('.rd-bookmark small')?.textContent.includes('Observation '+i),i+2);
  }
  await page.locator('#reader[open]').waitFor();assert.equal(await page.locator('#date').inputValue(),'1991-03-24');assert.equal(await page.locator('#planet').inputValue(),'Jupiter');
 }
 await page.setViewportSize({width:320,height:698});await page.locator('[data-tab=handling]').click();await page.locator('[data-tab=observations]').click();await page.locator('[data-tour="0"]').click();
 assert.ok(await page.locator('.rd-bookmark').evaluate(x=>x.scrollWidth<=x.clientWidth+1));await page.locator('[data-move=leave]').click();await page.locator('#reader[open]').waitFor();assert.deepEqual(errors,[]);await page.close();console.log(engine+' guide PASS · 17 contents destinations, three complete guided routes, original clock restored, narrow exit')
},engine);
