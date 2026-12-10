// Production regression test. Requires FFmpeg, Playwright Chromium and a built site.
import {execFileSync} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve} from './server.mjs'

const site=await serve(),browser=await chromium.launch({args:['--enable-gpu']})
const folder='shots/recording'
function fixture(silent){
  const name=silent?'quiet.wav':'pulse.wav'
  const buffer=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',silent?'anullsrc=r=24000:cl=mono':
    'aevalsrc=0.7*sin(2*PI*250*t)*lt(mod(t\\,0.4)\\,0.05):s=24000','-t','7','-f','wav','-'])
  return {name,buffer,mimeType:'audio/wav'}
}
try{
  await mkdir(folder,{recursive:true})
  const p=await browser.newPage({viewport:{width:840,height:740}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(site.url)
  await p.selectOption('#bars','4')
  await p.click('[data-panel=audio]')
  async function load(silent){
    const file=fixture(silent)
    await p.setInputFiles('#file',file)
    await p.waitForFunction(name=>document.querySelector('.filename')?.textContent===name,file.name)
    if(!silent)assert.equal(await p.inputValue('#bpm'),'150')
    await p.fill('#bpm','150')
    await p.press('#bpm','Tab')
  }
  async function movie(name,quiet){
    await p.click('#export')
    const file=p.waitForEvent('download',{timeout:20000})
    await p.click('#movie')
    const path=folder+'/'+name+'.webm'
    await (await file).saveAs(path)
    const pcm=execFileSync('ffmpeg',['-v','error','-i',path,'-ac','1','-ar','8000','-f','f32le','-'])
    const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/4)
    const peak=samples.reduce((v,x)=>Math.max(v,Math.abs(x)),0)
    console.log(name,'peak',peak,'seconds',samples.length/8000)
    assert.ok(samples.length/8000>5.9&&samples.length/8000<6.9)
    assert.ok(quiet?peak===0:peak>0.1)
  }
  await load(false)
  await movie('audible',false)
  await p.click('#mute')
  await movie('muted',true)
  await p.click('#mute')
  await load(true)
  await movie('replaced',true)
  await p.addInitScript(()=>{
    const Real=AudioContext
    window.AudioContext=class extends Real{
      get state(){return 'suspended'}
      resume(){return new Promise(resolve=>window.release=resolve)}
    }
  })
  await p.reload()
  await p.click('#export')
  await p.click('#movie')
  await p.click('#cancel')
  assert.equal(await p.locator('header').evaluate(e=>e.inert),false)
  await p.evaluate(()=>window.release())
  await p.waitForTimeout(200)
  assert.equal(await p.isVisible('#recording'),false)
  assert.equal(await p.getAttribute('#play','aria-label'),'Play')
  assert.deepEqual(errors,[])
  console.log('Cancelled while starting. Editor stayed unlocked.')
}finally{await browser.close();site.close()}
