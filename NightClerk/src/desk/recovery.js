import {nightCode,validShift} from '../core.js';

const prefix='sable-ridge.pending.v1.';
const key=shift=>prefix+nightCode(shift.seed,shift.edition);
let serial=0;
export function openRecovery(session) {
  function read(shift) {
    try {
      const pending=JSON.parse(session.getItem(key(shift)));
      if(!validShift(pending?.shift) || key(pending.shift)!==key(shift)) return null;
      if(pending.shift.calls.length!==shift.calls.length || !shift.calls.every((v,i)=>v===pending.shift.calls[i])) return null;
      return pending;
    } catch {return null;}
  }
  function preserve(shift,marginEdited,call=null) {
    const stamp=Date.now().toString(36)+'-'+(++serial);
    try {
      const previous=read(shift);
      session.setItem(key(shift),JSON.stringify({shift,stamp,marginEdited:marginEdited || previous?.marginEdited || false,call:call ?? previous?.call ?? null}));
    } catch { /* A browser can also deny session storage. */ }
    return stamp;
  }
  function acknowledge(shift,stamp) {
    try {
      const pending=JSON.parse(session.getItem(key(shift)));
      if(pending?.stamp===stamp) session.removeItem(key(shift));
    } catch { /* The durable record is authoritative after a completed transaction. */ }
  }
  function forget(shift) {
    try {session.removeItem(key(shift));} catch { /* Session storage can be inaccessible. */ }
  }
  return {read,preserve,acknowledge,forget};
}
