import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {launch,ready,file,paint,pixels} from './browser.mjs'
mkdirSync('shots/deep',{recursive:true})
const b=await launch()
try{
  const p=await b.newPage({viewport:{width:940,height:660},reducedMotion:'reduce'})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await ready(p,file)
  for(let i=0;i<4;i++){
    await p.locator('#families button').nth(i).click()
    await p.click('#close')
    await paint(p)
    const view=p.locator('#view')
    await view.focus()
    const original=await pixels(p)
    let count=0
    for(let n=0;n<7;n++){
      const before=await p.textContent('#zoom')
      await p.keyboard.press('Enter')
      await paint(p)
      if(before===await p.textContent('#zoom'))break
      count++
      if(n===1||n===4||n===6){
        await p.screenshot({path:'shots/deep/'+i+'-'+n+'.jpg',quality:95})
      }
    }
    const deep=await pixels(p)
    console.log(i,count,'dives;',await p.textContent('#zoom'),deep.light,'bright samples')
    assert.ok(count>=3&&deep.hash!==original.hash&&deep.error===0)
    for(let n=0;n<count;n++)await p.keyboard.press('Backspace')
    await paint(p)
    assert.equal(await p.textContent('#zoom'),'1.00×')
    const back=await pixels(p)
    const diff=back.samples.reduce((s,v,k)=>s+Math.abs(v-original.samples[k]),0)/back.samples.length
    assert.ok(diff<.33)
    await p.keyboard.press('g')
    if(i===2){
      await p.focus('#view')
      for(let k=0;k<14;k++)await p.keyboard.press('+')
      await p.waitForTimeout(220)
      const knob=p.locator('#knobs input').last()
      await knob.evaluate(e=>{e.value='0.55';e.dispatchEvent(new Event('input'))})
      await paint(p)
      assert.equal(await p.textContent('#zoom'),'1.00×')
      assert.ok((await pixels(p)).light>50)
    }
  }
  assert.deepEqual(errors,[])
}finally{await b.close()}
