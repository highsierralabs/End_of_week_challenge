import {blankShift,validShift} from '../core.js';
import {codeOf,identify,sameNight} from '../roster/identity.js';

const format='night-clerk-transfer-v1';
export const FILE_LIMIT=16384;
const readings=['outpost','clock','service','health'];
const empty={note:'',cited:[]};
const margin=(shift,i)=>shift.margins?.[i]??empty;
const sameIds=(a,b)=>a.length===b.length && a.every(id=>b.includes(id));
const hasWork=(shift,i)=>shift.opened[i].length || margin(shift,i).note.length || margin(shift,i).cited.length;
const onlyKeys=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(k=>keys.includes(k));

function portable(shift) {
  return validShift(shift) && shift.opened.every((ids,i)=>ids.every(id=>readings.includes(id))
    && new Set(ids).size===ids.length && (i<=shift.calls.length || !hasWork(shift,i)));
}

export function transferText(shift) {
  if(!portable(shift)) throw new Error('This shift cannot be transferred.');
  const file={format,night:codeOf(shift),calls:shift.calls,opened:shift.opened};
  if(shift.margins) file.margins=shift.margins.map(({note,cited})=>({note,cited}));
  return JSON.stringify(file);
}

export function parseTransfer(text) {
  if(typeof text!=='string' || text.length>FILE_LIMIT || new TextEncoder().encode(text).length>FILE_LIMIT)
    throw new Error('Choose a shift file of 16 KiB or less.');
  let file;
  try {file=JSON.parse(text);} catch { /* Use the same message for an invalid document or schema. */ }
  const invalid='Choose a Night Clerk shift file saved from the logbook.';
  if(!onlyKeys(file,['format','night','calls','opened','margins']) || file.format!==format) throw new Error(invalid);
  const id=identify(file.night);
  if(!id || (file.margins!==undefined && (!Array.isArray(file.margins)
    || !file.margins.every(m=>onlyKeys(m,['note','cited']))))) throw new Error(invalid);
  const shift=blankShift(id.seed,id.edition);
  shift.calls=file.calls;
  shift.opened=file.opened;
  if(file.margins!==undefined) shift.margins=file.margins;
  if(!portable(shift)) throw new Error(invalid);
  return shift;
}

function sameSlot(a,b,i) {
  return sameIds(a.opened[i],b.opened[i]) && margin(a,i).note===margin(b,i).note
    && sameIds(margin(a,i).cited,margin(b,i).cited);
}

/** Both inputs are validated transfers. A sealed call includes its exact margin and readings. */
export function preservesSeals(older,newer) {
  return older.calls.length<=newer.calls.length && older.calls.every((call,i)=>
    call===newer.calls[i] && sameSlot(older,newer,i));
}

/** A file may extend a matching sealed prefix. Preserve an existing draft in full. */
export function acceptsTransfer(local,incoming) {
  if(!portable(local) || !portable(incoming) || !sameNight(local,incoming) || !preservesSeals(local,incoming)) return false;
  const slot=local.calls.length;
  return slot===5 || !hasWork(local,slot) || sameSlot(local,incoming,slot);
}
