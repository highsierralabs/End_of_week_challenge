import {execFileSync} from 'node:child_process'
import {chromium} from 'playwright'
import {serve} from './server.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const fixture=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','aevalsrc=0.7*sin(2*PI*250*t)*lt(mod(t\\,0.5)\\,0.05):s=24000','-t','8','-f','wav','-'])
const site=await serve(),browser=await chromium.launch({args:['--enable-gpu']})
try{
  await mkdir('shots',{recursive:true})
  for(const [width,height] of [[1366,850],[390,844]]){
    const touch=width<500
    const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(6000)
    await p.goto(site.url)
    const click=async sel=>touch?p.tap(sel):p.click(sel)
    await click('[data-panel=keys]')
    await p.selectOption('#switches','Clicky')
    await click('#inspect')
    await p.waitForFunction(()=>document.querySelector('#inspect').getAttribute('aria-pressed')==='true')
    await p.screenshot({path:'shots/exhibit-'+width+'.png',fullPage:true})
    await click('#scene')
    await click('[data-view=Top]')
    assert.equal(await p.getAttribute('#inspect','aria-pressed'),'false')
    await click('#inspect')
    await click('[data-panel=audio]')
    assert.equal(await p.getAttribute('[data-view=Hero]','aria-pressed'),'true')
    await p.setInputFiles('#file',{name:'local-test.wav',buffer:fixture,mimeType:'audio/wav'})
    await click('#align')
    assert.equal(await p.inputValue('[data-tempo]'),'120')
    const initial=await p.inputValue('[data-start]')
    await click('[data-listen]')
    await p.waitForFunction(()=>document.querySelector('[data-listen]').textContent==='Stop')
    await click('[data-next]')
    assert.equal(await p.getAttribute('[data-listen]','aria-pressed'),'false')
    await p.screenshot({path:'shots/align-'+width+'.png'})
    await click('#close')
    assert.equal(Number(await p.inputValue('#offset')),Number(initial))
    await click('#align')
    await p.fill('[data-start]','0.12')
    await p.fill('[data-tempo]','125')
    await click('[data-apply]')
    assert.equal(await p.inputValue('#offset'),'0.12')
    assert.equal(await p.inputValue('#bpm'),'125')
    await click('#play')
    await p.waitForFunction(()=>document.querySelector('#time').textContent!=='0:00.0')
    await click('#play')
    await click('#original')
    assert.ok(await p.isHidden('#align'))
    assert.deepEqual(errors,[])
    console.log('Switch and waveform controls passed',width)
    await p.close()
  }
}finally{await browser.close();site.close()}
