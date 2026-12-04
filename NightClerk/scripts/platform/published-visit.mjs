// Run only against the gallery you intend to verify, after building this release locally.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox} from 'playwright';

if(!process.argv[2]) throw Error('Pass the URL of the assembled gallery, including its trailing slash.');
const gallery=new URL(process.argv[2]);
if(!['http:','https:'].includes(gallery.protocol) || !gallery.pathname.endsWith('/') || gallery.search || gallery.hash) {
  throw Error('Use an HTTP(S) gallery directory URL without a query or fragment.');
}
const station=new URL('night-clerk/',gallery);
const dist=fileURLToPath(new URL('../../dist/',import.meta.url));
const screenshot=fileURLToPath(new URL('../../docs/screenshots/',import.meta.url));
const local=await readdir(dist,{recursive:true,withFileTypes:true});
const files=local.filter(entry=>entry.isFile()).map(entry=>{
  const path=join(entry.parentPath,entry.name);
  const name=relative(dist,path).split(sep).join('/');
  return {url:new URL(name,station),path};
});
files.push({url:new URL('assets/night-clerk.jpg',gallery),path:join(screenshot,'card.jpg')},
  {url:new URL('assets/night-clerk-clip.gif',gallery),path:join(screenshot,'night-clerk.gif')});
let total=0;
for(let i=0;i<files.length;i+=4) {
  const sizes=await Promise.all(files.slice(i,i+4).map(async({url,path})=>{
    const [response,wanted]=await Promise.all([fetch(url,{signal:AbortSignal.timeout(30000)}),readFile(path)]);
    assert.equal(response.status,200,'HTTP response for '+url.pathname);
    const actual=Buffer.from(await response.arrayBuffer());
    assert.ok(wanted.equals(actual),'Published bytes differ from local build at '+url.pathname);
    return actual.length;
  }));
  total+=sizes.reduce((a,b)=>a+b,0);
}
console.log('PASS '+(files.length-2)+' station assets and both gallery images match the local bytes ('+total+' bytes).');

const calls=['watch','file','wake','file','watch'];
function watchStationTraffic(context,requests) {
  context.on('request',request=>{
    const url=new URL(request.url());
    if(['data:','blob:'].includes(url.protocol)) return;
    requests.push({origin:url.origin,path:url.pathname,method:request.method(),query:[...url.searchParams.keys()]});
  });
}
async function visitor(engine,phone) {
  const browser=await engine.launch();
  try {
    const context=await browser.newContext(phone?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:
      {viewport:{width:1440,height:960},reducedMotion:'reduce'});
    const page=await context.newPage();
    const faults=[];
    page.on('pageerror',error=>faults.push(error.message));
    const response=await page.goto(gallery.href);
    assert.equal(response.status(),200);
    const link=page.getByRole('heading',{name:'Night Clerk',exact:true}).getByRole('link');
    const card=page.locator('article').filter({has:link}).locator('img');
    await card.scrollIntoViewIfNeeded();
    const art=await card.evaluate(async image=>{await image.decode();return new URL(image.currentSrc).pathname;});
    assert.ok(art.endsWith(phone?'night-clerk-clip.gif':'night-clerk.jpg'),art);
    const traffic=[];
    watchStationTraffic(context,traffic);
    await link.click();
    await page.locator('#work-title').waitFor();
    assert.equal(new URL(page.url()).pathname,station.pathname);
    await page.locator('.reading[data-id=outpost] > summary').click();
    await page.locator('.nc-margin > summary').click();
    const note='The second station used the relay.';
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.locator('.nc-margin input[type=checkbox]').first().check();
    for(const call of calls) {
      await page.locator('.order').filter({has:page.locator('input[value="'+call+'"]')}).click();
      await page.locator('#sign').click();
    }
    await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    const saving=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save handover'}).click();
    const signed=await readFile(await (await saving).path(),'utf8');
    assert.ok(signed.includes(note));
    await page.getByText('Compare two desks',{exact:true}).click();
    const credit=page.getByRole('link',{name:'Open blank worksheet',exact:true});
    const address=new URL(await credit.getAttribute('href'),page.url());
    assert.equal(address.pathname,new URL('reader.html',station).pathname);
    const independent=await browser.newContext({viewport:{width:390,height:844}});
    watchStationTraffic(independent,traffic);
    const reader=await independent.newPage();
    await reader.goto(address.href);
    await reader.locator('fieldset').last().waitFor();
    assert.equal(await reader.locator('input:checked').count(),0);
    assert.equal(await reader.locator('article .paper').count(),20);
    assert.ok(!(await reader.locator('body').textContent()).includes(note));
    for(const [i,call] of calls.entries()) await reader.locator('fieldset').nth(i).locator('input[value="'+call+'"]').check();
    const receipt=await reader.getByRole('textbox',{name:'Your receipt'}).inputValue();
    await page.getByRole('textbox',{name:'Other desk’s receipt'}).fill(receipt);
    await page.getByRole('button',{name:'Compare calls'}).click();
    await page.getByText('5 of 5 calls match.').waitFor();
    if(!phone) {
      await page.getByRole('button',{name:'Field manual',exact:true}).click();
      await page.getByRole('link',{name:'Open the commissioning bench'}).click();
      await page.getByRole('tab',{name:'Frame drawer'}).click();
      assert.equal(await page.getByRole('tabpanel').locator('[data-condition]').count(),4);
      await page.locator('#cb-back').click();
      await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    }
    if(phone) {
      await page.getByRole('button',{name:'Logbook',exact:true}).click();
      await page.getByRole('button',{name:'Keep station offline'}).click();
      await page.getByText('Station saved for offline visits in this browser.').waitFor();
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      await context.setOffline(true);
      const returnVisit=await context.newPage();
      await returnVisit.goto(station.href);
      await returnVisit.getByRole('heading',{name:'Dawn handover'}).waitFor();
      await returnVisit.goto(address.href);
      await returnVisit.locator('#receipt').waitFor();
      await returnVisit.goto(new URL('commission/',station).href);
      await returnVisit.getByRole('tab',{name:'Frame drawer'}).click();
      assert.equal(await returnVisit.getByRole('tabpanel').locator('[data-condition]').count(),4);
    }
    assert.deepEqual(faults,[]);
    assert.ok(traffic.some(request=>request.path===address.pathname));
    for(const request of traffic) {
      assert.equal(request.origin,station.origin,'Unexpected remote request during play');
      assert.ok(['GET','HEAD'].includes(request.method),'Unexpected request method during play');
      if(request.path.startsWith(station.pathname)) assert.ok(request.query.every(key=>key==='night'),'Unexpected URL field during play');
    }
    console.log('Observed '+traffic.length+' same-origin read requests during the station visit.');
    console.log('PASS '+engine.name()+' '+(phone?'phone profile, animated gallery art and installed offline return':'desktop, reduced-motion gallery art')+
      ', five signed decisions, handover download, fresh second-reader receipt and commissioning bench.');
  } finally {await browser.close();}
}
await visitor(firefox,false);
await visitor(chromium,true);
