import {ORDERS,SHIFT_SIZE} from '../core.js';
import {codeOf} from '../roster/identity.js';
import {replyFor} from '../roster/dispatch.js';

// The shelf supplies one validated record per public night code, newest first.
// Derive crew evidence only when a visitor opens the completed-night comparison.
export function prepareDebrief(records,drawSlips) {
  const complete=records.filter(({shift})=>shift.calls.length===SHIFT_SIZE);
  if(complete.length<2) return null;
  return {nightCount:complete.length,readCells(){
    const cells=Object.fromEntries(ORDERS.map(clerk=>[clerk.id,
      Object.fromEntries(ORDERS.map(crew=>[crew.id,[]]))]));
    for(const {shift,updated} of complete) {
      const code=codeOf(shift);
      const slips=drawSlips(shift);
      for(let i=slips.length-1;i>=0;i--) {
        const slip=slips[i],call=shift.calls[i];
        cells[call][slip.expected].push({code,number:i+1,updated,time:slip.time,title:slip.title,
          evidence:slip.decisive,reply:replyFor(slip,call)});
      }
    }
    return cells;
  }};
}
