import {chromium} from 'playwright'
import {serve} from './server.mjs'
import assert from 'node:assert/strict'
const site=await serve(), browser=await chromium.launch()
try{
  for(const width of [320,1024]){
    const phone=width===320
    const p=await browser.newPage({viewport:{width,height:780},isMobile:phone,hasTouch:phone})
    p.setDefaultTimeout(5000)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto(site.url)
    const hit=selector=>phone?p.tap(selector):p.click(selector)
    await hit('#arrange')
    assert.ok(await p.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await p.fill('#cut','5')
    await hit('#split')
    assert.equal(await p.inputValue('#start'),'5')
    assert.equal(await p.locator('.clip').count(),12)
    await hit('#undo')
    assert.equal(await p.locator('.clip').count(),11)
    await hit('.clip[data-id="7"]')
    await hit('#arrange')
    await hit('#fill')
    assert.equal(await p.inputValue('#start'),'5')
    await hit('#undo')
    await p.selectOption('#bars','16')
    await hit('#arrange')
    await p.selectOption('#copyLane','-1')
    await p.selectOption('#howMany','8')
    await p.selectOption('#fromBar','1')
    assert.ok(await p.isDisabled('#copyBars'))
    await p.selectOption('#toBar','9')
    assert.equal(await p.locator('.proposed').count(),11)
    await hit('#copyBars')
    assert.equal(await p.locator('.clip').count(),22)
    await hit('#undo')
    assert.equal(await p.locator('.clip').count(),11)
    await hit('#redo')
    await p.reload()
    await p.waitForSelector('.clip')
    assert.equal(await p.locator('.clip').count(),22)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.deepEqual(errors,[])
    console.log(width,'split, fill, phrase preview, collision, history and reload passed')
    await p.close()
  }
}finally{await browser.close();site.close()}
