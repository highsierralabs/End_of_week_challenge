import type {Hardware} from '../contracts.ts'

type Switch=Hardware['switches']
export const switchColors={Linear:0xfe335e,Tactile:0xff9d26,Clicky:0x23bfff}
export const switchDepth={Linear:.165,Tactile:.128,Clicky:.15}
export const limit=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

/** Expressive travel sketches. Their shape and timings are deliberately exaggerated. */
export function travel(kind:Switch,progress:number){
  const t=limit(progress,0,1)
  switch(kind){
    case 'Linear':return t
    case 'Tactile':return t+.105*Math.sin(t*2*Math.PI)
    case 'Clicky':return t<.46?t*.73:t<.65?.3358+2.39*(t-.46):.7899+.2101*(t-.65)/.35
  }
}
export class Stroke{
  key=-1
  start=0
  up=Infinity
  begin(id:number,now:number){this.start=now;this.key=id;this.up=Infinity}
  end(now:number,reduced:boolean){
    if(reduced){this.clear();return}
    this.up=Math.max(now,this.start+150)
  }
  clear(){this.key=-1;this.up=Infinity}
  sample(kind:Switch,now:number,reduced:boolean){
    if(this.key<0)return 0
    if(reduced){
      if(Number.isFinite(this.up))this.clear()
      return this.key<0?0:1
    }
    if(now>=this.up+145){this.clear();return 0}
    if(now>=this.up)return (1-(now-this.up)/145)**2
    return travel(kind,(now-this.start)/140)
  }
  needsFrame(now:number,reduced:boolean){
    return !reduced&&this.key>=0&&(now<this.start+155||Number.isFinite(this.up))
  }
}
export function spread(points:Iterable<{x:number,y:number}>){
  const [p,q]=points
  return Math.max(1,Math.hypot(p.x-q.x,p.y-q.y))
}
