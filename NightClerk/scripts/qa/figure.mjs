import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {makeNight} from '../../src/cases.js';
import {nightCode,SAVE_KEY} from '../../src/core.js';
import {figureSnapshot} from '../../src/recorder.js';
import {witnessTicket} from '../../src/witness/tickets.js';
import {serve} from '../serve.mjs';

const site=await serve(),browser=await chromium.launch();
const rgb={trace:[8,115,129],second:[169,76,13],band:[226,234,221],mark:[85,113,83],rule:[70,87,105]};
const action=page=>page.getByRole('button',{name:'Save figure (PNG)'});
const inspect=page=>page.getByRole('slider',{name:'Inspect recording time'});
const probeTime=n=>Number(n.toFixed(3))+' ms';

async function decode(page,download,pixels=[],heightMin=926) {
  const file=await readFile(await download.path());
  assert.equal(file.subarray(1,4).toString(),'PNG');
  assert.equal(file.subarray(-8,-4).toString(),'IEND');
  const result=await page.evaluate(async({data,pixels})=>{
    const png=await (await fetch('data:image/png;base64,'+data)).blob();
    const image=await createImageBitmap(png);
    const surface=document.createElement('canvas');
    surface.width=image.width;surface.height=image.height;
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    image.close();
    const hits=pixels.map(({x,y,ink,radius=2})=>{
      const bytes=ctx.getImageData(Math.round(x)-radius,Math.round(y)-radius,2*radius+1,2*radius+1).data;
      for(let i=0;i<bytes.length;i+=4)
        if(ink.every((c,j)=>Math.abs(bytes[i+j]-c)<10)) return true;
      return false;
    });
    return {width:surface.width,height:surface.height,hits,labels:window.qaFigureLabels};
  },{data:file.toString('base64'),pixels});
  assert.equal(result.width,1440);
  assert.ok(result.height>=heightMin);
  result.hits.forEach((v,i)=>assert.ok(v,JSON.stringify(pixels[i])));
  for(const label of result.labels) assert.ok(label.left>=0 && label.right<=1440 && label.y<result.height,JSON.stringify(label));
  return {labels:result.labels.map(l=>l.value),bytes:file.length,height:result.height};
}
async function save(page,touch) {
  const pending=page.waitForEvent('download');
  if(touch) await action(page).tap();else await action(page).press('Enter');
  return pending;
}
async function record(page) {
  return page.evaluate(key=>({
    shift:localStorage.getItem(key),
    reads:document.querySelector('#read-count').textContent,
    cursor:document.querySelector('.nc-rec-plot').getAttribute('aria-valuetext'),
    zoom:document.querySelector('.nc-rec-zoom [aria-pressed=true]').textContent,
    overlay:document.querySelector('.nc-rec-overlay').getAttribute('aria-pressed'),
    paper:document.querySelector('.nc-paper-panel')?.textContent
  }),SAVE_KEY);
}
async function run(seed,phone) {
  const context=await browser.newContext({viewport:phone?{width:320,height:690}:{width:1360,height:860},hasTouch:phone,isMobile:phone});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  const slip=makeNight(seed)[0],code=nightCode(seed);
  await page.addInitScript(()=>{
    window.qaFigureLabels=[];
    const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(value,x,y,...rest) {
      if(this.canvas.width===1440) {
        if(value==='SABLE RIDGE OBSERVATORY') window.qaFigureLabels=[];
        const w=this.measureText(value).width;
        const left=this.textAlign==='right'?x-w:this.textAlign==='center'?x-w/2:x;
        window.qaFigureLabels.push({value,left,right:left+w,y});
      }
      return draw.call(this,value,x,y,...rest);
    };
  });
  try {
    await page.goto(site.url+'?night='+code);
    await inspect(page).waitFor();
    const compare=page.getByText('Compare traces',{exact:true});
    await compare.click();
    await page.locator('.nc-margin > summary').click();
    const note='Only our private pencil knows these words.';
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.waitForFunction(({key,note})=>JSON.parse(localStorage.getItem(key))?.margins?.[0]?.note===note,{key:SAVE_KEY,note});
    if(phone) {
      await page.getByRole('button',{name:'Logbook',exact:true}).click();
      await page.getByRole('button',{name:'Keep station offline'}).click();
      await page.getByText('Station saved for offline visits in this browser.').waitFor();
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      await context.setOffline(true);
      await page.reload();
      await compare.tap();
      // Remove one cached response on the disconnected installed station,
      // then return it after the real failed import. Retry uses a new fragment.
      await page.evaluate(async()=>{
        const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('night-clerk:')));
        const url=new URL(document.querySelector('script[data-tools]').dataset.tools,document.baseURI).href;
        const response=await cache.match(url);
        if(!response || !await cache.delete(url)) throw Error('Missing installed tools fixture');
        window.qaRestoreTools=()=>cache.put(url,response);
      });
      await action(page).tap();
      await page.getByText('Could not prepare the PNG. Try saving again.').waitFor();
      await page.evaluate(()=>window.qaRestoreTools());
    } else {
      // Recover from a genuinely failed first fetch of the shareable desk tools.
      await page.route('**/optional-*.js',route=>route.fulfill({status:503,body:'Unavailable'}),{times:1});
      await action(page).press('Enter');
      await page.getByText('Could not prepare the PNG. Try saving again.').waitFor();
    }
    const pristine=await record(page);
    const initial=await decode(page,await save(page,phone));
    if(!phone) assert.ok(await action(page).evaluate(el=>el===document.activeElement));
    assert.ok(initial.labels.includes('None'));
    assert.ok(!initial.labels.some(s=>s.startsWith('Issued paper') || s.startsWith('Threshold on')));
    assert.deepEqual(await record(page),pristine);
    await page.locator('.reading[data-id=outpost] > summary').click();
    await page.locator('.nc-paper-offer').click();
    await page.getByText('Measure threshold spans',{exact:true}).click();
    await page.getByRole('combobox',{name:'Measured channel'}).selectOption('1');
    await page.getByRole('spinbutton',{name:'Level (0–1)'}).fill('.373');
    const cursor=inspect(page);
    await cursor.press('Home');
    await page.getByRole('button',{name:'Pin cursor'}).click();
    if(phone) await page.getByRole('button',{name:'Overlay traces'}).tap();
    // At least one actual copied or uncertain mark lies inside the chosen view.
    const max=Number(await cursor.getAttribute('aria-valuemax'));
    const ticket=witnessTicket(slip);
    const time=ticket.form==='timed'?ticket.marks[0].paperMs:ticket.marks[0].displayMs;
    const sample=Math.round(time/slip.durationMs*max)+12;
    for(let i=0;i<sample;i++) await cursor.press('ArrowRight');
    await page.getByRole('button',{name:'Zoom 4 times'}).click();
    const fraction=sample/max;
    const start=Math.max(0,Math.min(.75,fraction-.125))*slip.durationMs;
    const span=slip.durationMs/4;
    const x=t=>136+(t-start)/span*1232;
    const before=await record(page);
    const expected=slip.channels.map(ch=>ch.samples[sample].toFixed(3));
    const thresholdY=phone?272+396*(1-.373):486+182*(1-.373);
    const pixels=[{x:326,y:thresholdY,ink:rgb.rule,radius:5}];
    if(ticket.form==='timed') {
      for(const offset of [-8,8]) pixels.push({x:x(time+offset),y:309,ink:rgb.band,radius:1});
      for(const offset of [-10,10]) pixels.push({x:x(time+offset),y:310,ink:rgb.mark,radius:2});
    } else pixels.push({x:x(time),y:302,ink:rgb.mark,radius:4});
    const file=await save(page,phone);
    assert.equal(file.suggestedFilename(),'sable-ridge-synthetic-'+code+'-'+slip.time.replace(':','')+'-figure.png');
    const output=await decode(page,file,pixels,1000);
    const labels=output.labels.join('\n');
    for(const label of [slip.title,slip.time,'Duty edition',code,'SYNTHETIC RECORD',
      'Elapsed time from strip start (ms)','Relative amplitude (0–1)',...expected,
      'before window',probeTime(fraction*slip.durationMs),'Threshold on B   0.373',
      ticket.form==='timed'?'±10 ms':'Juniper relay copy']) assert.ok(labels.includes(label),label);
    for(const secret of [note,slip.finding,slip.decisive]) assert.ok(!labels.includes(secret));
    assert.deepEqual(await record(page),before);
    if(process.env.NC_FIGURE_SHOTS) await file.saveAs(process.env.NC_FIGURE_SHOTS+'/'+(phone?'phone':'desktop')+'.png');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await (await save(page,phone)).cancel();
    assert.deepEqual(await record(page),before);
    await page.evaluate(()=>{
      const encode=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(callback,...rest) {
        HTMLCanvasElement.prototype.toBlob=encode;
        if(this.width===1440) callback(null);else encode.call(this,callback,...rest);
      };
    });
    await action(page).click();
    await page.getByText('Could not prepare the PNG. Try saving again.').waitFor();
    await decode(page,await save(page,phone));
    assert.deepEqual(await record(page),before);
    // The two intentionally unequal grids are a renderer fixture. Live
    // postings currently carry paired native sample counts.
    const fixture=figureSnapshot({title:'Grid fixture',time:'23:12',durationMs:800,channels:[
      {label:'North head',samples:[0,1,0]},{label:'South head',samples:[1,0,.5,0,1]}]},
      code,{start:.25,end:.75},5,8,null,true,null,null);
    const [sampleFile]=await Promise.all([page.waitForEvent('download'),page.evaluate(async fig=>{
      const url=document.querySelector('script[data-tools]').dataset.tools;
      const tools=await import(url+'#figure-fixture');
      await tools.saveFigure(fig,()=>true);
    },fixture)]);
    const unequal=await decode(page,sampleFile,[
      {x:444,y:371,ink:rgb.trace,radius:3},{x:752,y:470,ink:rgb.second,radius:4},
      {x:1060,y:371,ink:rgb.trace,radius:3},{x:1060,y:569,ink:rgb.second,radius:3}]);
    assert.ok(unequal.labels.includes('0.750') && unequal.labels.includes('0.250'));
    // Closing the owner while its encoding is pending must drop the late file.
    await page.evaluate(()=>{
      const orig=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(callback,...rest) {
        HTMLCanvasElement.prototype.toBlob=orig;
        window.qaReleaseFigure=()=>orig.call(this,callback,...rest);
      };
    });
    let late=0;
    page.on('download',()=>late++);
    await action(page).click();
    await page.waitForFunction(()=>typeof window.qaReleaseFigure==='function');
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await page.getByRole('button',{name:'Review event 01'}).waitFor();
    await page.evaluate(()=>window.qaReleaseFigure());
    await page.getByRole('button',{name:'Review event 01'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByText('Compare traces',{exact:true}).click();
    const reviewed=page.waitForEvent('download');
    await dialog.getByRole('button',{name:'Save figure (PNG)'}).click();
    assert.ok((await decode(page,await reviewed)).labels.includes(slip.title));
    assert.equal(late,1);
    assert.deepEqual(errors,[]);
    console.log('PASS '+(phone?'320 px installed offline':'desktop with transient fetch failure')+' figure '+output.bytes+
      ' bytes, 1440×'+output.height+', real native ink, paper geometry, threshold, clipped pin, repeat/cancel, sealed review and source privacy.');
  } finally {await context.close();}
}
try {await run(54,false);await run(127,true);}
finally {await browser.close();await site.close();}
