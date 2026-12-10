import {presets} from '../editor/model.ts'
import {showcase} from '../editor/showcase.ts'
import {field,layout} from '../stage/field.ts'
import type {Show} from '../contracts.ts'
const notes=[
  'Start with a blue wave and layer a ripple over the first phrase.',
  'Change the colour of the letters under a shower of sparks.',
  'Follow the chase across the number pad and the left bank.'
]
export const collection=[...presets.map((show,i)=>({show,description:notes[i]})),...showcase]

export function presetList(){
  return collection.map(({show,description},i)=>`
    <button class="sample" data-show="${i}">
      <canvas width="420" height="130" aria-hidden="true"></canvas>
      <span class="sampleName">${show.title}</span>
      <small>${show.track} · ${show.bpm} BPM · ${show.bars} bars</small>
      <span class="sampleNote">${description}</span>
    </button>`).join('')
}

export function paintThumbnails(open:(s:Show)=>void){
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-show]')){
    const i=Number(b.dataset.show)
    const {show}=collection[i]
    b.onclick=()=>open(show)
    const board=layout(show.hardware.layout)
    const colors=field(show,board,[0,5,9,1.1,5.25,9][i],.85)
    const canvas=b.querySelector('canvas')!,ctx=canvas.getContext('2d')!
    const scale=Math.min((canvas.width-30)/board.width,(canvas.height-18)/board.depth)
    ctx.translate(canvas.width/2,canvas.height/2)
    ctx.scale(scale,scale)
    const light=show.hardware.caps==='Ivory'
    for(const [j,k] of board.keys.entries()){
      const [r,g,b]=colors[j].map(v=>Math.round(255*v))
      ctx.fillStyle='rgb('+r+','+g+','+b+')'
      ctx.shadowColor=ctx.fillStyle
      ctx.shadowBlur=6
      ctx.beginPath()
      ctx.roundRect(k.x-k.w/2+.065,k.z-k.h/2+.065,k.w-.13,k.h-.13,.13)
      ctx.fill()
      ctx.shadowBlur=0
      ctx.fillStyle=light?'#fff8':'#160d296b'
      ctx.fill()
      ctx.fillStyle=light?'#271932':'#ffffffbb'
      ctx.fillRect(k.x-.08,k.z-.07,.16,.14)
    }
  }
}
