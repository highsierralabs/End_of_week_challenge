import {build} from 'esbuild'
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

const code=(await build({entryPoints:['src/stage/index.ts'],bundle:true,write:false,format:'iife',globalName:'KeylightStage'})).outputFiles[0].text
const errors=[]
await mkdir('shots/stage',{recursive:true})
const browser=await chromium.launch({args:['--enable-gpu']})
try{
  for(const fallback of [false,true]){
    const page=await browser.newPage({hasTouch:true,viewport:{width:1100,height:430}})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh;display:block;touch-action:none}</style><canvas></canvas>')
    await page.addScriptTag({content:code})
    const backend=await page.evaluate(fallback=>{
      const canvas=document.querySelector('canvas')
      if(fallback){
        const get=canvas.getContext.bind(canvas)
        canvas.getContext=(s,...rest)=>s==='webgl2'?null:get(s,...rest)
      }
      window.stage=window.KeylightStage.createStage(canvas)
      window.show={title:'Test',bpm:110,bars:8,track:'Night Drive',
        hardware:{layout:'Compact',caps:'Midnight',finish:'Graphite',switches:'Linear',glow:.87},
        clips:[{id:1,start:0,length:32,lane:0,pattern:'Wave',zone:'All',color:'#00eaff',endColor:'#ff249d',intensity:1,speed:1},
          {id:2,start:0,length:4,lane:2,pattern:'Pulse',zone:'Space',color:'#ff296b',endColor:'#ffae36',intensity:1,speed:1}]}
      stage.draw(show,0,0)
      return stage.backend
    },fallback)
    assert.equal(backend,fallback?'flat':'webgl')
    const take=async suffix=>{await page.screenshot({path:'shots/stage/'+backend+'-'+suffix+'.png'})}
    await take('hero')
    const pixels=()=>page.evaluate(()=>document.querySelector('canvas').toDataURL())
    const before=await pixels()
    await page.mouse.move(522,242);await page.mouse.down()
    if(!fallback)assert.ok(await pixels()!==before,'a key press changes the rendered frame')
    await page.mouse.move(385,213,{steps:2});await page.mouse.up()
    if(!fallback)assert.ok(await pixels()!==before,'drag rotates the keyboard')
    await take('orbit')
    for(const [layout,caps,finish,view] of [['Full','Candy','Violet','Top'],['Tenkeyless','Ivory','Rose','Hero'],['Compact','Glass','Chrome','Detail']]){
      await page.evaluate(([layout,caps,finish,view])=>{
        stage.view(view)
        Object.assign(show.hardware,{layout,caps,finish})
        stage.draw(show,6,.7)
      },[layout,caps,finish,view])
      await take(layout)
    }
    await page.setViewportSize({width:390,height:245})
    await page.evaluate(()=>{stage.view('Hero');Object.assign(show.hardware,{caps:'Midnight',finish:'Graphite'});stage.draw(show,0,0)})
    await take('mobile')
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>{show.hardware.layout='Full';stage.draw(show,0,0)})
    await take('portrait')
    await page.setViewportSize({width:1600,height:340})
    await page.evaluate(()=>{show.hardware.layout='Compact';stage.draw(show,0,0)})
    await take('wide')
    await page.evaluate(()=>{
      for(const pattern of ['Solid','Wave','Chase','Rain','Spark','Spectrum','Pulse','Ripple']){
        show.clips[0].pattern=pattern
        stage.draw(show,5.25,.8)
      }
    })
    if(!fallback){
      await page.setViewportSize({width:1100,height:430})
      await page.evaluate(()=>{stage.view('Hero');stage.draw(show,0,0);stage.inspect(true)})
      for(const name of ['Linear','Tactile','Clicky']){
        await page.evaluate(kind=>{show.hardware.switches=kind;stage.draw(show,0,0)},name)
        await take('exhibit-'+name)
      }
      const published=await pixels()
      await page.mouse.move(550,204);await page.mouse.down()
      await page.waitForTimeout(185)
      await take('pressed')
      assert.ok((await pixels())!==published,'inspect switch travelled downward')
      await page.mouse.up()
      await page.waitForTimeout(200)
      assert.ok((await pixels())===published,'spring returned after release')
      for(const [width,height] of [[390,227],[320,220],[390,844],[1366,305],[960,340],[1280,720]]){
        await page.setViewportSize({width,height})
        await page.evaluate(()=>stage.draw(show,0,0))
        await take('exhibit-'+width+'x'+height)
      }
      await page.evaluate(()=>{document.body.classList.add('expanded');stage.draw(show,0,0)})
      await take('presentation')
      await page.setViewportSize({width:390,height:245})
      await page.evaluate(()=>{document.body.classList.remove('expanded');stage.inspect(false);stage.view('Hero')})
      const home=await pixels()
      const cdp=await page.context().newCDPSession(page)
      const touch=(type,xs)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:145,id}))})
      await touch('touchStart',[120,250])
      await touch('touchMove',[75,295]);await touch('touchEnd',[])
      assert.ok(await pixels()!==home,'two fingers enlarged the keyboard')
      await page.touchscreen.tap(197,140);await page.touchscreen.tap(197,140)
      await page.waitForTimeout(325)
      assert.ok(await pixels()===home,'double tap restored the hero')
      await touch('touchStart',[155]);await touch('touchCancel',[])
      assert.ok(await pixels()===home,'cancellation releases an active key')
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.mouse.move(155,145);await page.mouse.down()
      const immediate=await pixels()
      await page.waitForTimeout(90)
      assert.ok(await pixels()===immediate&&immediate!==home,'reduced motion uses a single step')
      await page.mouse.up()
      assert.ok(await pixels()===home,'reduced motion releases immediately')
      await cdp.detach()
      // Repeated frame submission catches slow allocation paths, without setting a hardware threshold.
      const rates=await page.evaluate(()=>{
        const samples=[]
        for(const inspect of [false,true]){
          stage.inspect(inspect)
          const start=performance.now()
          for(let i=0;i<30;i++)stage.draw(show,i/10,.5)
          samples.push(Math.round((performance.now()-start)*10/30)/10)
        }
        return samples
      })
      console.log('390x245 mean frame submission (ms, board and switch)',rates)
    }
    await page.evaluate(()=>{stage.dispose()})
    await page.close()
  }
}finally{await browser.close()}
assert.deepEqual(errors,[])
console.log('Stage smoke passed in WebGL2 and Canvas 2D.')
