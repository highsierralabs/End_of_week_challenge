// Isolate the same entry points the studio imports. All sound data is synthetic.
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {chromium,firefox,webkit} from 'playwright'

const bundle=await build({entryPoints:['src/audio/index.ts'],write:false,bundle:true,
  format:'iife',globalName:'Sound',target:'es2022'})
const browsers=process.argv.includes('--all')?[chromium,firefox,webkit]:[chromium]
for(const type of browsers){
  const browser=await type.launch()
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent('<button>Play</button>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    await page.evaluate(()=>{
      window.synth=window.Sound.createEngine()
      window.synth.volume(0.45)
      document.querySelector('button').onclick=()=>{
        window.enabled=window.synth.enable()
      }
    })
    await page.getByRole('button').click()
    const report=await page.evaluate(async ()=>{
      await window.enabled
      const engine=window.synth
      const wait=ms=>new Promise(r=>setTimeout(r,ms))
      const show={track:'Night Drive',bpm:120,bars:4}
      let stream
      if(typeof AudioContext!=='undefined' && typeof AudioContext.prototype.createMediaStreamDestination==='function')stream=engine.stream()
      const begin=performance.now()
      engine.play(show,15.85)
      const renderedMs=performance.now()-begin
      await wait(290)
      const looped=engine.beat(),energy=engine.energy()
      engine.pause()
      const paused=engine.beat()
      await wait(100)
      const frozen=engine.beat()
      engine.play(show,6)
      await wait(125)
      const seeked=engine.beat()
      engine.pause()

      if(typeof AudioContext==='undefined'){
        let silentRejected=false
        try{await engine.load(new File(['x'],'x.wav'))}catch{silentRejected=true}
        engine.dispose()
        return {renderedMs,looped,energy,paused,frozen,seeked,silentRejected}
      }
      const rate=22050, length=rate*8
      const bytes=new ArrayBuffer(44+2*length)
      const v=new DataView(bytes)
      function label(i,str){for(const ch of str)v.setUint8(i++,ch.charCodeAt(0))}
      label(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);label(8,'WAVEfmt ')
      v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true)
      v.setUint32(24,rate,true);v.setUint32(28,rate*2,true)
      v.setUint16(32,2,true);v.setUint16(34,16,true)
      label(36,'data');v.setUint32(40,length*2,true)
      for(let i=0;i<length;i++){
        const t=i/rate-0.19
        const dt=t%0.6
        if(t>=0 && dt<0.095)v.setInt16(44+i*2,30000*Math.sin(Math.PI*2*dt*100)*Math.exp(-50*dt),true)
      }
      const loaded=await engine.load(new File([bytes],'beat.wav',{type:'audio/wav'}))
      let rejected=false
      try{await engine.load(new File(['broken'],'fault.wav'))}catch{rejected=true}
      engine.offset(loaded.offset)
      engine.volume(0)
      engine.play({...show,bpm:loaded.bpm},0)
      const pulse=engine.energy()
      await wait(255)
      const tail=engine.energy()
      engine.pause()
      engine.original()
      engine.play({...show,track:'Mirage'},5)
      await wait(100)
      const original=engine.energy()
      const capture=stream ? stream===engine.stream() && stream.getAudioTracks().length===1 : null
      engine.dispose();engine.dispose()
      const ended=stream ? stream.getAudioTracks()[0].readyState : null
      return {renderedMs,looped,energy,paused,frozen,seeked,loaded,rejected,pulse,tail,original,capture,ended}
    })
    console.log(type.name(),report)
    assert.ok(report.looped>0 && report.looped<1.8)
    assert.ok(report.energy>0 && report.energy<=1)
    assert.equal(report.frozen,report.paused)
    assert.ok(report.seeked>6 && report.seeked<7.6)
    if('silentRejected' in report){
      assert.equal(report.silentRejected,true)
      assert.deepEqual(errors,[])
      continue
    }
    assert.equal(report.loaded.bpm,100)
    assert.ok(Math.abs(report.loaded.offset-0.19)<0.015)
    assert.equal(report.rejected,true)
    assert.ok(report.pulse>0.5 && report.pulse>report.tail)
    assert.ok(report.original>0)
    if(report.capture!==null){
      assert.equal(report.capture,true)
      assert.equal(report.ended,'ended')
    }
    assert.deepEqual(errors,[])
  }finally{
    await browser.close()
  }
}
