import test from 'node:test'
import assert from 'node:assert/strict'
import {focal,home,minRange,maxRange,preset} from '../src/model.js'
import {basis,eye,orbitCamera,panCamera,zoomCamera,diveCamera,flightCamera,createNavigation} from '../src/navigation.js'

const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0)
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const close=(x,y,tol=1e-9)=>assert.ok(Math.abs(x-y)<=tol,`${x} != ${y}`)
const near3=(a,b)=>a.forEach((x,i)=>close(x,b[i]))
const viewPoint=(cam,p)=>{
  const v=sub(p,eye(cam))
  const {right,up,back}=basis(cam)
  return [right,up].map(x=>-focal*dot(x,v)/dot(back,v))
}
test('orthonormal basis and local pan units at the target plane',()=>{
  for(let i=0;i<100;i++){
    const c=orbitCamera(home(i%4),i*73,i*17-800,650)
    const {right,up,back}=basis(c)
    for(const v of [right,up,back]) close(dot(v,v),1)
    close(dot(right,up),0);close(dot(up,back),0);close(dot(back,right),0)
    close(Math.hypot(...sub(eye(c),c.target)),c.range)
    const p=panCamera(c,37,-21,650)
    near3(viewPoint(p,c.target),[37/325,21/325])
  }
})
test('orbit keeps the target, bounds pitch and wraps huge drag turns',()=>{
  const c=panCamera(home(0),20,-100,800)
  for(const d of [-2e5,0,2e5]){
    const o=orbitCamera(c,d,d,800)
    assert.deepEqual(o.target,c.target)
    assert.ok(Math.abs(o.pitch)<Math.PI/2 && Math.abs(o.yaw)<=Math.PI)
    close(o.range,c.range)
  }
})
test('zoom scales about a hit on its ray and never crosses the hit',()=>{
  const hit=[-0.6,0.12,0.33]
  for(let i=0;i<4;i++){
    const c=home(i)
    const z=zoomCamera(c,hit,3)
    near3(viewPoint(z,hit),viewPoint(c,hit))
    near3(zoomCamera(z,hit,1/3).target,c.target)
    const closeUp=zoomCamera(z,hit,1e12)
    close(closeUp.range,minRange)
    assert.ok(dot(sub(eye(closeUp),hit),sub(eye(c),hit))>0)
    close(zoomCamera(c,hit,1e-12).range,maxRange)
  }
})
test('dive follows the eye-to-hit line, then orbits that same hit',()=>{
  const from=home(0), hit=[0.53,0.21,0.75]
  const to=diveCamera(from,hit)
  const ray=sub(eye(from),hit)
  let last=Infinity
  for(let i=0;i<=50;i++){
    const c=flightCamera(from,to,i/50)
    const diff=sub(eye(c),hit)
    assert.ok(Math.hypot(...diff)<last)
    close(dot(diff,ray),Math.hypot(...diff)*Math.hypot(...ray))
    last=Math.hypot(...diff)
  }
  near3(viewPoint(to,hit),[0,0])
  near3(viewPoint(orbitCamera(to,74,113,540),hit),[0,0])
  assert.deepEqual(flightCamera(to,from,1),from)
  assert.equal(diveCamera(from,eye(from)),null)
  assert.equal(diveCamera({...from,range:minRange},hit),null)
})
test('crossing the angle seam takes the short arc',()=>{
  const a={...home(0),yaw:Math.PI-0.05}
  const b={...a,yaw:-Math.PI+0.05}
  close(flightCamera(a,b,0.5).yaw,Math.PI)
})

