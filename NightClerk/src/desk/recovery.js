import {nightCode,validShift} from '../core.js';
import {acceptsTransfer,preservesSeals} from '../transfer/file.js';

const prefix='sable-ridge.pending.v1.';
const key=shift=>prefix+nightCode(shift.seed,shift.edition);
let serial=0;
export function openRecovery(session) {
  function read(shift) {
    try {
      const pending=JSON.parse(session.getItem(key(shift)));
      if(!validShift(pending?.shift) || key(pending.shift)!==key(shift)) return null;
      if(!shift.calls.every((v,i)=>v===pending.shift.calls[i])) return null;
      return pending;
    } catch {return null;}
  }
  function preserve(shift,marginEdited,call=null,base=null) {
    const stamp=Date.now().toString(36)+'-'+(++serial);
    try {
      const candidate=read(shift);
      const previous=candidate?.shift.calls.length===shift.calls.length?candidate:null;
      session.setItem(key(shift),JSON.stringify({shift,stamp,base:previous?.base??base,marginEdited:marginEdited || previous?.marginEdited || false,call:call ?? previous?.call ?? null}));
    } catch { /* A browser can also deny session storage. */ }
    return stamp;
  }
  function acknowledge(shift,stamp,submitted=null) {
    try {
      const pending=JSON.parse(session.getItem(key(shift)));
      if(pending?.stamp===stamp) session.removeItem(key(shift));
      else if(submitted && validShift(pending?.shift) && key(pending.shift)===key(shift)
          && pending.shift.calls.length===shift.calls.length && preservesSeals(shift,pending.shift)
          && acceptsTransfer(submitted,shift) && acceptsTransfer(shift,submitted)) {
        // A later input is already queued. This guarded save committed the
        // exact draft the clerk submitted, so that later input can safely
        // recognize its own predecessor if the page reloads between writes.
        pending.base=JSON.stringify(shift);
        session.setItem(key(shift),JSON.stringify(pending));
      }
    } catch { /* The durable record is authoritative after a completed transaction. */ }
  }
  function forget(shift) {
    try {session.removeItem(key(shift));} catch { /* Session storage can be inaccessible. */ }
  }
  return {read,preserve,acknowledge,forget};
}
