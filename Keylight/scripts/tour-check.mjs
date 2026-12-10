import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {chromium,firefox,webkit} from 'playwright'
import {serve} from './server.mjs'
import {mkdir} from 'node:fs/promises'

const site=await serve()
const require=createRequire(import.meta.url)
await mkdir('shots',{recursive:true})
try{
  for(const engine of [chromium,firefox,webkit]){
    const browser=await engine.launch()
    try{
      for(const width of [1180,360,320]){
        const phone=width<500
        const page=await browser.newPage({viewport:{width,height:width===320?568:810},hasTouch:phone,reducedMotion:'reduce'})
        page.setDefaultTimeout(4500)
        const errors=[]
        page.on('pageerror',e=>errors.push(e.message))
        await page.goto(site.url)
        const click=sel=>phone?page.tap(sel):page.click(sel)
        await page.selectOption('#pattern','Solid')
        await click('#guide')
        await click('#tryPlay')
        await page.waitForFunction(()=>Number(document.querySelector('#scrub').value)>0.2)
        await click('#tryPlay')
        await click('#next')
        await click('#exercise button:nth-child(2)')
        await page.keyboard.press('Escape')
        assert.equal(await page.inputValue('#pattern'),'Solid')
        await click('#guide')
        await page.press('#next','Enter')
        await click('#exercise button:nth-child(2)')
        await click('#next')
        await click('#exercise button:nth-child(3)')
        await click('#prev')
        assert.equal(await page.getAttribute('#exercise button:nth-child(2)','aria-pressed'),'true')
        await click('#next')
        if(engine===chromium){
          await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
          const result=await page.evaluate(async()=> (await window.axe.run()).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))
          assert.deepEqual(result,[])
          await page.screenshot({path:'shots/lesson-'+width+'.png'})
        }
        await click('#next')
        await click('#exercise button:nth-child(3)')
        assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth))
        await click('#next')
        await click('#adopt')
        assert.equal(await page.inputValue('#pattern'),'Chase')
        assert.equal(await page.inputValue('#color'),'#8b52ff')
        await click('.clip[data-id="3"]')
        assert.equal(await page.inputValue('#zone'),'Numbers')
        assert.deepEqual(errors,[])
        console.log(engine.name(),width,'practice loop, discard, back and adoption passed')
        await page.close()
      }
    }finally{await browser.close()}
  }
}finally{site.close()}
