import {mkdirSync} from 'node:fs'
import {launch,file,paint,pixels,ready} from './browser.mjs'
import assert from 'node:assert/strict'
const b=await launch()
mkdirSync('shots',{recursive:true})
try{
  const p=await b.newPage({viewport:{width:1230,height:800}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await ready(p,file)
  for(let i=0;i<4;i++){
    await p.locator('#families button').nth(i).click()
    if(i===3){
      const knob=p.locator('#knobs input').first()
      await knob.focus();await p.keyboard.press('Home')
    }
    await p.waitForTimeout(250)
    const base=await pixels(p)
    await p.click('#about')
    await p.waitForSelector('#cut')
    const cut=p.locator('#cut')
    const a=await cut.getAttribute('aria-label')
    await p.screenshot({path:'shots/slice'+i+'.jpg',quality:92})
    const depth=p.locator('#depthRange')
    await depth.focus()
    await p.keyboard.press('ArrowRight')
    await paint(p)
    assert.equal(await p.textContent('#depth'),'z = 0.01')
    await depth.evaluate(input=>{input.value='56';input.dispatchEvent(new Event('input'))})
    await paint(p)
    const other=await cut.getAttribute('aria-label')
    assert.notEqual(a,other)
    if(i===3){
      // Exact first-order sections. At z=0 four square corners remain,
      // at z=0.56 only the centre square is missing from nine.
      const read=text=>parseFloat(text.split('. ')[1])
      assert.ok(Math.abs(read(a)-100*.84**2*4/9)<1.5,a)
      assert.ok(Math.abs(read(other)-100*.84**2*8/9)<1.5,other)
    }
    await p.keyboard.press('Escape');await paint(p)
    const after=await pixels(p)
    assert.equal(after.hash,base.hash)
    console.log(i,a,other)
  }
  assert.deepEqual(errors,[])
}finally{await b.close()}
