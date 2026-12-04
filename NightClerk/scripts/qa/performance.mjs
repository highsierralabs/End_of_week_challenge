import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

// Three independent cold visits on localhost. The preview server sends identity
// encoding. These measurements describe this browser and host, not CDN behavior.
const site=await serve();
const samples=[];
let browser;
async function tapToFrame(page,selector,resultSelector,expectedText) {
  await page.evaluate(({selector,resultSelector,expectedText})=>{
    window.qaFrameMs=null;
    document.querySelector(selector).addEventListener('click',()=>{
      const start=performance.now();
      const observer=new MutationObserver(()=>{
        if(document.querySelector(resultSelector)?.textContent!==expectedText) return;
        observer.disconnect();
        requestAnimationFrame(()=>requestAnimationFrame(()=>{window.qaFrameMs=performance.now()-start;}));
      });
      observer.observe(document,{subtree:true,childList:true,characterData:true});
    },{capture:true,once:true});
  },{selector,resultSelector,expectedText});
  await page.locator(selector).tap();
  await page.waitForFunction(()=>Number.isFinite(window.qaFrameMs));
  return await page.evaluate(()=>Math.round(window.qaFrameMs));
}

async function trial() {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try {
    const page=await context.newPage();
    const session=await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setCacheDisabled',{cacheDisabled:true});
    await session.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1600000/8,uploadThroughput:750000/8});
    await session.send('Emulation.setCPUThrottlingRate',{rate:4});
    await page.addInitScript(()=>{
      window.qaDeskFrame=new Promise(resolve=>{
        const observer=new MutationObserver(()=>{
          if(!document.querySelector('#work-title') || !document.querySelector('#sign')) return;
          observer.disconnect();
          requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())));
        });
        observer.observe(document,{subtree:true,childList:true});
      });
    });
    await page.goto(site.url+'?night=C-00SABLE',{waitUntil:'networkidle'});
    await page.locator('#work-title').waitFor();
    const load=await page.evaluate(async()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const entries=[nav,...performance.getEntriesByType('resource')];
      const sizes={html:0,js:0,css:0,art:0,other:0};
      for(const e of entries) {
        const path=new URL(e.name).pathname;
        const group=e===nav?'html':path.endsWith('.js')?'js':path.endsWith('.css')?'css':path.endsWith('.webp')?'art':'other';
        sizes[group]+=e.encodedBodySize;
      }
      return {deskFrameMs:Math.round(await window.qaDeskFrame),loadMs:Math.round(nav.loadEventEnd),
        requests:entries.length,encodedBodyBytes:Object.values(sizes).reduce((a,b)=>a+b,0),
        resourceTimingTransferBytes:entries.reduce((n,e)=>n+e.transferSize,0),bytesByType:sizes};
    });
    assert.ok(load.bytesByType.art>0 && load.bytesByType.js>0 && load.bytesByType.css>0 && load.bytesByType.html>0);
    const summary='.reading[data-id="outpost"] > summary';
    const openReadingMs=await tapToFrame(page,summary,'#read-count','1 / 4 read');
    await page.getByRole('radio',{name:'Dawn watchlist'}).tap();
    const signToNextSlipMs=await tapToFrame(page,'#sign','.docket .count','1 / 5 signed');
    return {...load,openReadingMs,signToNextSlipMs};
  } finally {await context.close();}
}

try {
  browser=await chromium.launch();
  console.log('Chromium '+browser.version()+'; 390×844 CSS px, DPR 2, CDP 4× CPU slowdown, 80 ms network latency, 1.6 Mbps down / 0.75 Mbps up; uncached HTTP localhost, no server compression.');
  for(let i=0;i<3;i++) {
    const sample=await trial();
    samples.push(sample);
    console.log('Cold visit '+(i+1),JSON.stringify(sample));
  }
  const medians={};
  for(const metric of ['deskFrameMs','loadMs','openReadingMs','signToNextSlipMs']) {
    medians[metric]=samples.map(sample=>sample[metric]).sort((a,b)=>a-b)[1];
  }
  console.log('Medians of three lab visits',JSON.stringify(medians));
  console.log('Frame timings end on the second animation frame after the relevant DOM update. Transfer sizes are Resource Timing values; encoded body sizes exclude headers.');
} finally {await browser?.close();await site.close();}
