import {chromium} from 'playwright'
import {serve} from './server.mjs'
import assert from 'node:assert/strict'
import {collection} from '../src/ui/presets.ts'
import {mkdir} from 'node:fs/promises'
const site=await serve(),browser=await chromium.launch({args:['--enable-gpu']})
try{
  await mkdir('shots',{recursive:true})
  for(const width of [320,1280]){
    const touch=width<500
    const page=await browser.newPage({viewport:{width,height:850},hasTouch:touch,isMobile:touch})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const click=sel=>touch?page.tap(sel):page.click(sel)
    page.setDefaultTimeout(5000)
    await page.goto(site.url)
    for(const [i,entry] of collection.entries()){
      await click('#projects')
      if(!i)await page.screenshot({path:'shots/chooser-'+width+'.png'})
      assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
      const selector='[data-show="'+i+'"]'
      const brightness=await page.locator(selector+' canvas').evaluate(el=>{
        const pix=el.getContext('2d').getImageData(0,0,el.width,el.height).data
        let count=0
        for(let j=0;j<pix.length;j+=4)if(pix[j]+pix[j+1]+pix[j+2]>200)count++
        return count
      })
      assert.ok(brightness>1000)
      await click(selector)
      assert.equal(await page.textContent('#title'),entry.show.title)
      assert.equal(await page.locator('.clip').count(),entry.show.clips.length)
      assert.equal(await page.evaluate(()=>localStorage.length),0)
    }
    await click('#projects');await click('#copyShow')
    assert.equal(await page.textContent('#title'),'Runway Lights copy')
    await click('#projects')
    assert.equal(await page.locator('.recent').count(),1)
    assert.deepEqual(errors,[])
    console.log(width,'six shows and thumbnails, no auto-save until copy')
    await page.close()
  }
}finally{await browser.close();site.close()}
