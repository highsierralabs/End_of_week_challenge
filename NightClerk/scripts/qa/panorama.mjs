import assert from 'node:assert/strict';
import {mkdir,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {blankShift,SAVE_KEY} from '../../src/core.js';
import {serve} from '../serve.mjs';

const baseline=process.argv.includes('--baseline');
const capture=process.argv.includes('--capture');
const images=new URL('../../shots/panorama/'+(baseline?'before':'after')+'/',import.meta.url);
if (capture) await mkdir(images,{recursive:true});
const site=await serve();
try {
  for (const engine of [chromium,firefox,webkit]) {
    const browser=await engine.launch();
    try {
      const profiles=engine===chromium ?
        [[320,1],[320,3],[390,2],[430,3],[500,2],[640,1],[640,2],[641,1],[1024,1],[1440,2]] :
        [[320,1],[390,2],[1440,1]];
      for (const [width,dpr] of profiles) {
        for (const phase of ['night','dawn']) {
          const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:dpr,
            hasTouch:width<=640,isMobile:width<=640 && engine!==firefox});
          try {
            if (phase==='dawn') {
              const state=blankShift(41207);
              state.calls=Array(5).fill('file');
              await context.addInitScript(({key,state})=>localStorage.setItem(key,JSON.stringify(state)),{key:SAVE_KEY,state});
            }
            const page=await context.newPage();
            const requests=[];
            page.on('request',r=>{if (/\/art\/station-.*\.webp$/.test(r.url())) requests.push(r.url());});
            await page.goto(site.url);
            const image=page.locator('.nc-station--'+phase+' img');
            const info=await image.evaluate(async img=>{
              await img.decode();
              const rect=img.getBoundingClientRect();
              const style=getComputedStyle(img);
              return {url:img.currentSrc, encoded:performance.getEntriesByName(img.currentSrc,'resource')[0]?.encodedBodySize,
                width:rect.width,height:rect.height,position:style.objectPosition,fit:style.objectFit,alt:img.alt};
            });
            const small=!baseline && width<=640 && Math.max(495,width)*dpr<=1080;
            const filename='station-'+phase+(small?'-small':'')+'.webp';
            assert.equal(info.url,site.url+'art/'+filename,engine.name()+' '+width+'px @'+dpr);
            assert.deepEqual(requests,[info.url]);
            const bytes=(await stat(new URL('../../dist/art/'+filename,import.meta.url))).size;
            // Some engines omit transfer sizes. Every invocation starts cold,
            // and the local server sends the file bytes with identity encoding.
            if (info.encoded) assert.equal(info.encoded,bytes);
            assert.equal(info.position,width<=640?'82% 58%':'87% 60%');
            assert.equal(info.fit,'cover');
            assert.ok(info.alt.length>40);
            if (capture && engine===chromium) {
              await page.locator('.banner').screenshot({path:fileURLToPath(new URL(phase+'-'+width+'-'+dpr+'.png',images))});
            }
            console.log(engine.name(),width+'px @'+dpr,phase,filename,bytes+' bytes',info.width+'×'+info.height);
          } finally {await context.close();}
        }
      }
      if (!baseline && engine===chromium) {
        const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true});
        const page=await context.newPage();
        await page.goto(site.url);
        await page.getByRole('button',{name:'Logbook',exact:true}).click();
        await page.getByRole('button',{name:'Keep station offline'}).click();
        await page.getByText('Station saved for offline visits in this browser.').waitFor();
        await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
        await context.setOffline(true);
        await page.reload();
        for (const phase of ['night','dawn']) {
          const url=await page.locator('.nc-station--'+phase+' img').evaluate(async img=>{await img.decode();return img.currentSrc;});
          assert.equal(url,site.url+'art/station-'+phase+'-small.webp');
          if (phase==='night') for (let i=0;i<5;i++) {
            await page.locator('.order').first().click();
            await page.locator('#sign').click();
          }
        }
        await context.close();
      }
    } finally {await browser.close();}
  }
} finally {await site.close();}
console.log('PASS both station exposures and one cold panorama request per tested visit.');
