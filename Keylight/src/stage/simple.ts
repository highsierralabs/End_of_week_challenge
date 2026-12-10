import type {Stage,Show} from '../contracts.ts'
import {layout,field} from './field.ts'
import {landscape} from './sky.ts'

export function flat(canvas:HTMLCanvasElement):Stage{
  const ctx=canvas.getContext('2d')!
  let output:readonly [number,number]|null=null
  let sky:HTMLCanvasElement, show:Show,beat=0,energy=0,view='Hero'
  function draw(s:Show,t:number,e:number){
    show=s;beat=t;energy=e
    const dpr=Math.min(2,window.devicePixelRatio||1)
    const w=output?.[0]??Math.round(canvas.clientWidth*dpr),h=output?.[1]??Math.round(canvas.clientHeight*dpr)
    if(!w||!h)return
    if(!sky||canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h
      sky=landscape(w/h)
    }
    ctx.drawImage(sky,0,0,w,h)
    const board=layout(s.hardware.layout)
    const colors=field(s,board,t,e)
    const size=Math.min(w*.93/(board.width+.7),h*.69/(board.depth+.7))*(view==='Detail'?1.22:1)
    ctx.save();ctx.translate(w*.5,h*.61);ctx.scale(size,size)
    ctx.fillStyle=({Graphite:'#312c41',Violet:'#72469c',Chrome:'#b3bfd7',Rose:'#d9669d'})[s.hardware.finish]
    ctx.beginPath();ctx.roundRect(-board.width/2-.27,-board.depth/2-.27,board.width+.54,board.depth+.54,.22);ctx.fill()
    ctx.textAlign='center';ctx.textBaseline='middle'
    board.keys.forEach(({x,z,w,h,label},i)=>{
      const c=colors[i].map(v=>Math.round(v*255)).join(',')
      ctx.fillStyle=({Midnight:'#131027',Candy:'#561865',Ivory:'#f8ede4',Glass:'#2f254f'})[s.hardware.caps]
      ctx.strokeStyle='rgb('+c+')';ctx.lineWidth=.075
      ctx.beginPath();ctx.roundRect(x-w*.5+.05,z-h*.5+.05,w-.1,h-.1,.08);ctx.fill();ctx.stroke()
      ctx.fillStyle='rgba('+c+','+(.18+s.hardware.glow*.25)+')';ctx.fill()
      ctx.fillStyle=s.hardware.caps==='Ivory'?'#120e30':'#fff'
      ctx.font='bold '+(label.length>1?.255:.38)+'px Arial'
      ctx.fillText(label,x,z+.03,w-.16)
    })
    ctx.restore()
  }
  const refresh=()=>{if(show)draw(show,beat,energy)}
  const observer=new ResizeObserver(refresh)
  observer.observe(canvas)
  return {backend:'flat',draw,frameOutput(size){output=size;refresh()},view(mode){view=mode;refresh()},dispose(){observer.disconnect()}}
}
