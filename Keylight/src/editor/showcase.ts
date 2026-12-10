import type {Clip, Motion, Show} from '../contracts.ts'
import {keyIndex, layout} from '../stage/field.ts'
import {pack} from './articulation.ts'

// Write the painted groups in physical key names. Layout changes can hide
// extra keys, but the core of each gesture survives even on Compact.
const keys=new Map(layout('Full').keys.map(k=>[k.code,keyIndex(k)]))
function paint(codes:string){
  const indices=codes.split(' ').map(code=>{
    const name=/^[A-Z]$/.test(code)?'Key'+code:/^\d$/.test(code)?'Digit'+code:code
    const index=keys.get(name)
    if(index===undefined)throw Error('Unknown show key '+code)
    return index
  })
  return pack(indices)
}

type Pair=readonly [string,string]
type Settings=Partial<Motion>&Partial<Pick<Clip,'mask'|'zone'|'speed'|'intensity'>>
function score(){
  const clips:Clip[]=[]
  function cue(lane:Clip['lane'],start:number,length:number,pattern:Clip['pattern'],colors:Pair,
    {mask,zone='All',speed=1,intensity=1,fadeIn=0,fadeOut=0,react=12,reverse=false}:Settings={}){
    clips.push({id:clips.length+1,lane,start,length,pattern,zone,color:colors[0],endColor:colors[1],
      intensity,speed,motion:{fadeIn,fadeOut,react,reverse},...(mask?{mask}:{})})
  }
  return {clips,cue}
}

function splitSignal():Show{
  const {clips,cue}=score()
  const mint=['#12ffb7','#4bddff'] as const,hot=['#ff2362','#ff733d'] as const
  // Two inward-facing banks, then a pair of snare replies on beats 2 and 4.
  const a=paint('1 2 3 Q W E R A S D F G Z X C V')
  const b=paint('0 Minus Equal I O P BracketLeft J K L Semicolon Quote M Comma Period Slash')
  const rim=paint('Escape Tab CapsLock ShiftLeft ControlLeft Backspace Backslash Enter ShiftRight ControlRight')
  const bridge=paint('5 6 7 8 T Y U G H J V B N M Space')
  cue(0,0,16,'Wave',['#110e64','#7326d0'],{speed:0.5,react:0})
  cue(1,0,4,'Wave',mint,{mask:a,fadeOut:1,react:25})
  cue(1,4,4,'Wave',hot,{mask:b,reverse:true,fadeOut:1,react:25})
  cue(1,8,2,'Pulse',mint,{mask:a,fadeOut:1})
  cue(1,10,2,'Pulse',hot,{mask:b,fadeOut:1})
  cue(1,12,2,'Ripple',['#b800ff','#ff577f'],{speed:2,fadeOut:1})
  cue(1,14,2,'Wave',mint,{mask:a,speed:4,fadeIn:2,react:25})
  for(const bar of [0,4,8,12]){
    cue(2,bar+1,1,'Solid',bar===4?mint:hot,{mask:rim,fadeOut:1,react:32})
    cue(2,bar+3,1,'Solid',['#ffea87','#ffea87'],{mask:bridge,fadeOut:1,react:35})
  }
  return {version:1,title:'Split Signal',track:'Overpass',bpm:132,bars:4,
    hardware:{layout:'Compact',caps:'Glass',finish:'Graphite',switches:'Clicky',glow:0.82},clips}
}

function seaGlass():Show{
  const {clips,cue}=score()
  const foam=['#98ffec','#48ffd5'] as const,surf=['#008fe6','#14fbb6'] as const
  const far=paint('F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 1 2 3 4 5 6 7 8 9 0 Minus Equal')
  const mid=paint('Q W E R T Y U I O P BracketLeft BracketRight A S D F G H J K L Semicolon Quote')
  const near=paint('ShiftLeft Z X C V B N M Comma Period Slash ShiftRight AltLeft Space AltRight ArrowLeft ArrowDown ArrowRight')
  const surfLine=paint('1 2 E R G H J I O 0 Minus Equal Insert PageUp')
  const flecks=paint('Escape F1 F4 F7 F10 Pause Tab D T U L Backslash ControlLeft B M ControlRight ArrowUp')
  // The first four chords bring the crest down the board. The answer
  // moves up the same keys, with the underlying blue swell undisturbed.
  cue(0,0,32,'Wave',['#050c5e','#156ebc'],{speed:0.25,react:0})
  for(const [i,mask] of [far,mid,near,mid,far].entries()){
    const start=[0,6,12,20,26][i],length=i===2?8:6
    cue(1,start,length,'Wave',surf,{mask,speed:0.5,reverse:i>=2,fadeIn:2,fadeOut:2,react:18})
  }
  cue(2,0,8,'Wave',foam,{mask:surfLine,fadeOut:4})
  cue(2,8,6,'Spark',foam,{mask:flecks,speed:0.5,fadeIn:1,fadeOut:2})
  cue(2,14,4,'Ripple',['#43ffdd','#e8faff'],{mask:near,fadeIn:1,fadeOut:1,react:25})
  cue(2,18,6,'Rain',foam,{speed:0.5,reverse:true,fadeIn:2,fadeOut:2})
  cue(2,24,8,'Wave',foam,{mask:surfLine,reverse:true,fadeIn:4})
  return {version:1,title:'Sea Glass',track:'Mirage',bpm:88,bars:8,
    hardware:{layout:'Tenkeyless',caps:'Midnight',finish:'Chrome',switches:'Linear',glow:0.94},clips}
}

