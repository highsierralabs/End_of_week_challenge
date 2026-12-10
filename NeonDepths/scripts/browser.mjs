import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
export const file=pathToFileURL('dist/index.html').href
export const launch=()=>chromium.launch({channel:'chromium',args:['--enable-gpu','--ignore-gpu-blocklist']})
export async function serve(){
  const site=readFileSync('dist/index.html')
  const path='/End_of_week_challenge/neon-depths/'
  const server=createServer((req,res)=>{
    if(req.url===path||req.url===path+'index.html'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      res.end(site)
    }else{res.writeHead(404);res.end()}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  return {url:'http://127.0.0.1:'+server.address().port+path,close:()=>{server.close();server.closeAllConnections()}}
}
export async function ready(page,url){
  page.setDefaultTimeout(12000)
  await page.goto(url)
  await page.waitForSelector('#families button',{state:'attached'})
  await page.evaluate(()=>document.fonts.ready)
  await paint(page)
}
export const paint=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
export const pixels=page=>page.evaluate(()=>{
  const el=document.querySelector('canvas'),gl=el.getContext('webgl2')
  const w=el.width,h=el.height
  const data=new Uint8Array(w*h*4)
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data)
  const samples=[]
  let dark=0,light=0,hash=17
  for(let i=0;i<data.length;i+=4*53){
    if(i%(4*53*5)===0)samples.push(data[i],data[i+1],data[i+2])
    const peak=Math.max(data[i],data[i+1],data[i+2])
    if(peak<65)dark++
    if(peak>130)light++
    hash=(Math.imul(hash,31)+data[i]+(data[i+1]<<8)+(data[i+2]<<16))>>>0
  }
  return {hash,light,dark,samples,error:gl.getError()}
})
