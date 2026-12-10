/** A single, seeded print behind the instrument. All coordinates are in pixels at 720 high. */
export function landscape(aspect:number){
  const image=document.createElement('canvas')
  const w=Math.min(3840,Math.round(900*aspect)),h=900
  image.width=w;image.height=h
  const ctx=image.getContext('2d')!
  const X=w/2
  const narrow=Math.max(0,Math.min(1,(2.15-aspect)*2))
  const Y=186+84*narrow,radius=Math.min(w*.28,126+15*narrow),horizon=Y+radius*.72
  let seed=365438
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  function grad(top:number,bottom:number,stops:string[]){
    const g=ctx.createLinearGradient(0,top,0,bottom)
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v))
    return g
  }
  function halo(x:number,y:number,rx:number,ry:number,color:string){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry)
    const g=ctx.createRadialGradient(0,0,0,0,0,1)
    g.addColorStop(0,color);g.addColorStop(1,'transparent')
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore()
  }
  ctx.fillStyle=grad(0,horizon,['#08051c','#1c0b41','#59207d','#e64ba5']);ctx.fillRect(0,0,w,h)
  halo(X,horizon,w*.44,390,'#ff407e')
  halo(X,Y,radius*2.3,radius*1.92,'#f85548')
  for(let i=0;i<w*.24;i++){
    const x=random()*w,y=random()*horizon
    const a=random(), size=.4+a*a*.93
    ctx.fillStyle='rgba(218,223,255,'+(a*.7+.15)+')'
    ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill()
    if(a>.965){
      halo(x,y,9,9,'#707dfa98')
      ctx.fillStyle='#ffffffa0';ctx.fillRect(x-5,y-.55,10,1.1);ctx.fillRect(x-.55,y-5,1.1,10)
    }
  }
  ctx.save();ctx.beginPath();ctx.arc(X,Y,radius,0,Math.PI*2);ctx.clip()
  ctx.fillStyle=grad(Y-radius,Y+radius,['#fff999','#ffb136','#ff5b52','#ff258e','#ec00a0'])
  ctx.fillRect(X-radius,Y-radius,radius*2,radius*.83)
  for(let i=0;i<11;i++){
    ctx.fillRect(X-radius,Y+radius*(-.155+i*.106),radius*2,radius*(.086-i*.006))
  }
  ctx.restore()
  for(let i=0;i<48;i++){
    const dx=random()*w-w/2, y=Y+(random()-.36)*radius*1.65
    if(Math.abs(dx)<radius*1.22)continue
    ctx.fillStyle=random()>.5?'#ff61a738':'#ffd48730'
    ctx.fillRect(X+dx,y,random()*110+16,random()*2+.8)
  }
  // Distant peaks and their lit facets.
  for(let layer=0;layer<3;layer++){
    const depth=layer===0?180:layer===1?140:105
    const path=new Path2D()
    path.moveTo(0,horizon+1)
    let oldX=0,oldY=horizon
    for(let x=-28;x<w+70;x+=random()*47+8){
      const f=Math.min(1,Math.abs(x-X)/Math.max(280,w*.34))
      const y=horizon-f*depth*(.7+.23*Math.sin(x*.019+layer*8)+random()*.35)-random()*7
      path.lineTo(x,y)
      if(x>0&&layer===0){
        ctx.beginPath();ctx.moveTo(oldX,oldY);ctx.lineTo(x,y);ctx.lineTo(x-15,horizon);ctx.fillStyle='#fe86e6';ctx.fill()
      }
      oldX=x;oldY=y
    }
    path.lineTo(w,horizon+1);path.closePath()
    ctx.fillStyle=['#692477','#441365','#280e46'][layer];ctx.fill(path)
    ctx.lineWidth=1.4;ctx.strokeStyle=['#fe9ada88','#fd4eb683','#8a4dcb80'][layer];ctx.stroke(path)
  }
  // Towers grow taller away from the sun. Their windows are deliberately sparse.
  for(let layer=0;layer<2;layer++){
    for(let x=-10;x<w;){
      const width=8+random()*(layer?32:19)
      const f=Math.min(1,Math.abs(x-X)/(w*.28))
      const ht=(random()**2*.94+.15)*f*(layer?160:222)+5
      const y=horizon-ht
      ctx.fillStyle=layer?'#110a28':'#30114f'
      ctx.fillRect(x,y,width,ht+1)
      if(random()<.54)ctx.fillRect(x+width*.2,y-8,width*.6,9)
      if(ht>80&&random()<.6){
        ctx.fillRect(x+width*.5,y-36,2,38)
        halo(x+width*.5,y-34,8,8,'#ff4b9f')
        ctx.fillStyle='#ffafa9';ctx.fillRect(x+width*.5,y-36,2,2)
      }
      ctx.fillStyle=layer?'#943d9b':'#ed659f'
      ctx.fillRect(x+(x<X?width-1:0),y,1.3,ht)
      for(let a=x+3;a<x+width-3;a+=5)for(let b=y+6;b<horizon;b+=7){
        if(random()>.28)continue
        ctx.fillStyle=['#ff408d9a','#82cdff91','#bd73fe70','#ffd56588'][Math.floor(random()*4)]
        ctx.fillRect(a,b,2.3,2.7)
      }
      x+=width+random()*2-1
    }
  }
  ctx.fillStyle=grad(horizon,h,['#4b1163','#190934','#100820','#080514'])
  ctx.fillRect(0,horizon,w,h-horizon)
  halo(X,horizon,w*.5,108,'#ff2cad9f')
  ctx.lineWidth=1.8;ctx.strokeStyle='#b947ff88'
  ctx.beginPath()
  for(let i=-62;i<=62;i++){
    ctx.moveTo(X+i*18,horizon);ctx.lineTo(X+i*219,h)
  }
  for(let i=0;i<19;i++){
    const y=horizon+(h-horizon)*(Math.exp(i*.196)-1)/(Math.exp(18*.196)-1)
    ctx.moveTo(0,y);ctx.lineTo(w,y)
  }
  ctx.stroke()
  ctx.fillStyle='#ff82eeda';ctx.fillRect(0,horizon,w,2.5)
  halo(X,horizon,w*.38,10,'#ff76dfad')
  halo(X,h*.75,w*.45,238,'#03000ddd')
  const vignette=ctx.createRadialGradient(X,h*.4,w*.19,X,h*.4,Math.max(w*.58,h*.56))
  vignette.addColorStop(0,'transparent');vignette.addColorStop(1,'#050314a0')
  ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h)
  return image
}
