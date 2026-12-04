import {codeOf} from '../roster/identity.js';
import {ORDERS} from '../core.js';
import {acceptsTransfer,parseTransfer,preservesSeals,transferText} from './file.js';

const format='night-clerk-logbook-v1';
export const LOGBOOK_NIGHTS=12,LOGBOOK_BYTES=128*1024;
const collectionError='Choose a Night Clerk logbook file containing 2 to 12 distinct nights.';
const sizeError='Choose a logbook file of 128 KiB or less.';

const conflict='The shelf and active desk have different histories. Save the active shift separately.';
const equivalent=(a,b)=>a && b && acceptsTransfer(a,b) && acceptsTransfer(b,a);
function exportActive(active,snapshot,base) {
  if(snapshot.calls.length>active.calls.length) {
    if(!preservesSeals(active,snapshot) || (!equivalent(active,base) && !acceptsTransfer(active,snapshot))) throw Error(conflict);
    return snapshot;
  }
  if(!preservesSeals(snapshot,active)) throw Error(conflict);
  if(!base || equivalent(snapshot,base) || equivalent(snapshot,active)) return active;
  if(equivalent(active,base) && snapshot.calls.length===active.calls.length) return snapshot;
  if(snapshot.calls.length<active.calls.length && acceptsTransfer(snapshot,active)) return active;
  throw Error(conflict);
}

function exportArchived(shift,pending) {
  if(!pending) return transferText(shift);
  const desired=structuredClone(pending.shift);
  if(desired.calls.length<5 && ORDERS.some(order=>order.id===pending.call)) desired.calls.push(pending.call);
  try {
    return transferText(exportActive(desired,shift,JSON.parse(pending.base)));
  } catch {
    throw Error('Open night '+codeOf(shift)+' in the logbook to reconcile its pending work before saving the private logbook.');
  }
}

/** Capture the current desk and the most recent available shelf records in a single turn.
 * @param {import('../types.js').Shift} active
 * @param {{shift:import('../types.js').Shift}[]} records
 * @param {{base?:import('../types.js').Shift,shared?:import('../types.js').Shift,pendingFor?:(shift:import('../types.js').Shift)=>object}} context
 */
export function logbookText(active,records,{base,shared,pendingFor}={}) {
  // The existing single-night projection removes local metadata and clones all
  // arrays by value. No mutable Shift or shelf timestamp enters the download.
  const activeCode=codeOf(active);
  const payloads=[JSON.parse(transferText(active))];
  const seen=new Set();
  let sameDesk=shared;
  for(const {shift} of records) {
    const code=codeOf(shift);
    if(seen.has(code)) throw Error('The local logbook has duplicate night codes.');
    seen.add(code);
    if(code===activeCode) {
      sameDesk??=shift;
    } else if(payloads.length<LOGBOOK_NIGHTS) {
      payloads.push(JSON.parse(exportArchived(shift,pendingFor?.(shift))));
    }
  }
  if(sameDesk) {
    const snapshot=parseTransfer(transferText(sameDesk));
    payloads[0]=JSON.parse(transferText(exportActive(active,snapshot,base)));
  }
  if(payloads.length<2) throw Error('At least two local nights are needed to save a logbook.');
  const text=JSON.stringify({format,shifts:payloads});
  if(new TextEncoder().encode(text).length>LOGBOOK_BYTES) throw Error(sizeError);
  return text;
}

/** A legacy file returns its single shift, a private logbook returns its complete validated list. */
export function readTransferFile(text) {
  if(typeof text!=='string' || text.length>LOGBOOK_BYTES || new TextEncoder().encode(text).length>LOGBOOK_BYTES) throw Error(sizeError);
  let incoming;
  try {incoming=JSON.parse(text);} catch { /* parseTransfer retains the original single-file error. */ }
  if(incoming?.format!==format) return {shift:parseTransfer(text)};
  if(Object.keys(incoming).length!==2 || !Array.isArray(incoming.shifts) ||
    incoming.shifts.length<2 || incoming.shifts.length>LOGBOOK_NIGHTS) throw Error(collectionError);
  let shifts;
  try {shifts=incoming.shifts.map(payload=>parseTransfer(JSON.stringify(payload)));}
  catch {throw Error(collectionError);}
  if(new Set(shifts.map(codeOf)).size!==shifts.length) throw Error(collectionError);
  return {shifts};
}
