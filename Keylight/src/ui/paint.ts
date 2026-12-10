import {type Show,type Clip,type Motion} from '../contracts.ts'
import {field,layout,keyIndex,targeted} from '../stage/field.ts'
import {neutral,pack,unpack} from '../editor/articulation.ts'
import {button,get,field as input} from './icons.ts'

export function paint(show:Show,clip:Clip,apply:(next:Clip)=>void,close:()=>void){
  const board=layout(show.hardware.layout)
  const keys=board.keys.map(keyIndex)
  const motion={...neutral,...clip.motion}
  const selected=clip.mask?unpack(clip.mask):new Set(board.keys.filter(k=>targeted(clip,k)).map(keyIndex))
  let changed=false,live=false,animation=0
  const controls=(id:keyof Motion,name:string,max:number,unit:string)=>
    `<label class="range">${name}<input type="range" min="0" max="${max}" id="${id}" value="${motion[id]}"><output>${motion[id]}${motion[id]===1&&unit===' beats'?' beat':unit}</output></label>`
  get('body').innerHTML=`<div class="paint">
    <div class="phead"><strong>${clip.pattern} · ${clip.length} beats</strong><output id="count" aria-live="polite"></output></div>
    <p>Tap a key or sweep across a group. A painted set replaces the clip’s key zone.</p>
    <div class="shortcuts"><button id="allKeys">All</button><button id="noKeys">Clear</button><button id="invert">Invert</button><button id="wasd">WASD</button><button id="homeRow">Home row</button></div>
    <div id="padWindow"><div id="pad" aria-label="Keys to light" role="group"></div></div>
    <div class="panKeys"><span>Scroll</span><input type="range" aria-label="Scroll keyboard" id="panKeys" min="0" max="1000" value="0"></div>
    <div class="phead"><h3>Clip dynamics</h3><button id="audition" aria-pressed="false">Preview lights</button></div>
    <div class="pair dynamics">
      ${controls('fadeIn','Fade in',16,' beats')}${controls('fadeOut','Fade out',16,' beats')}
      ${controls('react','Music',100,'%')}<label class="flip"><input type="checkbox" id="reverse" ${motion.reverse?'checked':''}>Reverse pattern</label>
    </div>
    <p id="paintTip">Fades shrink to fit the clip. Music controls how strongly the light follows the volume of the song.</p>
    <div class="pair"><button id="cancelPaint">Cancel</button><button class="primary" id="applyPaint">Apply to clip</button></div>
  </div>`
  const pad=get('pad'), scroller=get('padWindow'), slider=input('panKeys')
  pad.style.aspectRatio=board.width+'/'+board.depth
  pad.style.minWidth=board.width*31+'px'
  function size(){
    slider.parentElement!.hidden=scroller.scrollWidth<=scroller.clientWidth
    sync()
  }
  function sync(){slider.value=String(Math.round(scroller.scrollLeft/Math.max(1,scroller.scrollWidth-scroller.clientWidth)*1000))}
  scroller.onscroll=sync
  slider.oninput=()=>scroller.scrollLeft=Number(slider.value)/1000*(scroller.scrollWidth-scroller.clientWidth)
  const resize=new ResizeObserver(size)
  resize.observe(scroller)
  const tiles=board.keys.map((k,i)=>{
    const tile=document.createElement('button')
    tile.dataset.key=String(keys[i])
    tile.textContent=k.label===' '?'Space':k.label
    tile.title=k.code
    tile.setAttribute('aria-label',tile.textContent===k.code?k.code:`${tile.textContent} (${k.code})`)
    tile.style.cssText=`left:${(k.x-k.w/2+board.width/2)/board.width*100}%;top:${(k.z-k.h/2+board.depth/2)/board.depth*100}%;width:${k.w/board.width*100}%;height:${k.h/board.depth*100}%`
    if(tile.textContent.length>2)tile.className='long'
    tile.onclick=e=>{if(e.detail===0)toggle(keys[i],!selected.has(keys[i]))}
    pad.append(tile)
    return tile
  })
  function result(){
    const next={...clip}
    if(changed)next.mask=pack(selected)
    if(Object.keys(motion).some(k=>motion[k as keyof Motion]!==neutral[k as keyof Motion]))next.motion={...motion}
    else delete next.motion
    return next
  }
  function refresh(){
    let count=0
    for(const [i,tile] of tiles.entries()){
      const active=selected.has(keys[i])
      if(active)count++
      tile.setAttribute('aria-pressed',String(active))
      tile.style.removeProperty('--key')
    }
    get('count').textContent=count+' of '+tiles.length+' keys'
    button('applyPaint').disabled=changed&&!count
    button('audition').disabled=!count
    if(!count&&live)preview(false)
  }
  function toggle(i:number,value:boolean){
    if(value===selected.has(i))return
    if(value)selected.add(i)
    else selected.delete(i)
    changed=true;refresh()
  }
  let pointer=-1,wanted=false
  function stroke(e:PointerEvent){
    const hit=document.elementFromPoint(e.clientX,e.clientY) as HTMLElement|null
    if(hit?.dataset.key!==undefined&&pad.contains(hit))toggle(Number(hit.dataset.key),wanted)
  }
  pad.onpointerdown=e=>{
    const target=(e.target as HTMLElement).dataset.key
    if(e.button!==0||pointer!==-1||target===undefined)return
    wanted=!selected.has(Number(target))
    pointer=e.pointerId;pad.setPointerCapture(pointer);stroke(e)
  }
  pad.onpointermove=e=>{if(e.pointerId===pointer)stroke(e)}
  pad.onlostpointercapture=()=>{pointer=-1}
  function assign(fn:(code:string,i:number)=>boolean){
    const keep=board.keys.filter(k=>fn(k.code,keyIndex(k))).map(keyIndex)
    selected.clear()
    keep.forEach(i=>selected.add(i))
    changed=true;refresh()
  }
  button('allKeys').onclick=()=>assign(()=>true)
  button('noKeys').onclick=()=>assign(()=>false)
  button('invert').onclick=()=>assign((_,i)=>!selected.has(i))
  button('wasd').onclick=()=>assign(code=>/^Key[WASD]$/.test(code))
  button('homeRow').onclick=()=>assign(code=>/^Key[ASDFGHJKL]$/.test(code)||code==='Semicolon')
  function preview(on:boolean){
    live=on
    button('audition').textContent=on?'Stop preview':'Preview lights'
    button('audition').setAttribute('aria-pressed',String(on))
    cancelAnimationFrame(animation)
    if(!on){refresh();return}
    const start=performance.now()
    const animate=()=>{
      const t=(performance.now()-start)*show.bpm/60000%clip.length
      const light=field({...show,clips:[result()]},board,clip.start+t,0.25+0.75*Math.exp(-4*(t%1)))
      for(const [i,tile] of tiles.entries()){
        const rgb=light[i].map(x=>Math.round(255*x))
        tile.style.setProperty('--key','rgb('+rgb.join(',')+')')
      }
      animation=requestAnimationFrame(animate)
    }
    animate()
  }
  for(const id of ['fadeIn','fadeOut','react'] as const){
    const control=input(id)
    control.oninput=()=>{
      motion[id]=Number(control.value)
      control.nextElementSibling!.textContent=control.value+(id==='react'?'%':motion[id]===1?' beat':' beats')
    }
  }
  input('reverse').onchange=()=>motion.reverse=input('reverse').checked
  button('audition').onclick=()=>preview(!live)
  button('applyPaint').onclick=()=>{apply(result());close()}
  button('cancelPaint').onclick=close
  refresh();size()
  return ()=>{cancelAnimationFrame(animation);resize.disconnect()}
}
