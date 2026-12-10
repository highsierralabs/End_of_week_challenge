import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
mkdirSync('shots',{recursive:true})
const b=await chromium.launch({channel:'chromium',args:['--enable-gpu','--ignore-gpu-blocklist']})
try{
  const page=await b.newPage()
  page.on('pageerror',e=>console.log(e.message))
  page.on('console',m=>{if(m.type()==='error')console.log(m.text())})
  for(const [width,height] of [[1440,900],[1280,720],[390,844],[850,390],[1024,768],[1920,1080]]){
    await page.setViewportSize({width,height})
    await page.goto(pathToFileURL('dist/index.html').href)
    await page.waitForSelector('#families button',{state:'attached'})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(270)
    const snap=async name=>{
      console.log(name,await page.locator('#panel').evaluate(e=>[e.clientHeight,e.scrollHeight]),await page.locator('#error').textContent())
      await page.screenshot({path:'shots/'+name+'.jpg',quality:94})
    }
    await snap(width)
    if(width<600){await page.click('#show');await snap(width+'-open')}
  }
}finally{await b.close()}
