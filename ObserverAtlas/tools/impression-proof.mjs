import {withPlate,ready} from './browser.mjs';import {readFile,mkdir,writeFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const pics=process.argv.includes('--pictures');if(pics)await mkdir('shots',{recursive:true});
for(const engine of process.argv.includes('--all')?['chromium','firefox','webkit']:['chromium']){
 await withPlate(async(b,url)=>{
 const p=await b.newPage({viewport:{width:1366,height:850},acceptDownloads:true});await ready(p,url);await p.locator('#openPress').click();await p.locator('[name=observer]').fill('A. Reader');const note='<test> & "Mars doubles back"';await p.locator('[name=note]').fill(note);
 await p.waitForFunction(()=>document.querySelector('.press-status').textContent==='Ready to print.'&&document.querySelector('.print-preview').naturalWidth>0);if(pics)await p.screenshot({path:'shots/printing-room-'+engine+'.png'});
 async function download(label){let result=p.waitForEvent('download');await p.getByRole('button',{name:label}).click();const d=await result;const buffer=await readFile(await d.path());await d.delete();return buffer}
 const svg=(await download('Save engraved SVG')).toString('utf8');assert.ok(svg.includes('&lt;test&gt;'));assert.ok(svg.includes('data:font/')||svg.includes('base64,d09GMg'));assert.ok(svg.includes('data:image/webp;base64,'));
 const png=await download('Save large PNG');assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),4410);assert.equal(png.readUInt32BE(20),3045);if(pics)await writeFile('shots/print-export.png',png);
 const off=await b.newContext({offline:true,viewport:{width:1100,height:760}});const isolated=await off.newPage(),network=[];isolated.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
 await isolated.goto('data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'));const meta=await isolated.locator('metadata').textContent();assert.equal(JSON.parse(meta).note,note);assert.equal(await isolated.locator('parsererror').count(),0);assert.deepEqual(network,[]);await off.close();
 await p.locator('[name=ink]').selectOption('umber');await p.getByRole('button',{name:'Save engraved SVG'}).waitFor();assert.ok((await download('Save engraved SVG')).toString().includes('filter="url(#umber)"'));
 await p.locator('#closePress').click();let linked=new URL(url);linked.hash='at=1999-07-11T12%3A34%3A56.789Z&world=Uranus&orbits=all';await p.goto('about:blank');await ready(p,linked.href);assert.equal(await p.locator('#date').inputValue(),'1999-07-11');assert.equal(await p.locator('#planet').inputValue(),'Uranus');await p.close();
 console.log('impression: PASS '+engine+' (SVG opens offline, note stays text, 4410 x 3045 PNG, sepia ink and dated link)');
 },engine)
}
