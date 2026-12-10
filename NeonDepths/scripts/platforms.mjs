import {chromium,firefox,webkit} from 'playwright'
import {file,ready,paint,pixels} from './browser.mjs'
import assert from 'node:assert/strict'
for(const name of process.argv.length>2?process.argv.slice(2):['firefox','webkit','swiftshader','disabled']){
  const engine=({firefox,webkit})[name]||chromium
  const options=engine===chromium?{channel:'chromium',args:name==='disabled'?['--disable-webgl']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}:{}
  const b=await engine.launch(options)
  try{
    const p=await b.newPage({viewport:{width:640,height:480},reducedMotion:'reduce'})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto(file)
    await p.waitForFunction(()=>!document.querySelector('#error').hidden||document.querySelectorAll('#families button').length===4,null,{timeout:45000})
    const failure=await p.textContent('#error')
    console.log(name,b.version(),failure||'initialized')
    if(failure){
      assert.match(failure,/WebGL 2 is unavailable/)
      assert.ok(await p.isVisible('#error'))
      continue
    }
    assert.notEqual(name,'disabled')
    await ready(p,file)
    const a=await pixels(p)
    assert.ok(a.light>100&&a.dark>100&&a.error===0)
    await p.click('#show')
    await p.locator('#families button').nth(3).click()
    await paint(p)
    assert.equal(await p.textContent('#name'),'Menger sponge')
    await p.focus('#view');await p.keyboard.press('+')
    await p.waitForFunction(()=>document.querySelector('#zoom').textContent==='1.25×')
    await p.keyboard.press('Home');await paint(p)
    assert.equal(await p.textContent('#zoom'),'1.00×')
    const c=await pixels(p)
    assert.ok(c.light>90&&c.error===0&&c.hash!==a.hash)
    assert.deepEqual(errors,[])
    console.log(name,'file, rendered pixels, gallery and keyboard zoom passed')
  }finally{await b.close()}
}
