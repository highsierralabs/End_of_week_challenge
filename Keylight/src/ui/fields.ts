import {caps,finishes,layouts,switches,tracks,zones,patterns,speeds,laneNames,type Show,type Analysis,type Clip} from '../contracts.ts'
import {palettes} from '../editor/model.ts'
import {icon,escape} from './icons.ts'
export type Panel='clip'|'keys'|'audio'
function select(id:string,name:string,items:readonly(string|number)[],value:string|number,unit=''){
  return `<label>${name}<select id="${id}">${items.map(v=>`<option ${v===value?'selected':''} value="${v}">${v}${unit}</option>`).join('')}</select></label>`
}
function range(id:string,name:string,v:number){
  const pct=Math.round(v*100)
  return `<label class="range">${name}<input type="range" id="${id}" value="${pct}" min="0" max="100"><output>${pct}%</output></label>`
}
function num(id:string,name:string,v:number,min:number,max:number,step=1){
  return `<label>${name}<input type="number" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`
}
export function inspector(s:Show,c:Clip|undefined,panel:Panel,local:Analysis|null,fileName:string,flat:boolean){
  const h=s.hardware
  if(panel==='keys')return `
    <div class="pair">${select('layout','Layout',layouts,h.layout)}${select('caps','Keycaps',caps,h.caps)}</div>
    <div class="pair">${select('finish','Case finish',finishes,h.finish)}${select('switches','Switches',switches,h.switches)}</div>
    ${range('glow','Glow',h.glow)}
    ${flat?'':'<button id="inspect" aria-pressed="false">Inspect switch</button>'}
    <p>${flat?'2D preview. Choose Detail to zoom. Orbit and switch travel require WebGL 2.':'Drag to orbit, pinch or scroll to zoom. Press a key to try its switch. Double-tap to reset.'}</p>`
  if(panel==='audio'&&typeof AudioContext==='undefined')return '<p>Silent preview. This browser lacks Web Audio. Open this studio in a browser with audio support to hear music or import a track.</p>'
  if(panel==='audio')return local?`
    <strong class="filename">${escape(fileName)}</strong>
    <p>${local.confidence<0.45?'Weak beat estimate. Check tempo and start.':'Detected '+local.bpm+' BPM. Adjust tempo in the player.'} The file stays on this device.</p>
    ${num('offset','Start in seconds',Number(local.offset.toFixed(3)),0,Math.max(0,local.duration-0.001),0.001)}
    <button id="align" class="outline">${icon('sliders')}Align the beat</button>
    <div class="pair"><button id="original">Use synth</button><button id="choose">Replace file</button></div>`:`
    ${select('track','Synthwave soundtrack',tracks,s.track)}
    <p>Bring a song to detect its tempo and sync the lights. Audio stays in this tab and is left out of shared links and project files.</p>
    <button id="choose" class="outline">${icon('music')}Open audio file</button>`
  if(!c)return '<p>Select a clip on the timeline to edit its lighting, or add one in an empty space.</p><button id="newClip">Add clip</button>'
  return `<div class="pair">${select('pattern','Effect',patterns,c.pattern)}${select('zone','Keys',c.mask?['Painted',...zones]:zones,c.mask?'Painted':c.zone)}</div>
    <div class="swatches">${palettes.map(([name,a,b])=>`<button id="swatch-${name}" title="${name}" aria-label="${name} palette" aria-pressed="${a===c.color&&b===c.endColor}" style="background:linear-gradient(110deg,${a},${b})" data-a="${a}" data-b="${b}"></button>`).join('')}
      <input type="color" id="color" value="${c.color}" title="Start colour" aria-label="Start colour">
      <input type="color" id="endColor" value="${c.endColor}" title="End colour" aria-label="End colour"></div>
    <div class="pair four">${num('start','Beat',c.start+1,1,s.bars*4-c.length+1)}${num('length','Length',c.length,1,s.bars*4-c.start)}${select('speed','Speed',speeds,c.speed,'×')}${select('lane','Lane',laneNames,laneNames[c.lane])}</div>
    ${range('intensity','Intensity',c.intensity)}
    <div class="pair actions"><button id="duplicate">${icon('copy')}Duplicate</button><button id="delete">${icon('trash')}Delete</button></div>
    <button id="advanced">${icon('keyboard')}Paint keys &amp; fades</button>`
}

/** Preserve focus and a pending click while blur commits a numeric edit. */
export function updateFields(root:HTMLElement,html:string){
  const source=document.createElement('template')
  source.innerHTML=html
  const controls='input,select,button'
  const old=[...root.querySelectorAll<HTMLElement>(controls)]
  const next=[...source.content.querySelectorAll<HTMLElement>(controls)]
  if(!old.length||old.length!==next.length||next.some((b,i)=>b.id!==old[i].id)){
    root.replaceChildren(source.content)
    return
  }
  next.forEach((target,i)=>{
    const node=old[i]
    if(target instanceof HTMLInputElement&&node instanceof HTMLInputElement){
      node.max=target.max
      node.value=target.value
    }else if(target instanceof HTMLSelectElement&&node instanceof HTMLSelectElement){
      if(target.options.length!==node.options.length)node.innerHTML=target.innerHTML
      node.value=target.value
    }else if(target.hasAttribute('aria-pressed')){
      node.setAttribute('aria-pressed',target.getAttribute('aria-pressed')!)
    }
  })
  for(const selector of ['output','p','.filename']){
    const from=source.content.querySelector(selector),to=root.querySelector(selector)
    if(from&&to)to.textContent=from.textContent
  }
}