// Deterministic events run the public handlers without GPU or wall-clock waits.
function rig(t,{reduced=true,pick=()=>[0,0,1],clearance}={}) {
  const listeners={}, frames=new Map(), timers=new Map()
  let handle=0
  const add=(queue,fn)=>{queue.set(++handle,fn);return handle}
  const flush=(queue,now)=>{
    const batch=[...queue.values()]
    queue.clear()
    for(const fn of batch)fn(now)
  }
  const globals={
    window:{setTimeout:fn=>add(timers,fn),clearTimeout:id=>timers.delete(id)},
    matchMedia:()=>({matches:reduced}),
    requestAnimationFrame:fn=>add(frames,fn),
    cancelAnimationFrame:id=>frames.delete(id)
  }
  for(const [name,val] of Object.entries(globals)){
    const old=globalThis[name]
    globalThis[name]=val
    t.after(()=>{if(old===undefined)delete globalThis[name];else globalThis[name]=old})
  }
  const view={dataset:{},clientWidth:840,clientHeight:600,
    getBoundingClientRect:()=>({left:36,top:50,width:840,height:600}),
    addEventListener:(type,fn)=>{listeners[type]=fn},
    focus(){},setPointerCapture(){}}
  const scene=preset(),states=[],picks=[],notices=[],backs=[]
  const nav=createNavigation(view,{
    get:()=>scene,interrupt(){},
    pick:(x,y)=>{picks.push([x,y]);return pick(x,y)},
    change:(cam,moving)=>{scene.cam=cam;states.push(moving)},
    notice:message=>notices.push(message),history:active=>backs.push(active),clearance
  })
  const emit=(type,props={})=>{
    const e={type,button:0,clientX:456,clientY:350,pointerId:1,pointerType:'mouse',timeStamp:1000,
      preventDefault(){this.defaultPrevented=true},...props}
    listeners[type](e)
    return e
  }
  return {nav,scene,emit,states,picks,notices,backs,frames,
    tick:ms=>flush(frames,performance.now()+ms),settle:()=>flush(timers)}
}

