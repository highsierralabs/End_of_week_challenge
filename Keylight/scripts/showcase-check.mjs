import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {build} from 'esbuild'
import assert from 'node:assert/strict'

const bundle=await build({stdin:{contents:`
  export {createStage} from './src/stage/index.ts'
  export {showcase} from './src/editor/showcase.ts'
  export {renderSong} from './src/audio/score.ts'
  export {meter} from './src/audio/analysis.ts'
`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',globalName:'Studio'})
await mkdir('shots/showcase',{recursive:true})
const browser=await chromium.launch({args:['--enable-webgl','--enable-gpu','--ignore-gpu-blocklist']})
try{
  const page=await browser.newPage({viewport:{width:920,height:420}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setContent('<style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const titles=await page.evaluate(()=>{
    window.stage=Studio.createStage(document.querySelector('canvas'))
    return Studio.showcase.map(entry=>entry.show.title)
  })
  for(const [i,title] of titles.entries()){
    const beats=await page.evaluate(index=>{
      const {show}=Studio.showcase[index],pcm=Studio.renderSong(show)
      const l=Studio.meter(pcm.left,pcm.rate),r=Studio.meter(pcm.right,pcm.rate)
      window.draw=beat=>{
        const sample=Math.floor(beat/(4*show.bars)*l.length)
        stage.draw(show,beat,Math.max(l[sample],r[sample]))
      }
      for(let bar=0;bar<show.bars;bar++)window.draw(4*bar)
      return [0,show.bars/2,show.bars*2+3,show.bars*3+1]
    },i)
    for(const [j,t] of beats.entries()){
      await page.setViewportSize(j===3?{width:390,height:227}:{width:920,height:420})
      await page.evaluate(beat=>window.draw(beat),t)
      await page.screenshot({path:'shots/showcase/'+i+'-'+j+'.png'})
    }
    console.log(title,'bar replay and captures at',beats)
  }
  console.log('renderer',await page.evaluate(()=>{stage.dispose();return stage.backend}))
  assert.deepEqual(errors,[])
}finally{await browser.close()}
