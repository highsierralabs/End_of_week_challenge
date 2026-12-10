import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {launch,serve,file,ready,paint,pixels} from './browser.mjs'
assert.deepEqual(readdirSync('dist'),['index.html'])
function sameFrame(a,b){
  assert.equal(a.samples.length,b.samples.length)
  const error=a.samples.reduce((v,s,i)=>v+Math.abs(s-b.samples[i]),0)/a.samples.length
  assert.ok(error<0.33,'mean channel difference '+error)
}
const server=await serve()
const errors=[]
const browser=await launch()
try{
  for(const mobile of [false,true]){
    const url=mobile?file:server.url
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(r.url()!==url&&!r.url().startsWith('blob:'+new URL(url).origin+'/'))errors.push('unexpected request '+r.url().slice(0,100))})
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await ready(page,url)
    const initial=await pixels(page)
    assert.ok(initial.light>100&&initial.dark>100&&initial.error===0,JSON.stringify(initial))
    const view=page.locator('#view')
    const box=await view.boundingBox()
    const x=Math.round(box.width/2),y=Math.round(box.height/2)
    if(mobile){
      await page.touchscreen.tap(x,y);await page.touchscreen.tap(x,y)
    }else await page.mouse.dblclick(x,y)
    await page.waitForFunction(()=>parseFloat(document.querySelector('#zoom').textContent)>2)
    await page.waitForFunction(()=>document.querySelector('canvas').dataset.quality==='still')
    assert.notEqual((await pixels(page)).hash,initial.hash)
    await page.click('#tour');await page.click('#tour')
    assert.ok(await page.isVisible('#back'))
    await page.click('#back')
    await page.waitForFunction(()=>document.querySelector('#zoom').textContent==='1.00×')
    await page.waitForFunction(()=>document.querySelector('canvas').dataset.quality==='still')
    await paint(page)
    sameFrame(initial,await pixels(page))
    if(mobile)await page.click('#show')
    await page.fill('#seed','6439')
    await page.click('#make')
    await paint(page)
    const generated=await pixels(page)
    assert.notEqual(generated.hash,initial.hash)
    if(mobile)await page.click('#show')
    await page.fill('#seed','6439')
    await page.click('#make');await paint(page)
    sameFrame(generated,await pixels(page))
    const views=new Set()
    for(let i=0;i<4;i++){
      if(mobile)await page.click('#show')
      await page.locator('#families button').nth(i).click()
      await paint(page)
      const snap=await pixels(page)
      assert.equal(snap.error,0);assert.ok(snap.light>80,snap.hash.toString());views.add(snap.hash)
      assert.equal(await page.locator('#serial').textContent(),'0'+(i+1))
    }
    assert.equal(views.size,4)
    await page.click('#tour');await page.waitForTimeout(650)
    assert.equal(await page.locator('#name').textContent(),'Mandelbulb')
    await page.click('#tour')
    assert.equal(await page.locator('#name').textContent(),'Menger sponge')
    await page.click('#audio');assert.equal(await page.getAttribute('#audio','aria-pressed'),'true')
    await page.click('#audio')
    await page.click('#help');await page.keyboard.press('Escape')
    if(!mobile){
      await page.click('#full');await page.waitForFunction(()=>!!document.fullscreenElement)
      await page.click('#full');await page.waitForFunction(()=>!document.fullscreenElement)
      await page.click('#hide');await page.click('#reveal')
      const download=page.waitForEvent('download')
      await page.click('#snap');await page.click('#download')
      assert.match((await download).suggestedFilename(),/\.png$/)
      await page.keyboard.press('Escape')
      await page.click('#reset')
      await page.mouse.move(x,y);await page.mouse.wheel(0,-240)
      await page.waitForFunction(()=>parseFloat(document.querySelector('#zoom').textContent)>1.3)
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.equal(await page.locator('#error').isVisible(),false)
    await page.close()
    console.log(mobile?'Mobile file and touch passed':'Desktop subfolder, fullscreen, wheel and export passed')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
