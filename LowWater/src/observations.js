import { STOPS } from './contracts.js';
import { plates } from './story.js';
import { paintDetail } from './details.js';

const catalog = STOPS.flatMap(stop => plates[stop].details.map((detail,index) => ({
  stop,index,id:stop+'-'+index,title:detail[0],text:detail[1],
})));
const prefix = 'low-water.obs.v1.';

export function createObservations(storage, now = Date.now) {
  if (storage === undefined) { try { storage=window.localStorage; } catch { storage=null; } }
  const memory = new Map();
  function time(id) {
    if (!memory.has(id)) {
      try {
        const saved=storage?.getItem(prefix+id);
        if (saved && /^\d{1,15}$/.test(saved)) memory.set(id,Number(saved));
      } catch { /* Continue reading the in-memory notebook. */ }
    }
    return memory.get(id);
  }
  return {
    has(stop,index) { return time(stop+'-'+index) !== undefined; },
    record(stop,index) {
      const item=catalog.find(entry=>entry.stop===stop && entry.index===index);
      if (!item || time(item.id)!==undefined) return;
      const opened=now();
      memory.set(item.id,opened);
      try { storage?.setItem(prefix+item.id,String(opened)); } catch { /* Keep the note for this visit. */ }
    },
    list() {
      return catalog.filter(item=>time(item.id)!==undefined)
        .sort((a,b)=>time(a.id)-time(b.id));
    },
  };
}

export function appendObservations(host, notes) {
  if (!notes.length) return;
  const folder=document.createElement('details'), label=document.createElement('summary');
  folder.className='observations';
  label.textContent=notes.length===1 ? 'One field note' : notes.length+' field notes';
  folder.append(label);
  folder.addEventListener('toggle',()=>{
    if (!folder.open || folder.children.length > 1) return;
    for (const item of notes) {
      const article=document.createElement('article'), name=document.createElement('h3'), body=document.createElement('p');
      const place=document.createElement('small'), art=document.createElement('canvas');
      place.textContent=plates[item.stop].label; name.textContent=item.title; body.textContent=item.text;
      art.width=480;art.height=180;art.setAttribute('aria-hidden','true');
      paintDetail(art.getContext('2d'),art.width,art.height,item.stop,item.index);
      article.append(place,name,art,body); folder.append(article);
    }
  });
  host.append(folder);
}
