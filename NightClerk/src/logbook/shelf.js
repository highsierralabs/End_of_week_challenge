import { nightCode,validShift } from '../core.js';
import {codeOf,identify,sameNight} from '../roster/identity.js';

const PREFIX = 'sable-ridge.night-clerk.shelf.v1.';
const MAX_ENTRIES = 12;
export function readCode(value) {
  const id=identify(value);
  return id?.edition==='duty'?id.seed:null;
}
export function linkForNight(base, seed, edition='duty') {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('night', nightCode(seed,edition));
  return url.href;
}

function validRecord(value) {
  return (
    validShift(value?.shift) &&
    typeof value.updated === 'string' &&
    Number.isFinite(Date.parse(value.updated))
  );
}
export function openShelf(storage,onEvict=(_shift)=>{}) {
  const transient = new Map();
  function stored(seed,edition='duty') {
    const code=nightCode(seed,edition);
    try {
      const record=JSON.parse(storage.getItem(PREFIX+code));
      return validRecord(record) && codeOf(record.shift)===code ? record.shift : null;
    } catch {return null;}
  }
  function scan() {
    const combined = new Map(transient);
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        try {
          const record = JSON.parse(storage.getItem(key));
          if (!validRecord(record) || key !== PREFIX + codeOf(record.shift)) continue;
          const other = combined.get(codeOf(record.shift));
          if (!other || other.updated < record.updated) combined.set(codeOf(record.shift), record);
        } catch {
          /* One bad page cannot spoil the rest of the log. */
        }
      }
    } catch {
      /* Continue with the session's paper copies. */
    }
    return [...combined.values()].sort((a, b) => b.updated.localeCompare(a.updated));
  }
  function keep(shift, {memoryOnly=false}={}) {
    if (!validShift(shift)) return false;
    const list = scan();
    const prior = list.find((r) => sameNight(r.shift,shift));
    if (prior && JSON.stringify(prior.shift) === JSON.stringify(shift)) {
      if (memoryOnly) return false;
      if(JSON.stringify(stored(shift.seed,shift.edition))===JSON.stringify(shift)) return true;
    }
    const nextTime = Math.max(Date.now(), list.length ? Date.parse(list[0].updated) + 1 : 0);
    const record = { shift: structuredClone(shift), updated: new Date(nextTime).toISOString() };
    transient.set(codeOf(shift), record);
    let durable = false;
    try {
      if (!memoryOnly) {storage.setItem(PREFIX + codeOf(shift), JSON.stringify(record)); durable = true;}
    } catch {
      /* Still present until the tab closes. */
    }
    const retained = [record, ...list.filter((r) => !sameNight(r.shift,shift))];
    for (const old of retained.slice(MAX_ENTRIES)) {
      transient.delete(codeOf(old.shift));
      try {
        if(durable) storage.removeItem(PREFIX + codeOf(old.shift));
      } catch {
        /* Storage can be read-only. */
      }
      onEvict(old.shift);
    }
    return durable;
  }
  return {
    keep,
    stored,
    list: () => scan().slice(0, MAX_ENTRIES),
    find: (seed,edition='duty') => scan().find((r) => codeOf(r.shift) === nightCode(seed,edition))?.shift ?? null,
  };
}
