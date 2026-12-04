import {codeOf} from '../roster/identity.js';
import {acceptsTransfer,parseTransfer,preservesSeals,transferText} from './file.js';

const format='night-clerk-logbook-v1';
export const LOGBOOK_NIGHTS=12,LOGBOOK_BYTES=128*1024;
const collectionError='Choose a Night Clerk logbook file containing 2 to 12 distinct nights.';
const sizeError='Choose a logbook file of 128 KiB or less.';

/** Capture the current desk and the most recent available shelf records in a single turn. */
export function logbookText(active,records) {
  // The existing single-night projection removes local metadata and clones all
  // arrays by value. No mutable Shift or shelf timestamp enters the download.
  const activeCode=codeOf(active);
  const payloads=[JSON.parse(transferText(active))];
  const seen=new Set();
  for(const {shift} of records) {
    const code=codeOf(shift);
    if(seen.has(code)) throw Error('The local logbook has duplicate night codes.');
    seen.add(code);
    if(code===activeCode) {
      const snapshot=parseTransfer(transferText(shift));
      // A newer sealed copy is safe only if it preserves the entire active
      // draft. If the seals diverge, neither branch can represent both desks.
      if(snapshot.calls.length>active.calls.length) {
        if(!acceptsTransfer(active,snapshot)) throw Error('The shelf and active desk have different histories. Save the active shift separately.');
        payloads[0]=JSON.parse(transferText(snapshot));
      } else if(!preservesSeals(snapshot,active)) {
        throw Error('The shelf and active desk have different histories. Save the active shift separately.');
      }
    } else if(payloads.length<LOGBOOK_NIGHTS) {
      payloads.push(JSON.parse(transferText(shift)));
    }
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
