import {includesKey,strength} from '../editor/articulation.ts'
import {atBeat, type Hardware, type Show, type Clip} from '../contracts.ts'

export type Key = {x:number,z:number,w:number,h:number,label:string,code:string,edge:boolean}
export type Board = {keys:Key[],width:number,depth:number}
export type RGB = [number,number,number]
const special:Record<string,string>={
  'Esc':'Escape','⌫':'Backspace','Tab':'Tab','Caps':'CapsLock','Enter':'Enter',
  'Shift':'ShiftLeft','Ctrl':'ControlLeft','Alt':'AltLeft','◇':'MetaLeft','Fn':'Fn',' ':'Space',
  '↑':'ArrowUp','↓':'ArrowDown','←':'ArrowLeft','→':'ArrowRight','Del':'Delete','Home':'Home',
  'Ins':'Insert','End':'End','PgUp':'PageUp','PgDn':'PageDown','Prt':'PrintScreen','Scroll':'ScrollLock',
  'Pause':'Pause','-':'Minus','=':'Equal','[':'BracketLeft',']':'BracketRight',';':'Semicolon',
  "'":'Quote',',':'Comma','.':'Period','/':'Slash','\\':'Backslash','`':'Backquote'
}
function keyCode(label:string){
  return special[label]??(/^[A-Z]$/.test(label)?'Key'+label:/^\d$/.test(label)?'Digit'+label:label)
}

export function layout(kind:Hardware['layout']):Board{
  const keys:Key[]=[]
  const compact=kind==='Compact',depth=compact?5:6.35,width=compact?15:kind==='Full'?22.7:18.35
  const row=(z:number,line:(string|[string,number,number?])[],x=0,pad=false)=>{
    for(const item of line){
      const [label,w,h]=typeof item==='string'?[item,1,1]:[item[0],item[1],item[2]??1]
      let code=pad?'Numpad'+({'+':'Add','-':'Subtract','*':'Multiply','/':'Divide','.':'Decimal'}[label]??label):keyCode(label)
      if(keys.some(k=>k.code===code))code=code.replace('Left','Right')
      keys.push({x:x+w/2-width/2,z:z+h/2-depth/2,w,h,label,code,
        edge:z===0||z+h>depth-0.01||x===0||x+w>width-0.01})
      x+=w
    }
  }
  const y=compact?0:1.35
  if(!compact){
    row(0,['Esc'])
    for(let i=0;i<3;i++)row(0,Array.from({length:4},(_,j)=>'F'+(4*i+j+1)),2+i*4.5)
    row(0,['Prt','Scroll','Pause'],15.35)
    row(y,['Ins','Home','PgUp'],15.35)
    row(y+1,['Del','End','PgDn'],15.35)
    row(y+3,['↑'],16.35)
    row(y+4,['←','↓','→'],15.35)
  }
  row(y,[compact?'Esc':'`',...'1234567890-=', ['⌫',2]])
  row(y+1,[['Tab',1.5],...'QWERTYUIOP[]',['\\',1.5]])
  row(y+2,[['Caps',1.75],..."ASDFGHJKL;'",['Enter',2.25]])
  row(y+3,[['Shift',2.25],...'ZXCVBNM,./',['Shift',2.75]])
  row(y+4,[['Ctrl',1.25],['◇',1.25],['Alt',1.25],[' ',6.25],['Alt',1.25],['◇',1.25],['Fn',1.25],['Ctrl',1.25]])
  if(kind==='Full'){
    row(y,['Num','/','*','-'],18.7,true)
    row(y+1,['7','8','9',['+',1,2]],18.7,true)
    row(y+2,['4','5','6'],18.7,true)
    row(y+3,['1','2','3',['Enter',1,2]],18.7,true)
    row(y+4,[['0',2],'.'],18.7,true)
  }
  return {keys,width,depth}
}

