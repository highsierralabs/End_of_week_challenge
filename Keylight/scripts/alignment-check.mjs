// Isolate the waveform dialog and simulate visitor gestures with local generated PCM.
import {build} from 'esbuild'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium,firefox,webkit} from 'playwright'

const [bundle,base,css]=await Promise.all([
  build({stdin:{contents:`
    export {mountAlignment} from './src/audio/alignment.ts'
    export {createWaveform} from './src/audio/waveform.ts'
  `,resolveDir:process.cwd(),loader:'ts'},write:false,format:'iife',globalName:'Kit',bundle:true}),
  readFile('src/studio.css','utf8'),readFile('src/audio/alignment.css','utf8')
])
await mkdir('shots/alignment',{recursive:true})
for(const type of process.argv.includes('--all')?[chromium,firefox,webkit]:[chromium]){
  const browser=await type.launch()
  try{
    for(const [w,h,touch] of [[1100,810,false],[390,844,true],[320,568,true]]){
      const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:touch})
      page.setDefaultTimeout(4000)
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.setContent(`<style>${css}\n${base.replace(/@import[^;]+;/g,'')}</style>
        <dialog aria-labelledby="name"><div class="modalTitle"><h2 id="name">Align the beat</h2>
        <button aria-label="Close">×</button></div><div id="body"></div></dialog>`)
      await page.addScriptTag({content:bundle.outputFiles[0].text})
      if(type===chromium)await page.addScriptTag({path:'node_modules/axe-core/axe.min.js'})
      await page.evaluate(()=>{
        const duration=53.25,length=8000*duration
        const samples=new Float32Array(length)
        for(let i=0;i<length;i++){
          const t=i/8000-0.18, phase=t%0.5
          if(t<0)continue
          samples[i]=Math.sin(t*745)*(Math.exp(-phase*25)*0.6+
            0.25*Math.exp(-phase%0.25*26)*(0.6+0.4*Math.sin(t*4)))
        }
        const wave=Kit.createWaveform({length,duration,numberOfChannels:1,getChannelData:()=>samples})
        document.querySelector('dialog').showModal()
        window.plays=0
        window.stops=0
        window.dispose=Kit.mountAlignment(document.querySelector('#body'),wave,120,0.18,
          (bpm,t)=>{window.applied={bpm,t}},async()=>{window.plays++;return ()=>{window.stops++}},()=>2)
      })
      const click=selector=>touch?page.tap(selector):page.click(selector)
      const check=()=>page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth)
      await page.waitForFunction(()=>document.querySelector('[data-detail]').width>0)
      await page.screenshot({path:'shots/alignment/'+type.name()+'-'+w+'.png'})
      assert.equal(await check(),true,'horizontal overflow')
      if(type===chromium){
        const violations=await page.evaluate(async()=>{
          const report=await window.axe.run(document.querySelector('dialog'))
          return report.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))
        })
        assert.deepEqual(violations,[])
      }
      await click('[data-listen]')
      assert.equal(await page.textContent('[data-listen]'),'Stop')
      assert.match(await page.textContent('[data-time]'),/^0:01\.180/)
      await page.fill('[data-tempo]','90')
      await page.waitForTimeout(30)
      assert.match(await page.textContent('[data-time]'),/^0:01\.180/)
      await page.fill('[data-tempo]','120')
      await click('[data-next]')
      assert.equal(await page.inputValue('[data-start]'),'0.190')
      assert.equal(await page.evaluate(()=>window.stops),1)
      await click('[data-snap]')
      assert.ok(Math.abs(Number(await page.inputValue('[data-start]'))-0.18)<0.005)
      await click('[data-in]')
      assert.equal(await page.textContent('[data-span]'),'2 s')
      await click('[data-over]')
      const middle=Number(await page.inputValue('[data-start]'))
      assert.ok(Math.abs(middle-53.25/2)<0.35)
      await click('[data-detail]')
      assert.ok(Number(await page.inputValue('[data-start]'))>middle+0.55)
      await page.press('[data-detail]','Home')
      await page.press('[data-detail]','ArrowRight')
      await page.press('[data-detail]','Shift+ArrowRight')
      assert.equal(await page.inputValue('[data-start]'),'0.011')
      await page.press('[data-detail]','End')
      assert.equal(await page.inputValue('[data-start]'),'53.249')
      await click('[data-reset]')
      const tap=page.locator('[data-tap]')
      if(touch)await tap.tap()
      else await tap.press('Space')
      assert.match(await page.textContent('[data-message]'),/Two more/)
      await page.fill('[data-tempo]','45')
      await click('[data-apply]')
      assert.equal(await page.evaluate(()=>window.applied),undefined)
      await page.fill('[data-tempo]','126')
      await page.fill('[data-start]','0.213')
      await click('[data-listen]')
      await click('[data-apply]')
      assert.deepEqual(await page.evaluate(()=>window.applied),{bpm:126,t:0.213})
      assert.equal(await page.evaluate(()=>window.stops),2)
      await page.evaluate(()=>window.dispose())
      assert.equal(await page.locator('.kl-align').count(),0)
      assert.deepEqual(errors,[])
      console.log(type.name(),w,'px',touch?'touch':'mouse','passed')
      await page.close()
    }
  }finally{await browser.close()}
}
