// Run from NightClerk after npm run build: node scripts/media/capture.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,realpath,rm,stat} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {bounds,framer,inset,wide} from './framing.mjs';
import {serve} from '../serve.mjs';

const project=fileURLToPath(new URL('../../',import.meta.url));
const output=join(project,'docs','screenshots');
await mkdir(output,{recursive:true});
const scratchParent=join(project,'shots');
await mkdir(scratchParent,{recursive:true});
const scratch=await mkdtemp(join(scratchParent,'media-'));
const frames=join(scratch,'frames');
await mkdir(frames);
const station=await serve();
let browser,painter;
const faults=[];
const desktop={width:1536,height:1000};
const phone={width:390,height:844};
const framePath=n=>join(frames,'frame-'+String(n).padStart(3,'0')+'.png');
let frame=0;

async function discardScratch() {
  const root=await realpath(scratchParent), target=await realpath(scratch);
  if(!target.startsWith(root+sep)||!resolve(target).startsWith(resolve(root)+sep))throw Error('Unexpected capture workspace');
  await rm(target,{recursive:true,force:true});
}

async function makePage(viewport,mobile=false,deviceScaleFactor=1) {
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor,reducedMotion:'reduce'});
  const page=await context.newPage();
  page.on('pageerror',err=>faults.push(err.message));
  page.on('response',r=>{if(r.status()>=400) faults.push(r.status()+' '+r.url());});
  return page;
}
async function snap(page,name,fullPage=true) {
  await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()));});
  await page.mouse.move(0,0);
  await painter.read(name,await page.screenshot({fullPage,animations:'disabled'}));
}
async function openReading(page,id) {
  const reading=page.locator('.left-col details.reading[data-id="'+id+'"]');
  if(!await reading.evaluate(el=>el.open))await reading.locator(':scope > summary').click();
  await reading.locator('.exhibit-slot > *').first().waitFor();
  return reading;
}
async function choose(page,call) {
  await page.locator('input[name="call"][value="'+call+'"]').check();
}
async function sign(page,call) {
  const title=await page.locator('#work-title').textContent();
  await choose(page,call);
  await page.locator('#sign').click();
  await page.waitForFunction(old=>document.querySelector('#work-title')?.textContent!==old,title);
}
async function finish(page) {
  for(const call of ['watch','file','wake','wake','watch']) await sign(page,call);
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
}
async function locateTime(page,fraction) {
  const lane=page.locator('#recorder .nc-rec-tracebox').first();
  const box=await lane.boundingBox();
  await lane.click({position:{x:box.width*fraction,y:box.height*.55}});
}
async function hold(name,rect,n) {
  const output=framePath(frame++);
  await painter.render(output,832,468,[{name,rect}]);
  for(let i=1;i<n;i++)await copyFile(output,framePath(frame++));
}
async function travel(name,start,end,n) {
  for(let i=1;i<=n;i++) {
    const p=i/n,amount=p*p*(3-2*p);
    const mix=key=>start[key]+(end[key]-start[key])*amount;
    await hold(name,wide(mix('x'),mix('y'),mix('width')),1);
  }
}

