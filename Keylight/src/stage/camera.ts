export const formatSizes={
  wide:[1280,720],square:[1080,1080],portrait:[720,1280]
} as const
export type Framing=keyof typeof formatSizes
/** Camera offsets are periodic, including velocity at the loop seam. */
export function glideAt(beat:number,bars:number,portrait:boolean){
  const theta=beat/(bars*4)*Math.PI*2
  return {
    yaw:(portrait?.9:0)+Math.sin(theta)*(portrait?.32:.47),
    tilt:Math.sin(theta*2)*.145,
    push:1+(1-Math.cos(theta))*.012
  }
}
