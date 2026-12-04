// Cold lab measurements. Supply the station URL, including the trailing slash.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

if(!process.argv[2]) throw Error('Pass the station directory URL.');
const station=new URL(process.argv[2]);
if(!['https:','http:'].includes(station.protocol) || !station.pathname.endsWith('/')) throw Error('Expected an HTTP(S) station directory.');
const cases=[
  {name:'Duty desk',address:new URL('?night=0000VSN',station).href,ready:'#work-title',control:'#sign'},
  {name:'Second-reader worksheet',address:new URL('reader.html?night=J-0000020',station).href,ready:'article fieldset',control:'#receipt'}
];
const browser=await chromium.launch();
try {
  for(const route of cases) {
    const runs=[];
    for(let n=0;n<3;n++) {
      const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},
        deviceScaleFactor:2,serviceWorkers:'block'});
      try {
        const page=await context.newPage();
        const cdp=await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
        await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,
          downloadThroughput:1600000/8,uploadThroughput:750000/8});
        await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
        await page.addInitScript(({ready,control})=>{
          window.stationUsable=new Promise(resolve=>{
            const observer=new MutationObserver(()=>{
              if(!document.querySelector(ready) || !document.querySelector(control)) return;
              observer.disconnect();
              requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(performance.now())));
            });
            observer.observe(document,{childList:true,subtree:true});
          });
        },route);
        await page.goto(route.address,{waitUntil:'networkidle'});
        const result=await page.evaluate(async()=>{
          const usable=Math.round(await window.stationUsable);
          const requests=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
            .filter(row=>row.name.startsWith(location.origin+'/'));
          return {usableMs:usable,requests:requests.length,
            encodedBytes:requests.reduce((sum,r)=>sum+r.encodedBodySize,0),
            decodedBytes:requests.reduce((sum,r)=>sum+r.decodedBodySize,0)};
        });
        assert.ok(result.encodedBytes>0 && result.decodedBytes>0);
        if(route.name==='Duty desk') {
          await page.locator('.reading[data-id=clock] > summary').tap();
          await page.locator('details.reading[data-id=clock][data-seen=true]').waitFor();
        } else {
          await page.locator('fieldset').first().locator('input[value=watch]').tap();
          await page.getByText('1 of 5 calls entered.').waitFor({state:'attached'});
        }
        runs.push(result);
      } finally {await context.close();}
    }
    const median=runs.map(run=>run.usableMs).sort((a,b)=>a-b)[1];
    console.log(route.name+': '+JSON.stringify(runs)+'; median usable '+median+' ms.');
  }
} finally {await browser.close();}
