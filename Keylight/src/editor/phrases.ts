import type {Clip,Show} from '../contracts.ts'
import {free} from './model.ts'
export type Edit={ok:true,show:Show,clip:Clip,count:number}|{ok:false,reason:string}
const fail=(reason:string):Edit=>({ok:false,reason})
function idSource(show:Show){
  const used=new Set(show.clips.map(c=>c.id))
  let id=0
  return ()=>{do{id++}while(used.has(id));return id}
}
export function split(s:Show,id:number,beat:number):Edit{
  const c=s.clips.find(v=>v.id===id)
  if(!c||!Number.isInteger(beat)||beat<=c.start||beat>=c.start+c.length)return fail('Place the marker inside a clip, after its first beat.')
  const left={...c,length:beat-c.start}
  const right={...c,id:idSource(s)(),start:beat,length:c.length-left.length}
  return {ok:true,show:{...s,clips:s.clips.map(v=>v.id===id?left:v).concat(right)},clip:right,count:1}
}
export function repeat(s:Show,id:number):Edit{
  const c=s.clips.find(v=>v.id===id)
  if(!c)return fail('Select a clip first.')
  const next=idSource(s)
  const out:Clip[]=[]
  for(let start=c.start+c.length;start<s.bars*4;start+=c.length){
    const copy={...c,id:next(),start}
    if(!free(s,copy))break
    out.push(copy)
  }
  if(!out.length)return fail('Leave enough empty beats immediately after this clip to repeat it.')
  return {ok:true,show:{...s,clips:s.clips.concat(out)},clip:out[0],count:out.length}
}
/** Whole bars, zero-based. Copy is atomic, including across lanes. */
export function phrase(s:Show,from:number,bars:number,to:number,lane:number):Edit{
  if(![from,bars,to,lane].every(Number.isInteger)||bars<1||from<0||to<0||lane< -1||lane>2||
    from+bars>s.bars||to+bars>s.bars)return fail('The phrase must fit inside the show. Increase the show length to make room.')
  const start=from*4,end=start+bars*4
  const source=s.clips.filter(c=>(lane===-1||c.lane===lane)&&c.start<end&&c.start+c.length>start)
  if(!source.length)return fail('The selected bars have no clips on these lanes.')
  if(source.some(c=>c.start<start||c.start+c.length>end))return fail('A clip crosses the edge. Include the whole clip or split it first.')
  const next=idSource(s)
  const copies=source.map(c=>({...c,id:next(),start:c.start+4*(to-from)}))
  if(copies.some(c=>!free(s,c)))return fail('A clip is in the way. Choose another destination or clear the space first.')
  return {ok:true,show:{...s,clips:s.clips.concat(copies)},clip:copies[0],count:copies.length}
}
