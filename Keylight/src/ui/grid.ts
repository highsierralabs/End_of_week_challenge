import {type Show,type Clip,laneNames} from '../contracts.ts'
import {free} from '../editor/model.ts'
import {button, get, icon, field} from './icons.ts'
type Lane=Clip['lane']
export type Actions={
  select:(c:Clip)=>void, seek:(beat:number)=>void, move:(c:Clip)=>void,
  insert:(beat:number,lane:Lane)=>void, preview:(c:Clip|null)=>void
}
export function timeline(actions:Actions){
  const grid=get('grid'), ruler=get('ruler'), scroll=get('scroll'), rows=get('rows'), head=get('head')
  let zoom=1,n=32,pos=0
  let show:Show
  let drag: {clip:Clip,el:HTMLElement,x:number,resize:boolean,proposed:Clip}|null=null
  get('lanes').innerHTML='<div>BAR</div>'+laneNames.map(name=>`<div>${icon(name.toLowerCase())}<span>${name}</span></div>`).join('')
  const pan=field('pan')
  let resumeFollow=0
  function syncPan(){
    const full=grid.clientWidth, viewport=scroll.clientWidth, offset=scroll.scrollLeft
    const visible=full>viewport
    get('navigator').hidden=!visible
    if(!visible)return
    const first=1+Math.floor(offset/full*n/4), last=Math.ceil((offset+viewport)/full*n/4)
    pan.value=String(Math.round(offset/(full-viewport)*1000))
    const info='Bars '+first+'–'+last
    get('panInfo').textContent=info
    pan.setAttribute('aria-valuetext',info)
  }
  pan.oninput=()=>{
    resumeFollow=performance.now()+3500
    scroll.scrollLeft=Number(pan.value)/1000*(grid.clientWidth-scroll.clientWidth)
    syncPan()
  }
  scroll.onscroll=syncPan
  function layout(){
    grid.style.width=Math.max(n*13,scroll.clientWidth*zoom)+'px'
    syncPan()
    button('in').disabled=zoom>=4
    button('out').disabled=zoom<=1
  }
  new ResizeObserver(layout).observe(scroll)
  function scrollToBeat(){
    const x=pos/n*grid.clientWidth
    if(x<scroll.scrollLeft||x>scroll.scrollLeft+scroll.clientWidth-5)scroll.scrollLeft=Math.max(0,x-24)
  }
  button('in').onclick=()=>{zoom*=2;layout();scrollToBeat()}
  button('out').onclick=()=>{zoom/=2;layout();scrollToBeat()}
  const where=(x:number)=>Math.max(0,Math.min(n-0.001,(x-grid.getBoundingClientRect().left)/grid.clientWidth*n))
  function seek(x:number){actions.seek(Math.floor(where(x)*4)/4)}
  ruler.onpointerdown=e=>{ruler.setPointerCapture(e.pointerId);seek(e.clientX)}
  ruler.onpointermove=e=>{if(ruler.hasPointerCapture(e.pointerId))seek(e.clientX)}
  ruler.onkeydown=e=>{
    const b=({ArrowRight:pos+1,ArrowLeft:pos-1,Home:0,End:n-0.25,PageDown:pos+4,PageUp:pos-4} as Record<string,number>)[e.key]
    if(b!==undefined){e.preventDefault();actions.seek(Math.min(n-0.25,Math.max(0,b)));scrollToBeat()}
  }
  function locate(el:HTMLElement,c:Clip){
    el.style.left=c.start/n*100+'%'
    el.style.width=c.length/n*100+'%'
  }
  function start(e:PointerEvent,c:Clip,el:HTMLElement){
    if(e.button!==0||drag)return
    el.setPointerCapture(e.pointerId)
    drag={clip:c,el,x:e.clientX,resize:(e.target as HTMLElement).classList.contains('handle'),proposed:c}
  }
  function motion(e:PointerEvent){
    if(!drag||!drag.el.hasPointerCapture(e.pointerId))return
    const {el,clip,x,resize}=drag
    const d=Math.round((e.clientX-x)*n/grid.clientWidth)
    const next=resize?{...clip,length:Math.min(n-clip.start,Math.max(1,clip.length+d))}:
      {...clip,start:Math.min(n-clip.length,Math.max(0,clip.start+d))}
    if(!free(show,next))return
    drag.proposed=next
    locate(el,next)
    el.classList.toggle('dragging',d!==0)
    actions.preview(next)
  }
  function finish(e:PointerEvent){
    if(!drag||!drag.el.hasPointerCapture(e.pointerId))return
    const {el,clip,proposed}=drag
    drag=null
    el.classList.remove('dragging')
    actions.preview(null)
    if(e.type==='pointercancel'){locate(el,clip);return}
    if(proposed.start!==clip.start||proposed.length!==clip.length)actions.move(proposed)
    else actions.select(clip)
  }
  function draw(s:Show,selected:number|null){
    show=s;n=s.bars*4
    if(drag){
      const updated=s.clips.find(c=>c.id===drag?.clip.id)
      if(updated){drag.clip=updated;drag.proposed=updated}
      else{drag=null;actions.preview(null)}
    }
    ruler.setAttribute('aria-valuemax',String(n-0.25))
    ruler.innerHTML=Array.from({length:s.bars},(_,i)=>`<span>${i+1}</span>`).join('')
    grid.style.setProperty('--beat',100/n+'%')
    const existing=new Map([...rows.querySelectorAll<HTMLButtonElement>('.clip')].map(b=>[Number(b.dataset.id),b]))
    for(const [index,name] of laneNames.entries()){
      const lane=rows.children[index] as HTMLElement??document.createElement('div')
      lane.className='lane'
      lane.onclick=e=>{if(e.target===lane)actions.insert(Math.floor(where(e.clientX)),index as Lane)}
      if(!lane.parentElement)rows.append(lane)
      let nth=0
      for(const c of s.clips.filter(v=>v.lane===index).sort((a,b)=>a.start-b.start)){
        const el=existing.get(c.id)??document.createElement('button')
        existing.delete(c.id)
        el.className='clip'
        el.dataset.id=String(c.id)
        el.setAttribute('aria-pressed',String(c.id===selected))
        el.title=`${name} • ${c.pattern}, beat ${c.start+1}, ${c.length} beats`
        el.setAttribute('aria-label',el.title)
        el.style.setProperty('--a',c.color)
        el.style.setProperty('--b',c.endColor)
        if(!el.firstChild)el.innerHTML='<b></b><span class="handle"></span>'
        el.firstChild!.textContent=c.pattern
        locate(el,c)
        el.onpointerdown=e=>start(e,c,el)
        el.onpointermove=motion
        el.onpointerup=el.onpointercancel=finish
        el.onclick=e=>{if(e.detail===0)actions.select(c)}
        if(lane.children[nth]!==el)lane.insertBefore(el,lane.children[nth]??null)
        nth++
      }
    }
    for(const el of existing.values())el.remove()
    layout()
  }
  function tick(beat:number,follow=false){
    pos=beat
    head.style.left=beat/n*100+'%'
    const value=String(Math.floor(beat*4)/4)
    if(ruler.getAttribute('aria-valuenow')!==value){
      ruler.setAttribute('aria-valuenow',value)
      ruler.setAttribute('aria-valuetext',`Bar ${Math.floor(beat/4)+1}, beat ${Math.floor(beat%4)+1}`)
    }
    if(follow&&performance.now()>resumeFollow&&!drag)scrollToBeat()
  }
  return {draw,tick,scrollToBeat}
}
