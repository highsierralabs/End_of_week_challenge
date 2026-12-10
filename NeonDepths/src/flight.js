import {clamp,preset,focal} from './model.js'
import {distance} from './probe.js'
import {basis,eye} from './navigation.js'

const between=(t,a,b)=>clamp((t-a)/(b-a),0,1)
const ease=t=>t*t*(3-2*t)
const mix=(a,b,s)=>a+(b-a)*s
const mix3=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))
const along=(p,d,t)=>p.map((v,i)=>v+t*d[i])

// A composition fixes its sight line, not its screen pixels. The endpoint comes
// from the same geometric family as the on-screen surface.
const shots=[
  {kind:0,palette:0,yaw:1.39,pitch:.48,x:-.23,y:.05,range:.145,arc:.19},
  {kind:1,palette:1,yaw:.17,pitch:.12,x:.49,y:.29,range:.122,arc:-.14},
  {kind:2,palette:2,yaw:-.52,pitch:.12,x:-.25,y:.12,range:.24,arc:.26},
  {kind:3,palette:4,yaw:0,pitch:0,x:0,y:0,range:.48,arc:-.92}
]
function setup(shot){
  const s=preset(shot.kind,shot.palette)
  const aligned={...s.cam,yaw:shot.yaw,pitch:shot.pitch}
  const start=eye(aligned)
  const {back,up,right}=basis(aligned)
  const len=Math.hypot(focal,shot.x,shot.y)
  const ray=back.map((v,i)=>(-focal*v+shot.x*right[i]+shot.y*up[i])/len)
  let travel=0
  if(shot.kind===3)travel=aligned.range+.28
  else for(let i=0;i<480;i++){
    const d=distance(along(start,ray,travel),s.kind,s.params)
    if(d<.00001)break
    travel+=.72*d
    if(travel>aligned.range+1.5)throw Error('Tour landmark unavailable')
  }
  const hit=along(start,ray,travel)
  const yaw=Math.atan2(-ray[0],-ray[2]),pitch=Math.asin(-ray[1])
  return {s,aligned,start,ray,hit,travel,yaw,pitch}
}
const positions=shots.map(setup)
export function flight(index,t,reduced=false){
  const shot=shots[index],{s,aligned,start,ray,hit,travel,yaw,pitch}=positions[index]
  const scene=preset(s.kind,s.palette)
  if(reduced)return scene
  const camera=scene.cam
  if(t<.32){
    const a=ease(t/.32)
    camera.yaw=mix(camera.yaw,aligned.yaw,a)
    camera.pitch=mix(camera.pitch,aligned.pitch,a)
    camera.range*=1+.045*Math.sin(Math.PI*a)
    return scene
  }
  const approach=ease(between(t,.32,.89))
  const turn=ease(between(t,.32,.58))
  const pan=ease(between(t,.68,1))
  const range=travel*(shot.range/travel)**approach
  const base=along(start,ray,travel-range)
  const straight={yaw:mix(aligned.yaw,yaw,turn),pitch:mix(aligned.pitch,pitch,turn)}
  const target=along(base,basis(straight).back,-mix(aligned.range,travel,turn)*range/travel)
  camera.target=mix3(target,hit,turn)
  camera.range=mix(aligned.range,travel,turn)*range/travel
  camera.yaw=straight.yaw+pan*shot.arc
  camera.pitch=straight.pitch+pan*(index===3?.22:-.08)
  return scene
}