try {
  browser=await chromium.launch();painter=await framer(browser);
  const page=await makePage(desktop);
  await page.goto(station.url);
  await page.getByRole('heading',{name:'Three knocks'}).waitFor();
  const banner=await bounds(page,'.banner');
  const opening=wide(0,banner.y,desktop.width);
  const recorder=await bounds(page,'#recorder');
  const traceView=inset(recorder,12);
  await snap(page,'night');
  const compare=await bounds(page,'.nc-rec-compare');
  const cardWidth=Math.min(desktop.width,(compare.y-banner.y)*16/9);
  const cover=wide((desktop.width-cardWidth)/2,banner.y,cardWidth);
  await painter.render(join(output,'card.jpg'),1200,675,[{name:'night',rect:cover}],'jpeg');
  await hold('night',opening,11);
  await travel('night',opening,traceView,7);
  await hold('night',traceView,3);
  for(const [i,where] of [.265,.49,.7].entries()) {
    await locateTime(page,where);
    const name='probe-'+i;await snap(page,name);
    await hold(name,traceView,3);
  }
  const checks=await bounds(page,'.left-col .follow');
  const evidence=inset(checks,12);
  await hold('probe-2',evidence,3);
  await openReading(page,'outpost');
  await snap(page,'witness');
  await hold('witness',evidence,12);
  await choose(page,'watch');
  await snap(page,'choice');
  const orders=await bounds(page,'.call-card');
  const button=await bounds(page,'#sign');
  const closeWidth=Math.max(840,(button.y+button.height-orders.y+20)*16/9);
  const choiceView=wide(orders.x+orders.width-closeWidth+10,orders.y-6,closeWidth);
  await hold('choice',choiceView,11);
  await sign(page,'watch');
  await snap(page,'next-slip');
  const event=await bounds(page,'#work-title');
  await hold('next-slip',wide(0,event.y-68,desktop.width),4);
  for(const call of ['file','wake','wake','watch']) await sign(page,call);
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await snap(page,'dawn');
  await hold('dawn',opening,13);
  await page.locator('[data-review="0"]').click();
  const letter=page.locator('.crew-letter');
  await letter.scrollIntoViewIfNeeded();
  const letterBox=await letter.boundingBox();
  const rulings=await page.locator('#book .compare').boundingBox();
  const crewWidth=Math.max(letterBox.width+24,(letterBox.y+letterBox.height-rulings.y+24)*16/9);
  const crew=wide(letterBox.x+(letterBox.width-crewWidth)/2,rulings.y-12,crewWidth);
  await snap(page,'crew-note',false);
  await hold('crew-note',crew,14);

  const comparison=await makePage({width:1060,height:930});
  await comparison.goto(station.url+'?night=C-0000VSN');
  await comparison.getByRole('heading',{name:'Between the apertures'}).waitFor();
  await openReading(comparison,'outpost');await openReading(comparison,'clock');
  await snap(comparison,'comparison');
  const ticket=await bounds(comparison,'.reading[data-id="clock"]');
  const witness=await bounds(comparison,'.reading[data-id="outpost"]');
  const panels=[witness,ticket].map((rect,i)=>({name:'comparison',
    rect:{x:rect.x-2,y:rect.y-2,width:rect.width+4,height:rect.height+4},
    dest:{x:8+i*590,y:8,width:582,height:Math.round(582*(rect.height+4)/(rect.width+4))}}));
  await painter.render(join(output,'comparison.jpg'),1188,16+Math.max(...panels.map(p=>p.dest.height)),panels,'jpeg');

  const mobile=await makePage(phone,true);
  await mobile.goto(station.url);
  await mobile.locator('#work-title').waitFor();
  await snap(mobile,'phone-opening',false);
  await openReading(mobile,'outpost');
  await mobile.locator('.left-col .follow').evaluate(el=>window.scrollTo(0,scrollY+el.getBoundingClientRect().top-59));
  await snap(mobile,'phone-witness',false);
  await finish(mobile);
  await mobile.evaluate(()=>window.scrollTo(0,0));
  await snap(mobile,'phone-dawn',false);
  const layers=['phone-opening','phone-witness','phone-dawn'].map((name,i)=>({name,dest:{x:i*400,y:0,width:390,height:844}}));
  await painter.render(join(output,'phone.jpg'),1190,844,layers,'jpeg');


  // A single readable slip for the narrow README. Frame the real jump bar,
  // entry and both traces at their native phone density.
  const slipWidth=360, density=2;
  const slipPage=await makePage({width:slipWidth,height:760},true,density);
  await slipPage.goto(station.url+'?night=0000VSN');
  await slipPage.getByRole('heading',{name:'Three knocks'}).waitFor();
  await slipPage.evaluate(()=>document.fonts.ready);
  const jumps=await bounds(slipPage,'.desk-jumps');
  const strip=await bounds(slipPage,'#recorder');
  const slipHeight=Math.ceil(strip.y+strip.height-jumps.y+8);
  await slipPage.setViewportSize({width:slipWidth,height:slipHeight});
  await slipPage.evaluate(y=>scrollTo(0,y),jumps.y);
  await snap(slipPage,'phone-event',false);
  const single=join(output,'phone-event.webp');
  await painter.render(single,slipWidth*density,slipHeight*density,[{name:'phone-event'}],'webp');
  assert.ok((await stat(single)).size<100000);

  const gif=join(output,'night-clerk.gif');
  execFileSync('ffmpeg',['-y','-v','error','-framerate','8','-i',join(frames,'frame-%03d.png'),
    '-filter_complex','split=2[colors][frames];[colors]palettegen=stats_mode=full[p];[frames][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop','0',gif],{maxBuffer:2**20});
  const cardSize=(await stat(join(output,'card.jpg'))).size, gifSize=(await stat(gif)).size;
  assert.ok(cardSize<300000);assert.ok(gifSize<4000000);
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,duration','-of','json',gif],{encoding:'utf8'}));
  const stream=probe.streams[0];
  assert.equal(stream.width*9,stream.height*16);
  assert.ok(Number(stream.duration)>=7 && Number(stream.duration)<=12);
  assert.deepEqual(faults,[]);
  console.log('Captured actual nested production site from dist. Card '+cardSize+' bytes. GIF '+gifSize+' bytes, '+stream.width+'×'+stream.height+', '+stream.duration+' seconds, '+stream.nb_frames+' frames.');
} finally {
  await painter?.close();await browser?.close();await station.close();
  if(process.argv.includes('--keep-frames'))console.log('Frame workspace: '+scratch);
  else await discardScratch();
}