export function matches(key:Key,zone:Clip['zone']):boolean{
  switch(zone){
    case 'All':return true
    case 'Letters':return /^Key[A-Z]$/.test(key.code)
    case 'Numbers':return /^(Digit|Numpad)\d$/.test(key.code)
    case 'Edges':return key.edge
    case 'Left':return key.x<0
    case 'Right':return key.x>=0
    case 'Space':return key.code==='Space'
  }
}

// Full layout order is part of the share format. Keep the key-order test pinned.
const positions=new Map(layout('Full').keys.map((key,i)=>[key.code,i]))
export function keyIndex(key:Key){return positions.get(key.code)??-1}
export function targeted(c:Clip,key:Key){return c.mask?includesKey(c.mask,keyIndex(key)):matches(key,c.zone)}

const tau=2*Math.PI
const frac=(v:number)=>v-Math.floor(v)
const hash=(x:number)=>frac(Math.sin(x*127.1+78.233)*43758.5453)
const ramp=(x:number)=>.5-.5*Math.cos(x*tau)
const parse=(hex:string):RGB=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as RGB
/** Hue moves around the colour wheel, preserving saturated neon between complementary stops. */
function hsv(hex:string):RGB{
  const [r,g,b]=parse(hex),v=Math.max(r,g,b),chroma=v-Math.min(r,g,b)
  if(!chroma)return [0,0,v]
  const h=r===v?(g-b)/chroma:g===v?(b-r)/chroma+2:(r-g)/chroma+4
  return [frac(h/6),chroma/v,v]
}
function tint(a:RGB,b:RGB,m:number,spectrum:boolean):RGB{
  const base=a[1]===0?b[0]:a[0]
  const end=b[1]===0?base:b[0]
  const delta=frac(end-base+.5)-.5
  const h=base+(spectrum?delta+(delta>0?-1:1):delta)*m
  const sat=a[1]*(1-m)+b[1]*m,v=a[2]*(1-m)+b[2]*m
  const channel=(offset:number)=>{
    const k=frac(h+offset)*6
    return v*(1-sat*Math.max(0,Math.min(k,4-k,1)))
  }
  return [channel(5/6),channel(.5),channel(1/6)]
}
export function field(show:Show,board:Board,beat:number,energy:number):RGB[]{
  const pass=atBeat(show,beat).map(c=>({c,a:hsv(c.color),b:hsv(c.endColor),gain:strength(c,beat,energy)}))
  return board.keys.map((key,i)=>{
    const x=key.x/board.width+.5,y=key.z/board.depth+.5
    let out:RGB=[0,0,0]
    for(const {c,a,b,gain} of pass){
      if(!targeted(c,key))continue
      const t=(beat-c.start)*c.speed*(c.motion?.reverse?-1:1)
      let m=x,value=1
      switch(c.pattern){
        case 'Solid':m=0;break
        case 'Wave':m=ramp(x*.63+y*.16-t*.125);value=.72+.28*ramp(x*.8+y*.15-t*.25);break
        case 'Pulse':m=ramp(t*.25);value=.22+.78*Math.exp(-4*frac(t));break
        case 'Spectrum':m=ramp(x*.56-y*.13+t*.0625);break
        case 'Chase':m=frac(t*.25-x);value=Math.pow(1-m,4);break
        case 'Ripple':m=ramp(Math.hypot(x-.5,(y-.5)*.45)*2.7-t*.33);value=.09+.91*m*m;break
        case 'Rain':m=frac(t*.39+hash(Math.floor(key.x+30))-.67*y);value=Math.pow(1-m,5);break
        case 'Spark':m=hash(i+Math.floor(t*2)*183);value=Math.pow(m,8)*(1-frac(t*2)*.7);break
      }
      const color=tint(a,b,m,c.pattern==='Spectrum')
      const mix=gain*value
      out=out.map((v,n)=>v*(1-mix)+color[n]*mix) as RGB
    }
    return out
  })
}
