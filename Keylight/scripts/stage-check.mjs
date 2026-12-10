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
    const page=await browser.newPage({viewport:{width:1100,height:430}})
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
    await page.evaluate(()=>{stage.dispose()})
    await page.close()
  }
}finally{await browser.close()}
assert.deepEqual(errors,[])
console.log('Stage smoke passed in WebGL2 and Canvas 2D.')
