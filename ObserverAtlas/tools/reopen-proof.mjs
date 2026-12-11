import {withPlate,ready} from './browser.mjs';
import assert from 'node:assert/strict';

const rows=[
  ['#show-cabinet','#openSaturn','#saturn-dialog','.sa-main'],
  ['','#openRegister','#register-dialog','.rg-field'],
  ['#openRegister','#openGlobe','#globe-dialog','.cg'],
  ['','#openRelief','#relief-dialog','.relief-planet'],
  ['','#expandChart','#wide-chart','.sky-wide'],
  ['','#show-cabinet','#cabinet-dialog','[data-study=phase]'],
  ['#show-cabinet','#openEyepiece','#eyepiece-dialog','.ey-bench'],
];
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium'])await withPlate(async(b,u)=>{
  const p=await b.newPage({viewport:{width:1250,height:840},reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  for(const [parent,opener,dialog,mark] of rows){
    await ready(p,u);if(parent)await p.locator(parent).click();
    // Deliver close followed by activation before the browser posts its native close event.
    await p.locator(opener).click();await p.locator(dialog+' '+mark).first().waitFor();
    await p.evaluate(([d,o])=>{document.querySelector(d).close();document.querySelector(o).click()},[dialog,opener]);
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
    assert.ok(await p.locator(dialog).evaluate(d=>d.open),engine+' '+opener+' should be reopened');
    await p.locator(dialog+' '+mark).first().waitFor({timeout:4500});
    await p.keyboard.press('Escape');await p.waitForFunction(d=>!document.querySelector(d).open,dialog);
    console.log(engine+' reopened '+opener);
  }
  assert.deepEqual(errors,[]);await p.close()
},engine);
