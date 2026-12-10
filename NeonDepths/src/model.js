/** @typedef {{target:number[],yaw:number,pitch:number,range:number}} Camera */
/** @typedef {{kind:number,params:number[],palette:number,seed:number,cam:Camera}} Scene */
export const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x))
export const focal = 2.66
export const minRange = 0.003
export const maxRange = 12
export const palettes = [
  ['Ultraviolet','#3ef5ff','#9055ff','#ff3599'],
  ['Solar flare','#ffda72','#ff4a58','#b73aff'],
  ['Lagoon','#b4ffbd','#03decb','#1774ff'],
  ['After hours','#ffd4f4','#ff58cf','#7950ff'],
  ['Glacier','#ebfcff','#69baff','#554cff']
]
const knob = (label,min,max,step) => ({label,min,max,step})
const depth = knob('Iterations',4,24,1)
export const families = [
  {name:'Mandelbulb',defaults:[8,12,0],controls:[knob('Power',2,14,1),depth,knob('Twist',-1.5,1.5,0.01)],view:[0.31,0.38,4.15]},
  {name:'Mandelbox',defaults:[2,14,0.5],controls:[knob('Scale',1.65,2.65,0.01),depth,knob('Min radius',0.25,0.85,0.01)],view:[0.54,0.38,4.5]},
  {name:'Julia set',defaults:[-0.2,16,0.7],controls:[knob('Real part',-0.9,0.3,0.01),depth,knob('Imaginary',0.12,0.88,0.01)],view:[0.45,0.32,4.05]},
  {name:'Menger sponge',defaults:[4,0,0],controls:[knob('Levels',1,7,1),knob('Twist',-0.55,0.55,0.01),knob('Bevel',0,0.04,0.001)],view:[0.62,0.45,4.8]}
]
/** @returns {Camera} */
export function home(kind) {
  const [yaw,pitch,range] = families[kind].view
  return {target:[0,0,0],yaw,pitch,range}
}
/** @returns {Scene} */
export function preset(kind=0,palette=0) {
  return {kind,params:families[kind].defaults.slice(),seed:0,palette,cam:home(kind)}
}
export function generate(kind,seed,palette=0) {
  const s = preset(kind,palette)
  let state=s.seed=clamp(Math.round(seed)||1,1,999999)
  state=Math.imul(state ^ (state>>>16),0x7feb352d)
  state=Math.imul(state ^ (state>>>15),0x846ca68b)
  state ^= state>>>16
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
  const pick=(lo,hi)=>Math.floor(lo+rand()*(hi+1-lo))
  const cents=(lo,hi)=>pick(lo,hi)/100
  if(kind===0) s.params=[pick(4,12),pick(10,19),cents(-110,110)]
  if(kind===1) s.params=[cents(185,245),pick(12,19),cents(36,69)]
  if(kind===2) s.params=[cents(-56,-12),pick(12,22),cents(32,66)]
  if(kind===3) s.params=[pick(3,6),cents(-32,32),pick(0,12)/1000]
  s.cam.yaw=rand()*Math.PI*2
  s.cam.pitch=cents(-62,62)
  return s
}
