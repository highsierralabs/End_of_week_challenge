import {mkdirSync,statSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {launch,ready,paint,file} from './browser.mjs'
mkdirSync('shots/film',{recursive:true})
mkdirSync('docs/screenshots',{recursive:true})
const b=await launch()
try{
  const p=await b.newPage({viewport:{width:1440,height:810},reducedMotion:'reduce'})
  await ready(p,file)
  async function still(fileName){
    await paint(p)
    await p.waitForFunction(()=>document.querySelector('canvas').dataset.quality==='still')
    await p.screenshot({path:'shots/'+fileName+'.jpg',quality:96})
  }
  await still('cover')
  const r=await p.locator('#view').boundingBox()
  const x=r.width/2,y=r.height/2
  let frame=0
  const chapters=[0,2,3,1]
  for(const k of chapters){
    await p.locator('#families button').nth(k).click()
    for(let t=0;t<20;t++){
      if(t){
        await p.mouse.move(x,y)
        await p.mouse.down()
        await p.mouse.move(x-10,y+(k===0?-5:k===2?3:-2))
        await p.mouse.up()
      }
      await p.mouse.move(8,180)
      await still('film/'+frame++)
    }
  }
  await p.locator('#families button').first().click()
  await p.click('#about');await paint(p);await still('section')
  await p.keyboard.press('Escape')
  await p.click('#tour')
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.locator('#seek').evaluate(e=>{e.value='75100';e.dispatchEvent(new Event('input'))})
  await still('tunnel')
}finally{await b.close()}
const ff=(...args)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args],{stdio:'inherit'})
for(const [src,dest] of [['cover','card'],['section','section'],['tunnel','tunnel']]){
  ff('-i','shots/'+src+'.jpg','-vf','scale=1200:675:flags=lanczos','-q:v','3','docs/screenshots/'+dest+'.jpg')
}
const out='docs/screenshots/neon-depths.gif'
for(const [width,count,rate,colors] of [[640,80,12,192],[576,80,12,144],[544,80,12,128],[512,80,12,112],[480,80,12,96],[576,40,7,144]]){
  const pick=count===40?'select=not(mod(n\\,2)),setpts=N/('+rate+'*TB),':''
  const filter=pick+'scale='+width+':-1:flags=lanczos,split[s][v];[s]palettegen=max_colors='+colors+':reserve_transparent=0:stats_mode=diff[p];[v][p]paletteuse=dither=none:diff_mode=rectangle'
  ff('-framerate',String(rate),'-i','shots/film/%d.jpg','-filter_complex',filter,'-frames:v',String(count),'-loop','0',out)
  console.log(width,count,rate,colors,statSync(out).size)
  if(statSync(out).size<3990000)break
}
