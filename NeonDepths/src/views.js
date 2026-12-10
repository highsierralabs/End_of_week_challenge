import {families,palettes,minRange,maxRange} from './model.js'
import {eye} from './navigation.js'
import {distance} from './probe.js'

export const key='neon-depths:views:v1'
export const limit=12
const inRange=(v,a,b)=>Number.isFinite(v)&&v>=a&&v<=b
const integer=(v,a,b)=>Number.isInteger(v)&&inRange(v,a,b)
export function encode({kind,params,palette,seed,cam}){
  const angle=Math.abs(cam.yaw)>Math.PI*2?cam.yaw%(Math.PI*2):cam.yaw
  return '#nd1='+[kind,palette,seed,...params,angle,cam.pitch,cam.range,...cam.target].join(',')
}
export function decode(hash){
  if(typeof hash!=='string'||hash.length>350||!hash.startsWith('#nd1='))return null
  const bits=hash.slice(5).split(',')
  if(bits.length!==12||bits.some(x=>! /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/.test(x)))return null
  const [kind,palette,seed,a,b,c,yaw,pitch,range,...target]=bits.map(Number)
  if(!integer(kind,0,families.length-1)||!integer(palette,0,palettes.length-1)||!integer(seed,0,999999))return null
  const params=[a,b,c]
  for(const [i,{min,max,step}] of families[kind].controls.entries()){
    const val=params[i],n=(val-min)/step
    if(!inRange(val,min,max)||Math.abs(Math.round(n)-n)>1e-6)return null
  }
  if(!inRange(yaw,-2*Math.PI,2*Math.PI)||!inRange(pitch,-Math.PI/2,Math.PI/2)
      ||!inRange(range,minRange,maxRange)||!target.every(x=>inRange(x,-32,32)))return null
  const cam={yaw,pitch,range,target}
  if(distance(eye(cam),kind,params)<0.0000005)return null
  return {kind,palette,seed,params,cam}
}
export function canBookmark(code,entries){
  return !!decode(code)&&!entries.includes(code)
}
export function readViews(storage){
  try{
    const raw=storage.getItem(key)
    if(!raw||raw.length>6000)return []
    const list=JSON.parse(raw)
    if(Array.isArray(list))return [...new Set(list.filter(entry=>decode(entry)))].slice(0,limit)
  }catch{ /* Storage may be denied for local files. */ }
  return []
}
export function updateViews(storage,entries){
  try{storage.setItem(key,JSON.stringify(entries));return true}
  catch{return false}
}
export function linkFor(src,code){
  const url=new URL(src)
  // Never put the path of a locally opened document into a share link.
  return (url.protocol==='https:'||url.protocol==='http:'?url.origin+url.pathname:
    'https://highsierralabs.github.io/End_of_week_challenge/neon-depths/')+code
}
