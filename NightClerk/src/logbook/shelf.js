import { nightCode, validSeed, validShift } from '../core.js';

const PREFIX = 'sable-ridge.night-clerk.shelf.v1.';
const MAX_ENTRIES = 12;
export function readCode(value) {
  if (typeof value !== 'string' || !/^[0-9A-Z]{7}$/i.test(value)) return null;
  const seed = parseInt(value, 36);
  return validSeed(seed) && nightCode(seed) === value.toUpperCase() ? seed : null;
}
export function linkForNight(base, seed) {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  url.searchParams.set('night', nightCode(seed));
  return url.href;
}

function validRecord(value) {
  return (
    validShift(value?.shift) &&
    typeof value.updated === 'string' &&
    Number.isFinite(Date.parse(value.updated))
  );
}
export function openShelf(storage) {
  const transient = new Map();
  function scan() {
    const combined = new Map(transient);
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(PREFIX)) continue;
        try {
          const record = JSON.parse(storage.getItem(key));
          if (!validRecord(record) || key !== PREFIX + nightCode(record.shift.seed)) continue;
          const other = combined.get(record.shift.seed);
          if (!other || other.updated < record.updated) combined.set(record.shift.seed, record);
        } catch {
          /* One bad page cannot spoil the rest of the log. */
        }
      }
    } catch {
      /* Continue with the session's paper copies. */
    }
    return [...combined.values()].sort((a, b) => b.updated.localeCompare(a.updated));
  }
  function keep(shift) {
    if (!validShift(shift)) return false;
    const list = scan();
    const prior = list.find((r) => r.shift.seed === shift.seed);
    if (prior && JSON.stringify(prior.shift) === JSON.stringify(shift)) return true;
    const nextTime = Math.max(Date.now(), list.length ? Date.parse(list[0].updated) + 1 : 0);
    const record = { shift: structuredClone(shift), updated: new Date(nextTime).toISOString() };
    transient.set(shift.seed, record);
    let durable = false;
    try {
      storage.setItem(PREFIX + nightCode(shift.seed), JSON.stringify(record));
      durable = true;
    } catch {
      /* Still present until the tab closes. */
    }
    const retained = [record, ...list.filter((r) => r.shift.seed !== shift.seed)];
    for (const old of retained.slice(MAX_ENTRIES)) {
      transient.delete(old.shift.seed);
      try {
        storage.removeItem(PREFIX + nightCode(old.shift.seed));
      } catch {
        /* Storage can be read-only. */
      }
    }
    return durable;
  }
  return {
    keep,
    list: () => scan().slice(0, MAX_ENTRIES),
    find: (seed) => scan().find((r) => r.shift.seed === seed)?.shift ?? null,
  };
}
