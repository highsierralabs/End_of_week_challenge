import assert from 'node:assert/strict'
import {file,launch,ready,paint,pixels} from './browser.mjs'
const b=await launch()
try{
  const p=await b.newPage({viewport:{width:1120,height:720}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await ready(p,file)
  for(let kind=0;kind<4;kind++){
    await p.locator('#families button').nth(kind).click()
    await paint(p)
    const stats=await p.evaluate(async()=>{
      const c=document.querySelector('canvas')
      const gl=c.getContext('webgl2')
      const read=()=>{
        const data=new Uint8Array(c.width*c.height*4)
        gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,data)
        return data
      }
      const frame=()=>new Promise(res=>requestAnimationFrame(res))
      const before=read()
      const slider=document.querySelector('#knobs input[type=range]')
      slider.dispatchEvent(new Event('input'))
      await frame()
      const moving=read()
      let sum=0
      for(let i=0;i<before.length;i++)sum+=Math.abs(before[i]-moving[i])
      slider.dispatchEvent(new Event('change'))
      await frame()
      document.querySelector('#rotate').click()
      const times=[]
      let prev=performance.now()
      for(let i=0;i<36;i++){
        await frame()
        const now=performance.now()
        if(i>=6)times.push(now-prev)
        prev=now
      }
      document.querySelector('#rotate').click()
      times.sort((a,b)=>a-b)
      return {meanDifference:sum/(c.width*c.height*3),medianMs:times[15],p90Ms:times[26],error:gl.getError()}
    })
    console.log(kind,stats)
    assert.equal(stats.error,0)
    assert.ok(stats.meanDifference>0&&stats.meanDifference<25)
  }
  await paint(p)
  const initial=await pixels(p)
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    const c=document.querySelector('canvas')
    const ext=c.getContext('webgl2').getExtension('WEBGL_lose_context')
    if(!ext)return reject(Error('No context loss extension'))
    c.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),120),{once:true})
    c.addEventListener('webglcontextrestored',()=>resolve(),{once:true})
    ext.loseContext()
    setTimeout(()=>reject(Error('restore timeout')),6000)
  }))
  await paint(p)
  const restored=await pixels(p)
  const mean=initial.samples.reduce((v,x,i)=>v+Math.abs(x-restored.samples[i]),0)/initial.samples.length
  console.log('Context restoration · mean channel difference',mean)
  assert.ok(mean<.33)
  assert.deepEqual(errors,[])
}finally{await b.close()}
