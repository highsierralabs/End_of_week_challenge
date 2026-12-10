import {minBpm,maxBpm} from '../contracts.ts'
import {createTapTempo} from './tap.ts'
import {clampStart,detailWindow,lastStart,nearbyHit,type Waveform} from './waveform.ts'

type Window={left:number,width:number}
type Preview=(bpm:number,offset:number)=>Promise<()=>void>

function stamp(seconds:number){
  const ms=Math.round(seconds*1000)
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}

function paint(canvas:HTMLCanvasElement,wave:Waveform,area:Window,offset:number,bpm:number,box?:Window){
  const {width:w,height:h}=canvas.getBoundingClientRect()
  if(!w || !h)return
  const scale=Math.max(1,Math.min(2,window.devicePixelRatio))
  const pw=Math.round(w*scale),ph=Math.round(h*scale)
  if(canvas.width!==pw || canvas.height!==ph){canvas.width=pw;canvas.height=ph}
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  ctx.setTransform(pw/w,0,0,ph/h,0,0)
  const x=(seconds:number)=>(seconds-area.left)*w/area.width
  const bottom=box ? h : h-20,top=box ? 0 : 16
  const mid=(top+bottom)/2,amp=(bottom-top)/2-2
  ctx.fillStyle='#100e1e'
  ctx.fillRect(0,0,w,h)
  ctx.fillStyle='#433752'
  ctx.fillRect(0,Math.floor(mid),w,1)
  const start=area.left/wave.duration*wave.peaks.length,step=area.width/wave.duration*wave.peaks.length/w
  for(let col=0;col<w;col++){
    let peak=0,body=0
    const end=Math.min(wave.peaks.length,Math.ceil(start+step*(col+1)))
    for(let i=Math.floor(start+step*col);i<end;i++){
      peak=Math.max(peak,wave.peaks[i]);body=Math.max(body,wave.body[i])
    }
    const past=col<x(offset)
    const outer=peak*amp/255,inner=body*amp/255
    ctx.fillStyle=box?'#56447f':past?'#524764':'#7550ab'
    ctx.fillRect(col,mid-outer,1,2*outer)
    ctx.fillStyle=box?'#9b82cd':past?'#817594':'#4fd5e6'
    ctx.fillRect(col,mid-inner,1,2*inner)
  }
  ctx.font='11px Consolas, monospace'
  if(box){
    const left=x(box.left),width=Math.max(2,box.width*w/area.width)
    ctx.fillStyle='#60ddec21'
    ctx.fillRect(left,0,width,h)
    ctx.strokeStyle='#72eafc'
    ctx.strokeRect(Math.min(w-width,left)+0.5,0.5,width-1,h-1)
  }else{
    const step=60/bpm, spacing=w/area.width*step
    const first=Math.max(0,Math.ceil((area.left-offset)/step))
    const last=Math.floor((area.left+area.width-offset)/step)
    for(let i=first;i<=last;i++){
      const px=Math.round(x(offset+step*i))
      if(i!==0){
        ctx.fillStyle=i%4===0?'#e0c1ffb0':'#ffffff52'
        ctx.fillRect(px,top,i%4===0?1.5:1,bottom-top)
      }
      if((i===0 || spacing>=20 || i%4===0) && px<=w-9){
        ctx.fillStyle=i===0?'#ff89bc':i%4===0?'#e0c1ff':'#beb6d0'
        ctx.fillText(String(i%4+1),px+3,12)
      }
    }
    ctx.fillStyle='#bfb6d3'
    ctx.fillText(stamp(area.left),6,h-5)
    ctx.textAlign='right'
    ctx.fillText(stamp(area.left+area.width),w-6,h-5)
    ctx.textAlign='left'
  }
  const px=Math.min(w-2,Math.max(0,x(offset)-1))
  ctx.fillStyle='#ff559f'
  ctx.fillRect(px,top,2,bottom-top)
  ctx.beginPath()
  ctx.moveTo(px-4,top);ctx.lineTo(px+6,top);ctx.lineTo(px+1,top+6)
  ctx.fill()
}

