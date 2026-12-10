import {chromium,firefox,webkit} from 'playwright'
import {readFile,mkdir} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {serve} from './server.mjs'
import assert from 'node:assert/strict'
import {decode,parse} from '../src/io/index.ts'

const require=createRequire(import.meta.url)
const site=await serve()
try{
  await mkdir('shots/rehearsal',{recursive:true})
  for(const engine of [chromium,firefox,webkit]){
    const browser=await engine.launch()
    try{
      for(const [width,height] of [[1280,800],[375,760]]){
        const touch=width<500
        const page=await browser.newPage({viewport:{width,height},hasTouch:touch,reducedMotion:'reduce'})
        page.setDefaultTimeout(7500)
        const errors=[],requests=[]
        await page.route('**/*',route=>{
          const url=route.request().url()
          if(url.startsWith(site.url)||/^(blob|data):/.test(url))return route.continue()
          requests.push(url)
          return route.abort()
        })
        page.on('pageerror',e=>errors.push(e.message))
        const hit=selector=>touch?page.tap(selector):page.click(selector)
        await page.goto(site.url)
        await page.waitForSelector('#pattern')
        const mode=await page.evaluate(()=>document.querySelector('#scene').getContext('webgl2')?'webgl':document.querySelector('#switches')?.disabled?'flat':'canvas')
        if(engine===chromium)await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
        async function inspect(name){
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' page width')
          if(await page.isVisible('dialog'))assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),name+' dialog width')
          if(engine===chromium){
            const violations=await page.evaluate(async()=> (await window.axe.run()).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))
            assert.deepEqual(violations,[],name+' automated scan '+JSON.stringify(violations))
          }
        }
        await inspect('opening')
        await hit('#projects')
        await inspect('presets')
        await hit('[data-show="4"]')
        assert.equal(await page.textContent('#title'),'Sea Glass')
        await hit('#play')
        await page.waitForFunction(()=>document.querySelector('#time').textContent!=='0:00.0')
        await hit('#play')
        await hit('#back')
        await hit('#advanced')
        await hit('#homeRow')
        await inspect('paint')
        await hit('#applyPaint')
        await hit('#arrange')
        await inspect('arrange')
        await hit('#close')
        await hit('#share')
        const token=new URL(await page.inputValue('#link')).hash.slice(1)
        await hit('#close')
        const saved=decode(token)
        assert.equal(saved.title,'Sea Glass')
        assert.ok(saved.clips[0].mask)
        await hit('#export')
        await inspect('export')
        const download=page.waitForEvent('download')
        await hit('#projectDownload')
        const file=await download
        const data=await readFile(await file.path(),'utf8')
        assert.deepEqual(parse(data),saved)
        await hit('#projects')
        await hit('#new')
        assert.equal(await page.locator('.clip').count(),0)
        await page.setInputFiles('#projectFile',{name:'lights.json',mimeType:'application/json',buffer:Buffer.from(data)})
        await page.waitForSelector('.clip')
        assert.equal(await page.inputValue('#zone'),'Painted')
        await hit('#full')
        await hit('#fullPlay')
        await page.waitForFunction(()=>document.querySelector('#fullPlay').textContent==='Pause')
        await hit('#fullPlay')
        await hit('#full')
        // Read the browser's composite, not the underlying WebGL framebuffer.
        await page.waitForTimeout(200)
        const capture=await page.locator('#scene').screenshot()
        const bright=await page.evaluate(async png=>{
          const image=new Image()
          image.src='data:image/png;base64,'+png
          await image.decode()
          const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
          ctx.drawImage(image,0,0,96,48)
          const data=ctx.getImageData(0,0,96,48).data
          let n=0
          for(let i=0;i<data.length;i+=4)if(Math.max(data[i],data[i+1],data[i+2])>115)n++
          return n
        },capture.toString('base64'))
        assert.ok(bright>50,'empty stage after resize in '+engine.name()+' at '+width)
        await page.screenshot({path:'shots/rehearsal/'+engine.name()+'-'+width+'.png',fullPage:true})
        assert.deepEqual(errors,[])
        assert.deepEqual(requests,[])
        console.log(engine.name(),width,mode,'reopened matching file and link, full playback, no off-site requests')
        await page.close()
      }
    }finally{await browser.close()}
  }
}finally{site.close()}
