import { type Show, type Clip, type Track, type Hardware, wrap } from '../contracts.ts'

export const palettes=[
  ['Laser','#00eaff','#ff249d'],['Sunset','#ff296b','#ffae36'],['Arcade','#8b52ff','#ff3ccc'],
  ['Ice','#197cff','#4affeb'],['Lime','#23ffc5','#c4ff36'],['Prism','#ffbe42','#9c48ff']
] as const
const base:Hardware={layout:'Compact',caps:'Midnight',finish:'Graphite',switches:'Tactile',glow:0.87}
function compose(title:string,bpm:number,track:Track,hardware:Partial<Hardware>,parts:
  [Clip['lane'],number,number,Clip['pattern'],number,Clip['zone']?,number?,Clip['speed']?][]):Show{
  return {version:1,title,bpm,bars:8,track,hardware:{...base,...hardware},clips:parts.map(([lane,start,length,pattern,p,zone='All',intensity=1,speed=1],i)=>({
    id:i+1,lane,start,length,pattern,color:palettes[p][1],endColor:palettes[p][2],zone,speed,intensity
  }))}
}
export const presets=[
  compose('Neon Skyline',112,'Night Drive',{},[
    [0,0,16,'Wave',0],[0,16,8,'Spectrum',2],[0,24,8,'Wave',3],
    [1,4,8,'Ripple',2,'All',0.8],[1,12,8,'Chase',1,'Edges'],[1,24,8,'Rain',0,'Letters',0.86],
    [2,0,4,'Pulse',1,'Space'],[2,8,4,'Spark',3,'Numbers'],[2,16,4,'Pulse',0,'Left'],[2,20,4,'Pulse',2,'Right'],[2,28,4,'Spark',1]
  ]),
  compose('Peach Mirage',96,'Mirage',{caps:'Ivory',finish:'Rose',layout:'Tenkeyless',switches:'Linear'},[
    [0,0,8,'Wave',1],[0,8,8,'Solid',2],[0,16,16,'Wave',5,'All',1,0.5],
    [1,0,8,'Rain',5,'Edges'],[1,8,16,'Ripple',0],[1,24,8,'Chase',2,'Right'],
    [2,4,4,'Spark',3],[2,12,4,'Pulse',1,'Numbers'],[2,24,8,'Spark',1,'Letters']
  ]),
  compose('Turbo Circuit',136,'Overpass',{layout:'Full',caps:'Glass',finish:'Violet',switches:'Clicky'},[
    [0,0,8,'Chase',4,'All',1,2],[0,8,8,'Wave',3],[0,16,8,'Spectrum',2],[0,24,8,'Rain',0],
    [1,0,16,'Pulse',3,'Edges'],[1,16,16,'Ripple',4,'All',0.85,2],
    [2,0,4,'Spark',0],[2,8,8,'Chase',5,'Left'],[2,20,4,'Pulse',0,'Space'],[2,28,4,'Spectrum',0,'Numbers']
  ])
]
export function empty():Show{
  return {...presets[0],title:'Untitled show',clips:[]}
}
export function free(show:Show,c:Clip){
  return Number.isInteger(c.start)&&Number.isInteger(c.length)&&c.start>=0&&c.length>0&&c.start+c.length<=show.bars*4&&
    !show.clips.some(v=>c.lane===v.lane&&v.id!==c.id&&c.start<v.start+v.length&&v.start<c.start+c.length)
}
export function replace(show:Show,clip:Clip):Show{
  if(!free(show,clip)||!show.clips.some(v=>v.id===clip.id))return show
  return {...show,clips:show.clips.map(c=>c.id===clip.id?clip:c)}
}
export function remove(show:Show,id:number){
  return {...show,clips:show.clips.filter(c=>c.id!==id)}
}
function nextID(show:Show){
  const ids=new Set(show.clips.map(c=>c.id))
  let id=1
  while(ids.has(id))id++
  return id
}
/** Search from the cursor on the chosen lane, then advance through the other lanes.
 * An explicit cell is exact. Copies keep their length. */
export function add(show:Show,beat:number,lane:Clip['lane'],copy?:Clip,exact=false):Show{
  const n=show.bars*4,id=nextID(show)
  const defaults:Clip={id,lane,start:0,length:4,pattern:'Wave',zone:'All',speed:1,intensity:1,color:'#00eaff',endColor:'#ff249d'}
  for(let l=0;l<(exact?1:3);l++){
    for(let i=0;i<(exact?1:n);i++){
      const c={...(copy??defaults),id,lane:(lane+l)%3 as Clip['lane'],start:wrap(Math.floor(beat)+i,show.bars)}
      while(c.length>0){
        if(free(show,c))return {...show,clips:[...show.clips,c]}
        if(copy)break
        c.length--
      }
    }
  }
  return show
}
export function resize(show:Show,bars:Show['bars']):Show{
  if(show.bars===bars)return show
  const end=bars*4
  return {...show,bars,clips:show.clips.filter(c=>c.start<end).map(c=>({...c,length:Math.min(end-c.start,c.length)}))}
}
export type Snapshot={show:Show,selection:number|null}
export function first(show:Show):Snapshot{
  return {show,selection:show.clips[0]?.id??null}
}
export class History{
  current:Snapshot
  past:Snapshot[]=[]
  future:Snapshot[]=[]
  constructor(show:Show){this.current=first(show)}
  select(id:number|null){this.current={...this.current,selection:id}}
  commit(show:Show,selection=this.current.selection){
    if(JSON.stringify(show)===JSON.stringify(this.current.show))return false
    this.past.push(this.current)
    if(this.past.length>80)this.past.shift()
    this.current={show,selection:show.clips.some(c=>c.id===selection)?selection:null}
    this.future=[]
    return true
  }
  undo(){
    const prev=this.past.pop()
    if(prev){this.future.push(this.current);this.current=prev}
    return Boolean(prev)
  }
  redo(){
    const next=this.future.pop()
    if(next){this.past.push(this.current);this.current=next}
    return Boolean(next)
  }
}