export function mountAlignment(root:HTMLElement,wave:Waveform,bpm:number,offset:number,
  apply:(bpm:number,offset:number)=>void,preview?:Preview,currentBeat?:()=>number):()=>void{
  const {duration}=wave
  const original={bpm,offset:clampStart(offset,duration)}
  offset=original.offset
  const full={left:0,width:duration}
  let span=Math.min(4,duration)
  let area=detailWindow(duration,offset,span)
  const taps=createTapTempo()
  root.innerHTML=`<div class="kl-align">
    <p>Tap a peak to set beat 1. Match the grid to the next hits.</p>
    <div class="kl-caption"><span>Full track</span><span data-time></span></div>
    <div class="kl-wave"><canvas data-over role="slider" tabindex="0" aria-label="Choose a start in the full track" aria-valuemin="0"></canvas><i hidden data-over-cursor aria-hidden="true"></i></div>
    <div class="kl-tools"><strong>Beat grid</strong><span data-span></span>
      <button type="button" data-out aria-label="Zoom out of waveform">−</button>
      <button type="button" data-in aria-label="Zoom into waveform">+</button>
    </div>
    <div class="kl-wave"><canvas data-detail role="slider" tabindex="0" aria-label="Fine tune the first beat" aria-valuemin="0"></canvas><i hidden data-detail-cursor aria-hidden="true"></i></div>
    <div class="kl-control">
      <label>Start (seconds)<input data-start type="number" min="0" step="0.001" inputmode="decimal"></label>
      <div><button type="button" data-back aria-label="−10 ms, move start earlier">−10 ms</button>
      <button type="button" data-next aria-label="+10 ms, move start later">+10 ms</button>
      <button type="button" data-snap title="Move to the nearest strong attack">Find hit</button></div>
    </div>
    <div class="kl-control">
      <label>Tempo (BPM)<input data-tempo type="number" inputmode="numeric" step="1"></label>
      <div><button type="button" data-listen aria-pressed="false">Listen</button>
      <button type="button" data-tap>Tap tempo</button></div>
    </div>
    <p class="kl-hint" role="status" data-message></p>
    <div class="kl-actions"><button type="button" data-reset>Reset</button>
      <button type="button" class="primary" data-apply>Apply timing</button></div>
  </div>`
  const host=root.querySelector<HTMLElement>('.kl-align')!
  const get=<T extends HTMLElement=HTMLElement>(name:string)=>host.querySelector<T>('[data-'+name+']')!
  const button=(name:string)=>get<HTMLButtonElement>(name)
  const over=get<HTMLCanvasElement>('over'),detail=get<HTMLCanvasElement>('detail')
  const start=get<HTMLInputElement>('start'),tempo=get<HTMLInputElement>('tempo')
  const listen=button('listen'),message=get('message')
  start.max=String(lastStart(duration))
  tempo.min=String(minBpm);tempo.max=String(maxBpm)
  start.required=tempo.required=true
  listen.hidden=!preview
  const tip=preview ? 'Listen and tap at least 3 beats. Pause for 2 seconds to start over.' : 'Tap at least 3 beats. Pause for 2 seconds to start over.'
  message.textContent=tip
  const overCursor=get('over-cursor'),detailCursor=get('detail-cursor'),time=get('time')
  const length=stamp(duration)
  time.textContent=length
  let frame=0
  function follow(playedBpm:number,startAt:number){
    if(!currentBeat || !stop || disposed)return
    // Tapping moves the visual grid while the file continues at natural
    // speed. Keep the audio clock's original BPM until the next preview.
    const t=(startAt+currentBeat()*60/playedBpm)%duration
    time.textContent=stamp(t)+' / '+length
    overCursor.hidden=false
    overCursor.style.left=t/duration*100+'%'
    detailCursor.hidden=t<area.left || t>area.left+area.width
    if(!detailCursor.hidden)detailCursor.style.left=(t-area.left)/area.width*100+'%'
    frame=requestAnimationFrame(()=>follow(playedBpm,startAt))
  }
  let stop:(()=>void)|undefined,revision=0,disposed=false
  function stopPreview(){
    revision++
    cancelAnimationFrame(frame)
    overCursor.hidden=detailCursor.hidden=true
    time.textContent=length
    stop?.();stop=undefined
    listen.setAttribute('aria-pressed','false')
    listen.textContent='Listen'
    listen.disabled=false
  }
  function valid(){return start.reportValidity()&&tempo.reportValidity()}
  listen.onclick=async()=>{
    if(stop){stopPreview();return}
    if(!preview || !valid())return
    const key=++revision
    listen.disabled=true
    try{
      const playedBpm=bpm,startAt=offset
      const close=await preview(playedBpm,startAt)
      if(disposed || revision!==key){close();return}
      stop=close
      follow(playedBpm,startAt)
      listen.textContent='Stop'
      listen.setAttribute('aria-pressed','true')
    }catch{
      if(revision===key)message.textContent='Could not start audio. You can still place the beat on the waveform.'
    }finally{if(revision===key)listen.disabled=false}
  }
  function draw(){
    paint(over,wave,full,offset,bpm,area)
    paint(detail,wave,area,offset,bpm)
    for(const canvas of [over,detail]){
      canvas.setAttribute('aria-valuenow',String(offset))
      canvas.setAttribute('aria-valuemax',start.max)
      canvas.setAttribute('aria-valuetext',offset.toFixed(3)+' seconds')
    }
    get('span').textContent=Number(area.width.toFixed(3))+' s'
    button('in').disabled=area.width<=0.25
    button('out').disabled=area.width>=Math.min(duration,16)
    button('back').disabled=offset<=0
    button('next').disabled=offset>=lastStart(duration)
  }
  function place(t:number,center:boolean,updateField=true){
    stopPreview()
    offset=clampStart(t,duration)
    if(updateField)start.value=offset.toFixed(3)
    if(center)area=detailWindow(duration,offset,span)
    draw()
  }
  function zoom(factor:number){
    span=Math.min(duration,16,Math.max(0.25,area.width*factor))
    area=detailWindow(duration,offset,span)
    draw()
  }
  function attach(canvas:HTMLCanvasElement,overview:boolean){
    let pointer:number|undefined
    const point=(ev:PointerEvent)=>{
      const bounds=canvas.getBoundingClientRect()
      const view=overview ? full : area
      const f=Math.max(0,Math.min(1,(ev.clientX-bounds.left)/bounds.width))
      place(view.left+f*view.width,overview)
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0 || pointer!==undefined)return
      pointer=e.pointerId
      canvas.setPointerCapture(pointer)
      point(e)
    }
    canvas.onpointermove=e=>{if(e.pointerId===pointer)point(e)}
    canvas.onlostpointercapture=canvas.onpointercancel=()=>{pointer=undefined}
    canvas.onkeydown=e=>{
      const step=e.shiftKey?0.001:overview?1:0.01
      const times:Record<string,number>={
        ArrowLeft:offset-step,ArrowDown:offset-step,ArrowRight:offset+step,ArrowUp:offset+step,
        PageUp:offset+60/bpm,PageDown:offset-60/bpm,Home:0,End:duration
      }
      if(Object.hasOwn(times,e.key)){
        e.preventDefault()
        place(times[e.key],true)
      }
    }
  }
  attach(over,true);attach(detail,false)
  button('in').onclick=()=>zoom(0.5)
  button('out').onclick=()=>zoom(2)
  button('back').onclick=()=>place(offset-0.01,true)
  button('next').onclick=()=>place(offset+0.01,true)
  button('snap').onclick=()=>{
    const hit=nearbyHit(wave,offset)
    if(hit===null)message.textContent='No strong hit within 140 ms. Tap closer to a peak.'
    else{
      place(hit,true)
      message.textContent='Placed beat 1 at '+stamp(offset)+'.'
    }
  }
  start.oninput=()=>{if(start.validity.valid)place(start.valueAsNumber,true,false)}
  tempo.oninput=()=>{
    if(!tempo.validity.valid)return
    bpm=tempo.valueAsNumber
    taps.reset()
    message.textContent=tip
    draw()
  }
  function tap(){
    const result=taps.tap(performance.now())
    if(result.ignored)return
    if(result.bpm===null){
      message.textContent=result.count<3 ? (3-result.count===1?'One more tap.':'Two more taps.') :
        'Tap between '+minBpm+' and '+maxBpm+' BPM. Wait 2 seconds to reset.'
      return
    }
    bpm=result.bpm
    tempo.value=String(bpm)
    message.textContent=bpm+' BPM from '+result.count+' taps. Keep tapping to refine.'
    draw()
  }
  const tapButton=button('tap')
  tapButton.onpointerdown=e=>{if(e.button===0 && e.isPrimary)tap()}
  tapButton.onclick=e=>{if(e.detail===0)tap()}
  tapButton.onkeydown=e=>{if(e.repeat && (e.key==='Enter'||e.key===' '))e.preventDefault()}
  button('reset').onclick=()=>{
    bpm=original.bpm
    tempo.value=String(bpm)
    span=Math.min(4,duration)
    taps.reset()
    message.textContent=tip
    place(original.offset,true)
  }
  button('apply').onclick=()=>{
    if(!valid())return
    stopPreview()
    apply(bpm,offset)
  }
  start.value=offset.toFixed(3)
  tempo.value=String(bpm)
  const onHide=()=>{if(document.hidden)stopPreview()}
  document.addEventListener('visibilitychange',onHide)
  const observer=new ResizeObserver(()=>{if(!disposed)draw()})
  observer.observe(host)
  draw()
  return ()=>{
    disposed=true
    stopPreview()
    observer.disconnect()
    document.removeEventListener('visibilitychange',onHide)
    host.remove()
  }
}
