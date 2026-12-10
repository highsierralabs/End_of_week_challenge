import {mkdirSync} from 'node:fs'
import {launch,ready,file,paint,pixels} from './browser.mjs'
import assert from 'node:assert/strict'
mkdirSync('shots/tour',{recursive:true})
const b=await launch()
try{
  const p=await b.newPage({viewport:{width:960,height:540}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await ready(p,file)
  await p.click('#tour')
  await p.waitForTimeout(340)
  await p.keyboard.press('Space')
  assert.equal(await p.getAttribute('#hold','aria-label'),'Resume tour')
  const freeze=await p.inputValue('#seek')
  await p.waitForTimeout(180)
  assert.equal(await p.inputValue('#seek'),freeze)
  await p.click('#previous')
  assert.equal(await p.textContent('#name'),'Menger sponge')
  await p.click('#next')
  assert.equal(await p.textContent('#name'),'Mandelbulb')
  let frame=0
  const samples=new Set()
  for(let i=0;i<4;i++){
    for(const t of [1,7,12,16,19.5]){
      await p.locator('#seek').evaluate((input,time)=>{input.value=time;input.dispatchEvent(new Event('input'))},20000*i+t*1000)
      await paint(p)
      const snap=await pixels(p)
      assert.ok(snap.light>25,'empty frame '+frame)
      samples.add(snap.hash)
      await p.screenshot({path:'shots/tour/'+frame+'.jpg',quality:94})
      frame++
    }
  }
  assert.equal(samples.size,20)
  await p.setViewportSize({width:390,height:844})
  await p.click('#next')
  await paint(p)
  await p.screenshot({path:'shots/tour/mobile.jpg',quality:95})
  await p.click('#hold')
  await p.waitForTimeout(300)
  await p.mouse.move(190,395);await p.mouse.down();await p.mouse.move(220,414);await p.mouse.up()
  assert.equal(await p.isVisible('#transport'),false)
  await p.click('#tour');await p.click('#tour')
  assert.equal(await p.isVisible('#transport'),false)
  assert.deepEqual(errors,[])
  console.log('Pause, resume, jump, 20 frames, manual takeover and return passed')
}finally{await b.close()}
