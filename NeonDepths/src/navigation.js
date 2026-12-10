import { clamp, focal, home, minRange, maxRange } from './model.js'

/** @typedef {import('./model.js').Camera} Camera */
/** @typedef {import('./model.js').Scene} Scene */
/**
 * @typedef {object} NavigationHooks
 * @property {()=>Scene} get
 * @property {(clientX:number,clientY:number)=>number[]|null} pick
 * @property {(cam:Camera,moving:boolean)=>void} change
 * @property {()=>void} interrupt
 * @property {(text:string)=>void} notice
 * @property {(canBack:boolean)=>void} history
 * @property {(point:number[])=>number} [clearance]
 */

const pole = Math.PI/2 - 0.001
const tau = 2*Math.PI
const wrap = a => a - tau*Math.floor((a+Math.PI)/tau)
const combine = (p,v,k) => p.map((x,i)=>x+k*v[i])
const sub = (a,b) => a.map((x,i)=>x-b[i])
const dot = (a,b) => a.reduce((sum,x,i)=>sum+x*b[i],0)
const mix = (a,b,t) => a + (b-a)*t
const mix3 = (a,b,t) => a.map((x,i)=>mix(x,b[i],t))
const snapshot = cam => ({...cam,target:cam.target.slice()})

export function basis({yaw,pitch}) {
  const s=Math.sin(yaw), c=Math.cos(yaw), u=Math.sin(pitch), v=Math.cos(pitch)
  return {back:[s*v,u,c*v],right:[c,0,-s],up:[-s*u,v,-c*u]}
}
export function eye(cam) {
  return combine(cam.target,basis(cam).back,cam.range)
}

// Scale eye and pivot about the ray hit. This keeps a feature under the
// pointer and preserves a positive distance from the surface.
export function zoomCamera(cam,anchor,factor) {
  const range=clamp(cam.range/factor,minRange,maxRange)
  return {...cam,range,target:mix3(anchor,cam.target,range/cam.range)}
}
export function orbitCamera(cam,dx,dy,span) {
  return {...cam,yaw:wrap(cam.yaw-dx*Math.PI/span),pitch:clamp(cam.pitch+dy*Math.PI/span,-pole,pole)}
}
export function panCamera(cam,dx,dy,span,depth=cam.range) {
  const {right,up}=basis(cam)
  const scale=2*depth/(span*focal)
  return {...cam,target:combine(combine(cam.target,right,-dx*scale),up,dy*scale)}
}
export function diveCamera(cam,hit) {
  const [x,y,z]=sub(eye(cam),hit)
  const distance=Math.hypot(x,y,z)
  if(distance<minRange || cam.range<=minRange) return null
  const yaw=Math.hypot(x,z)<1e-10?cam.yaw:Math.atan2(x,z)
  const pitch=clamp(Math.atan2(y,Math.hypot(x,z)),-pole,pole)
  const range=Math.max(minRange,Math.min(0.38*cam.range,0.42*distance))
  return {target:hit.slice(),yaw,pitch,range}
}

// Keep the eye on the picked ray while turning to face the target.
// Interpolating the pivot instead can cut through a ridge during flight.
export function flightCamera(from,to,t) {
  if(t<=0) return snapshot(from)
  if(t>=1) return snapshot(to)
  const s=t*t*(3-2*t)
  const range=from.range*(to.range/from.range)**s
  const travel=Math.abs(to.range-from.range)<1e-9?s:(range-from.range)/(to.range-from.range)
  const yaw=from.yaw+wrap(to.yaw-from.yaw)*s
  const pitch=mix(from.pitch,to.pitch,s)
  const target=combine(mix3(eye(from),eye(to),travel),basis({yaw,pitch}).back,-range)
  return {target,yaw,pitch,range}
}

const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const point=e=>({x:e.clientX,y:e.clientY})

/**
 * @param {HTMLElement} view
 * @param {NavigationHooks} hooks
 */
