import {minBpm,maxBpm} from '../contracts.ts'

/** A rolling median tolerates a single missed or late tap. An extended
 * pause starts a new phrase. Taps outside the tempo range never wrap. */
export function createTapTempo(){
  let previous:number|undefined
  const gaps:number[]=[]
  function reset(){previous=undefined;gaps.length=0}
  function tap(ms:number){
    const gap=previous===undefined ? Infinity : ms-previous
    if(gap>=1900 || gap<0)reset()
    if(previous!==undefined && gap<170)return {count:gaps.length+1,bpm:null,ignored:true}
    if(previous!==undefined){
      gaps.push(gap)
      if(gaps.length>7)gaps.shift()
    }
    previous=ms
    if(gaps.length<2)return {count:gaps.length+1,bpm:null,ignored:false}
    const ordered=[...gaps].sort((a,b)=>a-b)
    const middle=Math.floor(ordered.length/2)
    const interval=ordered.length%2 ? ordered[middle] : (ordered[middle-1]+ordered[middle])/2
    const raw=Math.round(60000/interval)
    const bpm=raw<minBpm || raw>maxBpm ? null : raw
    return {count:gaps.length+1,bpm,ignored:false}
  }
  return {tap,reset}
}
