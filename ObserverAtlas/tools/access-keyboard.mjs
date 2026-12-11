import {withPlate,ready} from './browser.mjs';import assert from 'node:assert/strict';
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium'])await withPlate(async(b,url)=>{
 const p=await b.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});await ready(p,url);
 // Start keyboard navigation at the document boundary, as though arriving from the address bar.
 await p.keyboard.press('Tab');
 assert.equal(await p.locator(':focus').textContent(),'Skip to the orrery');await p.keyboard.press('Tab');await p.keyboard.press('Enter');assert.equal(await p.locator(':focus').getAttribute('id'),'play');assert.equal(new URL(p.url()).hash,'');
 await p.locator('#openPress').focus();await p.keyboard.press('Enter');await p.locator('#printing-room[open]').waitFor();await p.locator('#openKit').focus();await p.keyboard.press('Enter');
 await p.getByRole('dialog',{name:'The Paper Volvelle',exact:true}).waitFor();assert.equal(await p.getByRole('dialog',{name:'The Paper Volvelle',exact:true}).count(),1);await p.keyboard.press('Escape');await p.waitForFunction(()=>document.activeElement?.id==='openKit');await p.keyboard.press('Escape');await p.waitForFunction(()=>document.activeElement?.id==='openPress');
 await p.setViewportSize({width:640,height:400});await p.locator('#openRegister').click();await p.locator('[data-rg=choose]').waitFor();await p.locator('#register-dialog').evaluate(el=>{el.scrollTop=el.scrollHeight});const box=await p.locator('#closeRegister').boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=400);await p.locator('#closeRegister').click();
 await p.locator('#show-cabinet').click();await p.locator('#openEyepiece').click();await p.locator('[data-ey=dateInput]').fill('2025-03-17');await p.locator('[data-ey=dateInput]').press('Tab');assert.match(await p.locator('[data-ey=dateLabel]').textContent(),/17 Mar/);
 if(engine==='chromium'){await p.emulateMedia({forcedColors:'active'});await p.keyboard.press('Escape');await p.keyboard.press('Escape');await p.locator('#guide').click();assert.ok(await p.getByRole('dialog',{name:'A reader’s guide'}).isVisible());await p.keyboard.press('Escape')}
 await p.close();console.log(engine+' keyboard PASS · skip controls, nested focus return, labelled dialogs, magnified close control, native eyepiece date')
},engine)
