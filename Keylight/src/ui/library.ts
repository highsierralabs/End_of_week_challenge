import {parse,serialize} from '../io/index.ts'
import type {Show} from '../contracts.ts'
import {escape,icon} from './icons.ts'

const prefix='keylight.library.v1.'
const oldKey='keylight.studio.v1'
const maximum=24
type Entry={id:string,updated:number,show:Show}
function id(){
  return Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(16).padStart(8,'0')).join('')
}
export function storage(){
  try{return window.localStorage}catch{return null}
}
/** One key per project. A stale tab forks on save rather than clobber
 * a newer revision. An exhausted library refuses to evict existing work. */
export class Library{
  private db:Storage|null
  private current:Entry|null=null
  private memory=new Map<string,Entry>()
  private clock=0
  constructor(db:Storage|null){
    this.db=db
    try{
      const old=db?.getItem(oldKey)
      if(old&&db&&!db.getItem(prefix+'legacy')){
        db.setItem(prefix+'legacy',JSON.stringify({updated:1,show:parse(old)}))
        db.removeItem(oldKey)
      }
    }catch{ /* A broken legacy file does not block the other projects. */ }
  }
  private read(key:string):Entry|null{
    try{
      if(!/^(?:legacy|[0-9a-f]{24})$/.test(key))return null
      const data=this.db?.getItem(prefix+key)
      if(!data)return null
      const value=JSON.parse(data)
      if(!Number.isSafeInteger(value?.updated)||value.updated<1||value.updated>8640000000000000)return null
      return {id:key,show:parse(JSON.stringify(value.show)),updated:value.updated}
    }catch{return null}
  }
  list(){
    const all=new Map(this.memory)
    const db=this.db
    if(db)try{
      for(let i=0;i<db.length;i++){
        const key=db.key(i)
        if(!key?.startsWith(prefix))continue
        const entry=this.read(key.slice(prefix.length))
        if(entry)all.set(entry.id,entry)
      }
    }catch{ /* Private mode may turn off storage between two operations. */ }
    return [...all.values()].sort((a,b)=>b.updated-a.updated||a.id.localeCompare(b.id))
  }
  get active(){return this.current?.id??null}
  preview(){this.current=null}
  open(key?:string){
    const list=this.list()
    this.current=(key?list.find(e=>e.id===key):list[0])??null
    return this.current?.show??null
  }
  write(show:Show){
    const current=this.current
    const last=current?this.read(current.id):null
    const unchanged=current&&last&&last.updated===current.updated&&JSON.stringify(last.show)===JSON.stringify(current.show)
    const fork=!!current&&!unchanged&&!this.memory.has(current.id)
    const key=current&&!fork?current.id:id()
    const all=this.list()
    if((fork||!current)&&all.length>=maximum)return 'full'
    const updated=Math.max(Date.now(),this.clock+1,(all[0]?.updated??0)+1)
    this.clock=updated
    const entry={id:key,updated,show:parse(serialize(show))}
    try{
      if(!this.db)throw Error()
      this.db.setItem(prefix+key,JSON.stringify({updated,show:entry.show}))
      this.memory.delete(key)
      this.current=entry
      return fork?'fork':'saved'
    }catch{
      // A failed overwrite leaves the persistent version intact.
      if(last)entry.id=id()
      this.current=entry
      this.memory.set(entry.id,entry)
      return 'session'
    }
  }
  remove(key:string,updated:number){
    const value=this.read(key)??this.memory.get(key)
    if(!value||value.updated!==updated)return false
    try{
      this.db?.removeItem(prefix+key)
      this.memory.delete(key)
      if(this.current?.id===key)this.preview()
      return true
    }catch{return false}
  }
}
export function shelf(library:Library){
  const all=library.list()
  if(!all.length)return '<p>Edits create a show in this browser. Export a file for a portable copy.</p>'
  return `<h3>Recent shows · ${all.length} / ${maximum}</h3>
    <div class="shelf">${all.map(e=>`<div class="savedRow">
    <button data-open="${e.id}" class="recent" ${e.id===library.active?'aria-current="true"':''}>
      <span class="strip">${e.show.clips.slice(0,6).map(c=>`<b style="background:linear-gradient(180deg,${c.color},${c.endColor})"></b>`).join('')}</span>
      <span class="details"><strong>${escape(e.show.title)}</strong><small>${e.show.bars} bars · ${e.show.bpm} BPM · ${new Date(e.updated).toLocaleDateString()}</small></span>
    </button>
    <button class="plain" data-remove="${e.id}" data-time="${e.updated}" aria-label="Remove ${escape(e.show.title)}">${icon('trash')}</button>
    </div>`).join('')}</div>`
}
