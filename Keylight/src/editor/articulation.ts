import type {Clip,Motion} from '../contracts.ts'
export const neutral:Motion={fadeIn:0,fadeOut:0,react:12,reverse:false}

export function pack(keys:Iterable<number>){
  const bytes=new Uint8Array(13)
  for(const i of keys){
    if(i<0||i>=104||!Number.isInteger(i))throw Error('Key is outside the board.')
    bytes[i>>3]|=1<<(i%8)
  }
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}
export function includesKey(mask:string,index:number){
  if(index<0||index>=104)return false
  const start=Math.floor(index/8)*2
  return (parseInt(mask.slice(start,start+2),16)&(1<<(index%8)))!==0
}
export function unpack(mask:string){
  return new Set(Array.from({length:104},(_,i)=>i).filter(i=>includesKey(mask,i)))
}
/** Compress both fades by the same amount when a clip is shortened. */
export function strength(clip:Clip,beat:number,energy:number){
  const x=beat-clip.start,y=clip.length-x
  if(x<0||y<=0)return 0
  const m=clip.motion??neutral
  const factor=Math.max(1,(m.fadeIn+m.fadeOut)/clip.length)
  const fade=Math.min(1,m.fadeIn?factor*x/m.fadeIn:1,m.fadeOut?factor*y/m.fadeOut:1)
  return clip.intensity*fade*(1-(1-energy)*m.react/100)
}
