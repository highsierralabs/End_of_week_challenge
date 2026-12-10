import {preset} from './model.js'
const shots=[
  [0,0,.77,.85,3.94],
  [1,1,.56,.33,4.5],
  [2,2,.42,.32,4.05],
  [3,4,.65,.49,4.8]
]
export const tourLength=80000
const ease=t=>.5-.5*Math.cos(t*Math.PI)
export function tourAt(time,reduced=false){
  const progress=(time%tourLength)/tourLength
  const index=Math.floor(progress*shots.length)
  const phase=progress*shots.length-index
  const [kind,palette,yaw,pitch,range]=shots[index]
  const scene=preset(kind,palette)
  const pan=reduced?0:ease(phase)
  const close=reduced?0:ease(Math.sin(phase*Math.PI)**2)
  scene.cam.yaw=yaw+pan*(kind===2?3.8:2.4)
  scene.cam.pitch=pitch*(1-pan)-.38*pan+.17*Math.sin(pan*Math.PI*2)
  scene.cam.range=range*(1-close*.52)
  const fade=reduced?0:1-ease(Math.min(1,Math.min(phase,1-phase)*25))
  return {scene,progress,fade,index}
}
