import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {serve} from './server.mjs'
const site=await serve()
const browser=await chromium.launch({args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
const dir='docs/screenshots'
await mkdir(dir,{recursive:true})
await mkdir('shots',{recursive:true})
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  await page.goto(site.url)
  await page.waitForSelector('.clip')
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:dir+'/studio.jpg',quality:90})
  await page.click('[data-panel=keys]')
  await page.selectOption('#switches','Clicky')
  await page.click('#inspect')
  await page.waitForTimeout(550)
  await page.locator('#stage').screenshot({path:dir+'/switch.jpg',quality:90})
  await page.close()
  const hero=await browser.newPage({viewport:{width:1200,height:675}})
  await hero.goto(site.url)
  await hero.click('#full')
  await hero.addStyleTag({content:'.camera,.viewtools,#fullPlay{display:none!important}'})
  await hero.waitForTimeout(400)
  await hero.screenshot({path:dir+'/card.jpg',quality:92})
  await hero.close()
  const film=await browser.newPage({viewport:{width:1280,height:800}})
  await film.goto(site.url)
  await film.selectOption('#bars','4')
  await film.click('#export')
  await film.check('#glide')
  const download=film.waitForEvent('download',{timeout:25000})
  await film.click('#movie')
  await (await download).saveAs('shots/gallery.webm')
}finally{await browser.close();site.close()}
execFileSync('ffmpeg',['-loglevel','error','-y','-i','shots/gallery.webm','-filter_complex',
  'fps=8,scale=624:351:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none','-loop','0',dir+'/keylight.gif'])
