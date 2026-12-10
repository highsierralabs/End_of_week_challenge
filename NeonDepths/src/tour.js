import {flight} from './flight.js'
export const tourLength=80000
export const chapterLength=tourLength/4
export function tourAt(time,reduced=false){
  const progress=(time%tourLength)/tourLength
  const index=Math.floor(progress*4)
  const phase=progress*4-index
  const scene=flight(index,phase,reduced)
  const fade=reduced?0:.5+.5*Math.cos(Math.PI*Math.min(1,Math.min(phase,1-phase)*26))
  return {scene,progress,fade,index}
}
