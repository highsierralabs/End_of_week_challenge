import {chromium} from 'playwright'
import {createRequire} from 'node:module'
import {serve} from './server.mjs'
import {encode} from '../src/io/index.ts'
import {presets} from '../src/editor/model.ts'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
const site=await serve()
const browser=await chromium.launch({args:['--disable-webgl']})
const errors=[]
try{
  const p=await browser.newPage({viewport:{width:1180,height:875}})
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(5000)
  await p.goto(site.url)
  await p.waitForSelector('#pattern')
  await p.fill('#length','8')
  await p.click('#duplicate')
  assert.equal(await p.locator('.clip').count(),12)
  await p.fill('#length','6')
  await p.press('#length','Tab')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'speed')
  await p.fill('#length','5')
  await p.click('.clip[data-id="2"]')
  assert.equal(await p.inputValue('#pattern'),'Spectrum')
  await p.press('#swatch-Lime','Enter')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'swatch-Lime')
  await p.keyboard.press('Delete')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'newClip')
  await p.press('#ruler','End')
  assert.equal(await p.getAttribute('#ruler','aria-valuenow'),'31.75')
  await p.click('[data-panel=keys]')
  assert.ok(await p.isDisabled('#switches'))
  assert.ok(await p.isHidden('[data-view=Top]'))
  assert.match(await p.textContent('#fields'),/2D preview/)
  await p.close()
  const full={...presets[0],bars:16,clips:[0,1,2].map(lane=>({...presets[0].clips[0],id:lane+1,start:0,length:64,lane}))}
  const t=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  t.on('pageerror',e=>errors.push(e.message))
  t.setDefaultTimeout(5000)
  await t.goto(site.url+'#'+encode(full))
  await t.tap('#in');await t.tap('#in')
  const box=await t.locator('#pan').boundingBox()
  await t.touchscreen.tap(box.x+box.width-3,box.y+box.height/2)
  const scrolled=await t.locator('#scroll').evaluate(el=>el.scrollLeft+el.clientWidth>=el.scrollWidth-5)
  assert.ok(scrolled,'last bar reachable')
  assert.equal(await t.inputValue('#length'),'64')
  await t.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
  for(const [width,height] of [[320,650],[360,740],[390,844],[768,1024],[844,390],[1366,768]]){
    await t.setViewportSize({width,height})
    await t.tap('[data-panel=audio]')
    assert.ok(await t.isVisible('#loop'))
    assert.ok(await t.isVisible('#volume')||await t.isVisible('#mobileVolume'))
    assert.ok(await t.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    const issues=await t.evaluate(async()=> (await window.axe.run()).violations.map(x=>[x.id,x.nodes.map(n=>n.target)]))
    assert.deepEqual(issues,[])
    console.log(width,height,'audio controls, width and axe passed')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();site.close()}