test('anchored zoom picks once per segment and reverses through two anchors',t=>{
  const {nav,scene,emit,picks,states,settle}=rig(t,{pick:(x)=>[x/1000,0.1,0.6]})
  const start=scene.cam
  const wheel=(x,d)=>emit('wheel',{clientX:x,deltaY:d})
  for(let i=0;i<4;i++) assert.ok(wheel(419,-100).defaultPrevented)
  const mid=scene.cam
  wheel(520,-100);wheel(520,-100)
  assert.equal(picks.length,2)
  wheel(520,100);wheel(520,100)
  near3(scene.cam.target,mid.target)
  for(let i=0;i<4;i++) wheel(520,100)
  close(scene.cam.range,start.range)
  near3(scene.cam.target,start.target)
  assert.equal(picks.length,2)
  settle()
  assert.equal(states.at(-1),false)
  nav.zoom(Infinity);nav.zoom(0)
  close(scene.cam.range,start.range)
})
test('reduced motion skips animation, preserves LIFO camera history and reset',t=>{
  const {nav,scene,emit,frames,backs,picks}=rig(t)
  const start=scene.cam
  emit('dblclick',{clientX:400,clientY:402})
  assert.deepEqual(picks[0],[400,402])
  assert.equal(frames.size,0)
  const first=scene.cam
  emit('keydown',{key:'Enter'})
  assert.deepEqual(picks[1],[456,350])
  assert.ok(scene.cam.range<first.range)
  emit('keydown',{key:'Backspace'})
  assert.deepEqual(scene.cam,first)
  assert.equal(backs.at(-1),true)
  nav.back()
  assert.deepEqual(scene.cam,start)
  assert.equal(backs.at(-1),false)
  nav.dive();nav.clear();nav.back()
  assert.deepEqual(scene.cam,first)
  nav.reset()
  assert.deepEqual(scene.cam,start)
})
test('misses give feedback without consuming a history entry',t=>{
  const {nav,scene,notices,backs}=rig(t,{pick:()=>null})
  nav.dive()
  assert.deepEqual(scene.cam,home(0))
  assert.equal(notices.length,1)
  assert.equal(backs.length,0)
})
test('gestures interrupt flight and the preceding composition remains recoverable',t=>{
  const {nav,scene,tick,emit,frames,states}=rig(t,{reduced:false})
  nav.dive();tick(300)
  assert.ok(scene.cam.range<home(0).range&&scene.cam.range>diveCamera(home(0),[0,0,1]).range)
  assert.equal(states.at(-1),true)
  emit('pointerdown')
  emit('pointermove',{clientX:500})
  emit('pointerup')
  const held=scene.cam
  assert.equal(frames.size,0)
  tick(1000)
  assert.deepEqual(scene.cam,held)
  assert.equal(states.at(-1),false)
  nav.back();tick(900)
  assert.deepEqual(scene.cam,home(0))
  nav.dive();tick(180);nav.cancel()
  assert.equal(frames.size,0)
  assert.equal(states.at(-1),false)
})
test('keyboard controls respect modifiers and do not leak handled events',t=>{
  const {emit,scene}=rig(t)
  const key=(key,props={})=>emit('keydown',{key,...props})
  assert.ok(!key('ArrowRight',{ctrlKey:true}).defaultPrevented)
  assert.deepEqual(scene.cam,home(0))
  assert.ok(key('ArrowRight').defaultPrevented)
  assert.notEqual(scene.cam.yaw,home(0).yaw)
  assert.ok(key('ArrowDown',{shiftKey:true}).defaultPrevented)
  assert.notDeepEqual(scene.cam.target,[0,0,0])
  key('+');assert.ok(scene.cam.range<home(0).range)
  key('-');close(scene.cam.range,home(0).range)
  key('Home');assert.deepEqual(scene.cam,home(0))
})
test('pinch keeps the hit under the moving midpoint and hands over to one-finger orbit',t=>{
  const {scene,emit,picks,states}=rig(t,{pick:()=>[0,0,0]})
  const touch=(type,id,x)=>emit('pointer'+type,{pointerType:'touch',pointerId:id,clientX:x})
  touch('down',1,406);touch('down',2,506)
  touch('move',2,606)
  close(scene.cam.range,home(0).range/2)
  near3(viewPoint(scene.cam,[0,0,0]),[50/300,0])
  assert.equal(picks.length,1)
  touch('up',2,606)
  const yaw=scene.cam.yaw
  touch('move',1,426)
  assert.notEqual(yaw,scene.cam.yaw)
  touch('cancel',1,426)
  assert.equal(states.at(-1),false)
  const final=scene.cam
  touch('move',1,510)
  assert.deepEqual(scene.cam,final)
})
test('touch double-tap dives once even with a synthesized double-click',t=>{
  const {emit,picks}=rig(t)
  for(const ms of [1000,1180]){
    emit('pointerdown',{pointerType:'touch',timeStamp:ms})
    emit('pointerup',{pointerType:'touch',timeStamp:ms+40})
  }
  emit('dblclick',{timeStamp:1230})
  assert.equal(picks.length,1)
})
test('collision guard stops a blocked pan yet leaves a way out',t=>{
  const {scene,emit,nav,notices}=rig(t,{clearance:()=>0})
  emit('pointerdown',{button:2})
  emit('pointermove',{clientX:505})
  emit('pointerup')
  assert.deepEqual(scene.cam,home(0))
  assert.equal(notices.length,1)
  nav.zoom(0.8)
  assert.ok(scene.cam.range>home(0).range)
  nav.reset()
  assert.deepEqual(scene.cam,home(0))
})


test('a tour can borrow the view and restore both dive and wheel history',t=>{
  const {nav,scene,backs}=rig(t)
  const original=structuredClone(scene.cam)
  nav.zoom(2)
  const zoomed=structuredClone(scene.cam)
  nav.dive()
  const deep=structuredClone(scene.cam)
  const saved=nav.suspend()
  assert.equal(backs.at(-1),false)
  scene.cam=home(2)
  nav.clear()
  scene.cam=deep
  nav.resume(saved)
  assert.equal(backs.at(-1),true)
  nav.back()
  assert.deepEqual(scene.cam,zoomed)
  nav.zoom(.5)
  assert.deepEqual(scene.cam,original)
})

test('uninterrupted off-axis wheel paths survive both guide and tour without a dive',t=>{
  const {nav,scene}=rig(t,{pick:()=>[.35,-.1,.93]})
  const before=structuredClone(scene.cam)
  nav.zoom(2,{x:355,y:265})
  nav.cancel(true)
  const saved=nav.suspend()
  nav.resume(saved)
  nav.zoom(.5)
  assert.deepEqual(scene.cam,before)
})
