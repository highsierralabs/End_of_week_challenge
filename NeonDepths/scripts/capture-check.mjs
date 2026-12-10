import {launch,serve,ready,file,paint,pixels} from './browser.mjs'
import {mkdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('shots',{recursive:true})
const server=await serve()
const b=await launch()
try{
  const context=await b.newContext({viewport:{width:1240,height:800},reducedMotion:'reduce'})
  const errors=[]
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)))
  const p=await context.newPage()
  await p.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:undefined})})
  await ready(p,server.url)
  await p.click('#snap')
  await p.waitForSelector('#proofImage[src]')
  await p.screenshot({path:'shots/studio.jpg',quality:93})
  for(const [width,height] of [[3840,2160],[1080,1920],[2048,2048],[1920,1080]]){
    await p.selectOption('#size',String(width))
    const result=p.waitForEvent('download',{timeout:30000})
    await p.click('#download')
    const data=readFileSync(await (await result).path())
    assert.equal(data.subarray(1,4).toString(),'PNG')
    assert.equal(data.readUInt32BE(16),width);assert.equal(data.readUInt32BE(20),height)
    const center=await p.evaluate(async base64=>{
      const img=new Image()
      img.src='data:image/png;base64,'+base64
      await img.decode()
      const c=document.createElement('canvas')
      c.width=192;c.height=Math.round(c.width*img.height/img.width)
      const g=c.getContext('2d')
      g.drawImage(img,0,0,c.width,c.height)
      const pixels=g.getImageData(0,0,c.width,c.height).data
      let sx=0,sy=0,count=0
      for(let i=0;i<pixels.length;i+=4){
        const value=Math.max(pixels[i],pixels[i+1],pixels[i+2])
        if(value<135)continue
        sx+=(i/4%c.width)+.5;sy+=Math.floor(i/4/c.width)+.5;count++
      }
      return [sx/count/c.width,sy/count/c.height]
    },data.toString('base64'))
    console.log(width,height,data.length,center)
    assert.ok(center.every(n=>Math.abs(.5-n)<.1))
  }
  await p.keyboard.press('Escape')
  await p.fill('#seed','9201');await p.click('#make')
  await p.click('#plus');await p.waitForTimeout(250)
  const expected=await pixels(p)
  await p.click('#snap');await p.click('#keep');await p.click('#copy')
  const link=await p.inputValue('#manual')
  assert.ok(link.startsWith(server.url+'#nd1='))
  const other=await context.newPage()
  await ready(other,link)
  const shared=await pixels(other)
  const diff=shared.samples.reduce((s,v,i)=>s+Math.abs(v-expected.samples[i]),0)/shared.samples.length
  assert.ok(diff<.33)
  await other.click('#snap')
  assert.equal(await other.locator('.recall').count(),1)
  await p.keyboard.press('Escape')
  await p.locator('#families button').nth(3).click()
  await p.click('#snap')
  await p.click('.recall')
  await paint(p)
  assert.equal(await p.inputValue('#seed'),'9201')
  await p.click('#snap')
  await other.click('.remove')
  assert.equal(await other.locator('.recall').count(),0)
  await p.waitForSelector('.recall',{state:'detached'})
  await p.keyboard.press('Escape')
  await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('unavailable')}}))
  await ready(p,file)
  await p.click('#snap');await p.click('#keep')
  assert.match(await p.textContent('#feedback'),/session/)
  await p.click('#copy');assert.ok((await p.inputValue('#manual')).startsWith('https://'))
  assert.deepEqual(errors,[])
  console.log('Links, storage, recall and manual copy passed')
}finally{await b.close();server.close()}