function runway():Show{
  const {clips,cue}=score()
  const gold=['#ffae19','#ffe993'] as const,flame=['#ff2551','#ff7519'] as const
  const night=['#26084c','#25389e'] as const,ice=['#007fff','#60dcff'] as const
  const rails=paint('5 T F C AltLeft 9 I L Slash MetaRight F4 F8 Numpad7 Numpad4 Numpad1 Numpad9 Numpad6 Numpad3')
  const center=paint('F6 7 Y H B Space ArrowUp ArrowDown Numpad8 Numpad5 Numpad2')
  const banks=paint('1 2 3 Q W E A S D Z X 0 Minus Equal P BracketLeft BracketRight Semicolon Quote Period Slash NumpadNum NumpadDivide NumpadMultiply NumpadSubtract')
  const runway=paint('F5 F6 F7 6 7 8 T Y U G H J V B N Space ArrowUp ArrowLeft ArrowDown ArrowRight')
  // Night Drive's second phrase is answered in reverse. In bars 9–12
  // the drums fall away, leaving a blue beacon and a single low line.
  cue(0,0,16,'Wave',['#6f0029','#e52a0d'],{speed:0.5,react:8})
  cue(0,16,16,'Wave',['#e52a0d','#ec1365'],{speed:0.5,reverse:true,fadeOut:4})
  cue(0,32,16,'Wave',night,{speed:0.5,fadeOut:2,react:0})
  cue(0,48,16,'Wave',['#6f0029','#e52a0d'],{speed:0.5,react:8})
  cue(1,0,8,'Solid',gold,{mask:rails,fadeOut:2,react:22})
  cue(1,8,8,'Chase',gold,{mask:banks,speed:2,fadeOut:1})
  cue(1,16,8,'Chase',gold,{mask:banks,speed:2,reverse:true,fadeOut:1})
  cue(1,24,6,'Wave',gold,{mask:rails,reverse:true,fadeOut:2})
  cue(1,30,4,'Wave',night,{speed:0.5,fadeIn:2,fadeOut:2,react:0})
  cue(1,34,10,'Wave',ice,{mask:center,speed:0.25,reverse:true,fadeIn:1,fadeOut:3})
  cue(1,44,2,'Ripple',flame,{fadeIn:1,fadeOut:1})
  cue(1,46,4,'Wave',flame,{speed:0.5,fadeIn:2,fadeOut:2,react:0})
  cue(1,50,6,'Wave',gold,{mask:rails,fadeIn:1,fadeOut:1,react:38})
  cue(1,56,6,'Chase',gold,{speed:2,reverse:true,fadeOut:1})
  cue(1,62,2,'Solid',gold,{mask:rails,fadeIn:2,react:22})
  cue(2,0,8,'Pulse',gold,{mask:center,react:10,fadeIn:1,fadeOut:1})
  cue(2,8,8,'Pulse',flame,{mask:runway,react:26,fadeOut:2})
  cue(2,16,8,'Pulse',gold,{mask:center,fadeOut:2})
  cue(2,24,8,'Pulse',flame,{mask:banks,react:32,fadeOut:2})
  cue(2,33,10,'Rain',ice,{speed:0.25,fadeIn:2,fadeOut:3})
  cue(2,44,4,'Pulse',gold,{mask:rails,fadeIn:2})
  cue(2,48,8,'Pulse',gold,{mask:runway,fadeOut:2})
  cue(2,56,4,'Wave',gold,{mask:banks,fadeOut:1})
  cue(2,60,4,'Ripple',gold,{speed:2,fadeOut:2})
  return {version:1,title:'Runway Lights',track:'Night Drive',bpm:116,bars:16,
    hardware:{layout:'Full',caps:'Glass',finish:'Rose',switches:'Tactile',glow:0.93},clips}
}

export const showcase:{show:Show,description:string}[]=[
  {show:splitSignal(),description:'Pass the melody from mint to pink and flash the keys on the backbeat.'},
  {show:seaGlass(),description:'Fade a turquoise wave down the rows and reverse it on the second phrase.'},
  {show:runway(),description:'Pulse the centre line on the kick and turn the runway blue for the breakdown.'}
]
