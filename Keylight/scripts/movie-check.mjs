import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {serve} from './server.mjs'
import {formatSizes} from '../src/stage/camera.ts'
const site=await serve(),browser=await chromium.launch({args:['--enable-gpu']})
const folder='shots/film'
function probe(path){
  return JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',path],{encoding:'utf8'})).streams
}
try{
  await mkdir(folder,{recursive:true})
  const p=await browser.newPage({viewport:{width:1024,height:768}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(14000)
  await p.goto(site.url)
  await p.selectOption('#bars','4')
  await p.fill('#bpm','180')
  await p.press('#bpm','Tab')
  for(const [size,[width,height]] of Object.entries(formatSizes)){
    await p.click('#export')
    await p.selectOption('#format',size)
    await p.check('#glide')
    const png=p.waitForEvent('download')
    await p.click('#still')
    const picture=folder+'/'+size+'.png'
    await (await png).saveAs(picture)
    const [image]=probe(picture)
    assert.deepEqual([image.width,image.height],[width,height])
    await p.click('#export')
    const movie=p.waitForEvent('download')
    await p.click('#movie')
    await p.waitForTimeout(950)
    await p.setViewportSize({width:390,height:800})
    await p.waitForTimeout(700)
    await p.setViewportSize({width:1200,height:720})
    const path=folder+'/'+size+'.webm'
    await (await movie).saveAs(path)
    const streams=probe(path)
    const video=streams.find(s=>s.codec_type==='video')
    assert.ok(streams.some(s=>s.codec_type==='audio'))
    assert.deepEqual([video.width,video.height],[width,height])
    assert.ok(+video.nb_read_frames>40)
    console.log(size,video.width,video.height,video.nb_read_frames,'frames plus audio')
    assert.equal(await p.locator('#scene').evaluate(c=>c.width===c.clientWidth),true)
  }
  await p.click('#export')
  await p.click('#movie')
  await p.click('#cancel')
  assert.ok(await p.isEnabled('#play'))
  assert.deepEqual(errors,[])
}finally{await browser.close();site.close()}