export function createNavigation(view,hooks) {
  const pointers=new Map()
  const history=[]
  // Remember zoom pivots so reversing the wheel retraces a sequence of
  // off-axis hits without additional synchronous GPU readbacks.
  let segments=[]
  let frame=0, settle=0, moving=false
  let pinch=null, lastTap=null, lastTouch=-Infinity, lastWarning=-Infinity
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const camera=()=>hooks.get().cam
  const span=()=>Math.max(1,Math.min(view.clientWidth,view.clientHeight))
  const centre=()=>{
    const r=view.getBoundingClientRect()
    return {x:r.left+r.width/2,y:r.top+r.height/2}
  }
  function apply(cam,active) {
    moving=active
    hooks.change(cam,active)
  }
  function finish() {
    window.clearTimeout(settle)
    settle=0
    if(moving) apply(camera(),false)
  }
  function stop() {
    if(frame) {
      cancelAnimationFrame(frame)
      frame=0
      segments=[]
    }
    window.clearTimeout(settle)
    settle=0
  }
  function cancel(keepZoom=false) {
    stop()
    pointers.clear()
    if(!keepZoom)segments=[]
    pinch=lastTap=null
    delete view.dataset.dragging
    finish()
  }
  function clear() {
    cancel()
    history.length=0
    hooks.history(false)
  }
  function assumeControl() {
    hooks.interrupt()
    stop()
  }
  function fly(to,duration) {
    const from=snapshot(camera())
    if(reduced.matches) { apply(to,false); return }
    const start=performance.now()
    const tick=now=>{
      const t=clamp((now-start)/duration,0,1)
      if(t>=1 || reduced.matches) {
        frame=0
        apply(to,false)
      } else {
        apply(flightCamera(from,to,t),true)
        frame=requestAnimationFrame(tick)
      }
    }
    frame=requestAnimationFrame(tick)
  }
  function dive(clientX=centre().x,clientY=centre().y) {
    assumeControl()
    const hit=hooks.pick(clientX,clientY)
    const to=hit && diveCamera(camera(),hit)
    if(!to) {
      finish()
      hooks.notice(hit?'Closest view reached':'Pick a point on the fractal')
      return
    }
    history.push({cam:snapshot(camera()),segments})
    if(history.length>32) history.shift()
    segments=[]
    hooks.history(true)
    fly(to,760)
  }
  function back() {
    if(!history.length) return
    assumeControl()
    const previous=history.pop()
    segments=previous.segments
    hooks.history(history.length>0)
    fly(previous.cam,580)
  }
  function reset() {
    hooks.interrupt()
    clear()
    apply(home(hooks.get().kind),false)
  }

  // Check local orbit and pan steps against the CPU estimate. This is a
  // guard against entering solid material, not a certified collision solver.
  // Retreat, Back and Reset are always available.
  function free(from,to) {
    if(!hooks.clearance) return true
    const a=eye(from), b=eye(to)
    const travel=Math.hypot(...sub(a,b))
    if(travel<1e-10) return true
    const margin=Math.max(2e-6,Math.min(from.range,to.range)*0.00015)
    let t=0
    for(let i=0;i<28;i++) {
      const distance=hooks.clearance(mix3(a,b,t))
      if(!(distance>margin)) return false
      if(t===1) return true
      t=Math.min(1,t+distance*0.72/travel)
    }
    return false
  }
  function warn() {
    if(performance.now()-lastWarning>1800) {
      lastWarning=performance.now()
      hooks.notice('Near the surface · zoom out to move')
    }
  }
  function steer(dx,dy,pan) {
    if(!dx&&!dy) return
    segments=[]
    let cam=camera()
    const size=span()
    const n=Math.min(64,Math.max(1,Math.ceil(Math.hypot(dx,dy)*24/size)))
    for(let i=0;i<n;i++) {
      const to=(pan?panCamera:orbitCamera)(cam,dx/n,dy/n,size)
      if(!free(cam,to)) { warn(); break }
      cam=to
    }
    apply(cam,true)
  }
  function anchorAt(p) {
    const c=centre()
    return hooks.pick(p.x,p.y) ?? (gap(p,c)>3?hooks.pick(c.x,c.y):null) ?? camera().target
  }
  function zoom(factor,p=centre()) {
    if(!(factor>0)||!Number.isFinite(factor)||factor===1) return
    assumeControl()
    let cam=camera()
    const range=clamp(cam.range/factor,minRange,maxRange)
    if(range<cam.range) {
      let seg=segments.at(-1)
      if(!seg || gap(p,seg.at)>4) {
        seg={cam:snapshot(cam),at:p,anchor:anchorAt(p)}
        segments.push(seg)
        if(segments.length>64) segments.shift()
      }
      cam=zoomCamera(cam,seg.anchor,factor)
    } else if(range>cam.range) {
      while(segments.length && range>=segments.at(-1).cam.range-1e-10)
        cam=segments.pop().cam
      const anchor=segments.at(-1)?.anchor ?? cam.target
      cam=zoomCamera(cam,anchor,cam.range/range)
    }
    apply(cam,true)
    settle=window.setTimeout(finish,130)
  }

  function startPinch() {
    const [a,b]=pointers.values()
    const mid=midpoint(a,b)
    const cam=snapshot(camera())
    const anchor=anchorAt(mid)
    const depth=Math.max(0,dot(sub(eye(cam),anchor),basis(cam).back))
    pinch={cam,anchor,mid,depth,gap:Math.max(4,gap(a,b))}
    lastTap=null
    for(const p of pointers.values()) p.dragged=true
    segments=[]
  }
  function movePinch() {
    const [a,b]=pointers.values()
    const mid=midpoint(a,b)
    const {cam,anchor,depth}=pinch
    const z=zoomCamera(cam,anchor,Math.max(4,gap(a,b))/pinch.gap)
    const to=panCamera(z,mid.x-pinch.mid.x,mid.y-pinch.mid.y,span(),depth*z.range/cam.range)
    if(free(camera(),to)) apply(to,true)
    else if(z.range>camera().range) {
      // A simultaneous sideways translation may be blocked. Let the user
      // pull away along the viewing axis even in that case.
      apply({...camera(),range:z.range},true)
      startPinch()
    } else warn()
  }

  view.addEventListener('contextmenu',e=>e.preventDefault())
  view.addEventListener('wheel',e=>{
    e.preventDefault()
    const unit=e.deltaMode===1?16:e.deltaMode===2?span():1
    const speed=e.ctrlKey?0.009:0.0019
    zoom(Math.exp(clamp(-e.deltaY*unit*speed,-0.62,0.62)),point(e))
  },{passive:false})
  view.addEventListener('pointerdown',e=>{
    if(pointers.size>=2 || ![0,1,2].includes(e.button)) return
    assumeControl()
    view.focus({preventScroll:true})
    view.setPointerCapture(e.pointerId)
    const p=point(e)
    pointers.set(e.pointerId,{...p,start:p,when:e.timeStamp,pan:e.button!==0||e.shiftKey,dragged:false})
    if(pointers.size===2) startPinch()
  })
  view.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId)
    if(!prev) return
    const p=point(e)
    // Ignore tiny motion between touch down and touch up on double taps.
    if(!prev.dragged && gap(p,prev.start)<(e.pointerType==='mouse'?2:5)) return
    const dx=p.x-prev.x, dy=p.y-prev.y
    Object.assign(prev,p,{dragged:true})
    view.dataset.dragging='true'
    if(pointers.size===2) movePinch()
    else steer(dx,dy,prev.pan||e.shiftKey)
  })
  function endPointer(e) {
    const prev=pointers.get(e.pointerId)
    if(!prev) return
    pointers.delete(e.pointerId)
    pinch=null
    if(pointers.size) return
    delete view.dataset.dragging
    finish()
    if(e.pointerType==='mouse') return
    lastTouch=e.timeStamp
    if(e.type!=='pointerup' || prev.dragged || prev.pan || e.timeStamp-prev.when>350) {
      lastTap=null
      return
    }
    const p=point(e)
    if(lastTap && e.timeStamp-lastTap.when<340 && gap(p,lastTap)<32) {
      lastTap=null
      dive(p.x,p.y)
    } else lastTap={...p,when:e.timeStamp}
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
    view.addEventListener(event,endPointer)
  view.addEventListener('dblclick',e=>{
    if(e.button!==0 || e.shiftKey || e.timeStamp-lastTouch<500) return
    e.preventDefault()
    dive(e.clientX,e.clientY)
  })
  view.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey) return
    const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(arrow) {
      assumeControl()
      const step=span()*(e.shiftKey?0.05:1/30)
      steer(arrow[0]*step,arrow[1]*step,e.shiftKey)
      settle=window.setTimeout(finish,130)
    } else if(e.key==='+'||e.key==='=') zoom(1.25)
    else if(e.key==='-'||e.key==='_') zoom(0.8)
    else if(e.key==='Home') reset()
    else if(e.key==='Backspace') { if(!e.repeat) back() }
    else if(e.key==='Enter') { if(!e.repeat) dive() }
    else return
    e.preventDefault()
  })

  // A tour borrows the viewer without consuming the visitor's way back.
  function suspend(){
    cancel(true)
    const saved={segments,history:history.splice(0)}
    segments=[]
    hooks.history(false)
    return saved
  }
  function resume(saved){
    clear()
    segments=saved.segments
    history.push(...saved.history)
    hooks.history(history.length>0)
  }
  return {zoom,back,reset,clear,dive,cancel,suspend,resume}
}
