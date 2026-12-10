import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {serve} from './server.mjs'
const site=await serve()
const browser=await chromium.launch({args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
const dir='docs/screenshots'
await mkdir(dir,{recursive:true})
await mkdir('shots/clip',{recursive:true})
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  await page.goto(site.url)
  await page.waitForSelector('.clip')
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:dir+'/studio.jpg',quality:90})
  await page.setViewportSize({width:1200,height:675})
  await page.click('#full')
  await page.addStyleTag({content:'.camera,.viewtools,#fullPlay{display:none!important}'})
  await page.waitForTimeout(220)
  await page.screenshot({path:dir+'/card.jpg',quality:92})
  await page.setViewportSize({width:704,height:396})
  await page.waitForTimeout(180)
  const box=await page.locator('#ruler').boundingBox()
  // Scrub in quarter beats, then ease the camera around the actual keyboard.
  for(let i=0;i<80;i++){
    const t=i/80
    await page.locator('#ruler').evaluate((el,{x})=>{
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}))
      const rect=el.getBoundingClientRect()
      const handler=el.onpointerdown
      const obj={pointerId:1,clientX:rect.left+rect.width*x}
      const capture=el.setPointerCapture
      el.setPointerCapture=()=>{}
      try{handler.call(el,obj)}finally{el.setPointerCapture=capture}
    },{x:(i+.1)/128})
    if(!i)await page.mouse.move(350,240)
    if(i===0)await page.mouse.down()
    await page.mouse.move(350+68*Math.sin(t*Math.PI*2),240+24*Math.sin(t*Math.PI*2))
    await page.screenshot({path:'shots/clip/'+String(i).padStart(3,'0')+'.png'})
  }
  await page.mouse.up()
  console.log('Captured 80 frames',box.width)
}finally{await browser.close();site.close()}
execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','8','-i','shots/clip/%03d.png','-filter_complex',
  'split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none','-loop','0',dir+'/keylight.gif'])
