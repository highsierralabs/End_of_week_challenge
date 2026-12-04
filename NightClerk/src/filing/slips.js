import {ORDERS} from '../core.js';
import {codeOf} from '../roster/identity.js';

function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
}

/** Only already-signed fields enter the search index. Edition and seed form one shelf identity. */
export function signedEntries(records, drawSlips) {
  const entries=[];
  for (const {shift} of records) {
    if (!shift.calls.length) continue;
    const code=codeOf(shift);
    const slips=drawSlips(shift);
    for (let index=shift.calls.length-1;index>=0;index--) {
      const slip=slips[index];
      const call=ORDERS.find(order=>order.id===shift.calls[index]).label;
      const margin=shift.margins?.[index];
      const note=margin?.note??'';
      const opened=slip.checks.filter(reading=>shift.opened[index].includes(reading.id))
        .map(reading=>({name:reading.label,cited:margin?.cited.includes(reading.id)??false}));
      const searchText=normalize([code,slip.title,slip.time,call,note,...opened.map(item=>item.name)].join(' '));
      entries.push({code,number:index+1,time:slip.time,title:slip.title,call,note,opened,searchText});
    }
  }
  return entries;
}

export function findSigned(entries, query) {
  const words=normalize(query.trim()).split(/\s+/).filter(Boolean);
  return entries.filter(entry=>words.every(word=>entry.searchText.includes(word)));
}
