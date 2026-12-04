import {blankShift,nightCode, ORDERS, SHIFT_SIZE, validShift} from '../core.js';
import {withDatabaseGuard} from './idb-guard.js';
import {acceptsTransfer} from '../transfer/file.js';

/** @typedef {import('../types.js').Shift} Shift */
/** @typedef {{note:string,cited:string[]}} Margin */
/** @typedef {{status:'saved'|'signed'|'adopted'|'conflict',shift:Shift,durable:boolean}} Result */

const emptyMargin = () => ({note:'',cited:[]});
const keyOf = shift => nightCode(shift.seed,shift.edition);
const clone = value => structuredClone(value);

function browserLocks() {
  try { return globalThis.navigator?.locks ?? null; }
  catch { return null; }
}

function browserDatabase() {
  try { return globalThis.indexedDB ?? null; }
  catch { return null; }
}

// Compare the clerk's change against the last local version. A citation edit
// in one tab must not delete text another tab has just added to the margin.
function composeMargin(current, before, after, opened) {
  if (!before) return {note:after.note,cited:after.cited.filter(id=>opened.includes(id))};
  const selected=new Set(current.cited);
  for (const id of before.cited) if (!after.cited.includes(id)) selected.delete(id);
  for (const id of after.cited) if (!before.cited.includes(id)) selected.add(id);
  return {
    note:before.note===after.note ? current.note : after.note,
    cited:[...selected].filter(id=>opened.includes(id))
  };
}

function sameDutyPrefix(a,b) {
  return a.calls.length===b.calls.length && a.calls.every((call,i)=>call===b.calls[i]);
}

/**
 * readLatest and write are synchronous inside the acquired guard. A working
 * IndexedDB guard also coordinates desks where Web Locks are unavailable.
 * A false write or inaccessible storage keeps that night in private memory.
 * Explicit locks:null with no database option requests isolated mode.
 * @param {{readLatest:(seed:number,edition:import('../types.js').Edition)=>Shift|null,
 *          write:(shift:Shift,activate?:boolean)=>boolean, locks?:Pick<LockManager,'request'>|null,
 *          database?:IDBFactory|null}} io
 */
export function createCoordinator(io) {
  const {readLatest,write,locks=browserLocks()}=io;
  const database=io.database===undefined
    ? (io.locks===null ? null : browserDatabase()) : io.database;
  /** @type {Map<string, Shift>} */
  const isolated = new Map();
  // A guarded write that hit quota may be retried only after comparing with
  // the exact shared shift from which the private branch started.
  const retryBases=new Map();
  const pendingByNight = new Map();
  // No tab IDs, revision timestamps or lock leases need to survive on disk.
  const localMargins = new WeakMap();

  function validLatest(local, latest) {
    return validShift(latest) && keyOf(latest)===keyOf(local);
  }
  function shared(local) {
    const latest=readLatest(local.seed,local.edition || 'duty');
    return validLatest(local,latest)?latest:blankShift(local.seed,local.edition);
  }
  function recoveryBase(local) {
    try {return retryBases.get(keyOf(local)) ?? JSON.stringify(shared(local));}
    catch {return null;}
  }

  function read(local) {
    const key=keyOf(local);
    const privateShift=isolated.get(key);
    if (privateShift) {
      if(retryBases.has(key)) {
        try {
          const latest=readLatest(local.seed,local.edition || 'duty');
          if(!validLatest(local,latest)) return {shift:privateShift,durable:false};
          if(JSON.stringify(latest)!==retryBases.get(key)){
            isolated.delete(key);
            retryBases.delete(key);
            return {shift:latest,durable:true,superseded:true};
          }
        } catch { /* Keep the private desk while its base cannot be checked. */ }
      }
      return {shift:privateShift,durable:false};
    }
    try {
      const latest=readLatest(local.seed, local.edition || 'duty');
      if (validLatest(local, latest)) return {shift:latest,durable:true};
    } catch {
      isolated.set(key,clone(local));
      return {shift:local,durable:false};
    }
    return {shift:local,durable:false};
  }

  function remember(shift) {
    const index=shift.calls.length;
    localMargins.set(shift,{index,margin:clone(shift.margins?.[index] || emptyMargin())});
    return shift;
  }

  function peek(local) {
    if (!validShift(local)) throw new TypeError('Invalid local shift');
    return remember(clone(read(local).shift));
  }

  function save(result,activate=false) {
    const key=keyOf(result);
    let durable=false;
    if (!isolated.has(key) || retryBases.has(key)) {
      try {
        const before=JSON.stringify(shared(result));
        if(!retryBases.has(key) || retryBases.get(key)===before){
          durable=write(clone(result),activate)===true;
          if(!durable) retryBases.set(key,before);
        }
      }
      catch { /* A visit can continue after storage becomes read-only. */ }
    }
    if (!durable) isolated.set(key,clone(result));
    else {isolated.delete(key);retryBases.delete(key);}
    return durable;
  }

  async function transact(local,index,marginEdited,call,onSaved=null) {
    if (!validShift(local)) throw new TypeError('Invalid local shift');
    if (!Number.isInteger(index) || index<0 || index>SHIFT_SIZE) throw new RangeError('Invalid slip index');
    const key=keyOf(local);
    // Capture intent before a pending lock can yield to typing or a desk switch.
    const submitted=clone(local);
    const previous=localMargins.get(local);
    remember(local);
    const edited=marginEdited && submitted.margins?.[index];
    const before=previous?.index===index ? previous.margin : null;
    return guarded(submitted,()=>{
      const latest=read(submitted);
      const result=clone(latest.shift);
      const atIndex=index===submitted.calls.length && index===result.calls.length;
      const currentNote=result.margins?.[index]?.note??'';
      const competingNotes=edited && before && edited.note!==before.note && currentNote!==before.note && edited.note!==currentNote;
      if (latest.superseded || !atIndex || !sameDutyPrefix(submitted,result) || competingNotes || (call && index===SHIFT_SIZE)) {
        return {status:'adopted',shift:remember(result),durable:latest.durable && !isolated.has(key)};
      }
      if (index < SHIFT_SIZE) {
        // The saved copy owns every sealed slot. Only the unsigned slot can merge.
        result.opened[index]=[...new Set([...result.opened[index],...submitted.opened[index]])].slice(0,32);
        if (edited) {
          result.margins ??= Array.from({length:SHIFT_SIZE},emptyMargin);
          result.margins[index]=composeMargin(result.margins[index],before,edited,result.opened[index]);
        }
        if (call) result.calls.push(call);
      }
      const durable=save(result);
      if(durable) onSaved?.(result,submitted);
      return {status:call?'signed':'saved',shift:remember(result),durable};
    });
  }

  /** @param {Shift} submitted @param {() => Result} operation */
  async function guarded(submitted,operation) {
    const key=keyOf(submitted);
    let entered=false;
    function underLock() {entered=true;return operation();}
    async function databaseOrFallback(nativeLockHeld) {
      if (database) {
        try { return await withDatabaseGuard(database,underLock); }
        catch(error) { if(entered) throw error; }
      }
      if (nativeLockHeld) return underLock();
      if (!isolated.has(key)) isolated.set(key,clone(read(submitted).shift));
      retryBases.delete(key); // No cross-tab guard: keep this desk private.
      return underLock();
    }
    async function acquire() {
      if (isolated.has(key) && !retryBases.has(key)) return underLock();
      if (locks) {
        try {
          // Use the same database guard as an IndexedDB-only sibling when both
          // facilities are available. Always acquire them in this order.
          return await locks.request('sable-ridge.night-clerk.seal.'+key,()=>databaseOrFallback(true));
        } catch(error) { if(entered) throw error; }
      }
      return databaseOrFallback(false);
    }
    // Keep this tab's typing, reads and signature in submission order while
    // another tab's lock request or IndexedDB open is still pending.
    const previousWrite=pendingByNight.get(key);
    const pending=previousWrite ? previousWrite.then(acquire,acquire) : acquire();
    pendingByNight.set(key,pending);
    try { return await pending; }
    finally { if(pendingByNight.get(key)===pending) pendingByNight.delete(key); }
  }

  return {
    peek,
    recoveryBase,
    rememberDraft:remember,
    /** Recover completed private signatures from this tab's journal, without
     * replacing any sealed evidence or a sibling's competing draft. */
    restorePrefix(local,incoming,base) {
      return guarded(local,()=>{
        const latest=read(local);
        const prefix=clone(latest.shift);
        let starting=null;
        try {starting=JSON.parse(base);} catch { /* Older journals have no shared base. */ }
        const slot=prefix.calls.length;
        const note=shift=>shift.margins?.[slot]?.note??'';
        if(validLatest(local,starting) && sameDutyPrefix(prefix,starting)
          && note(prefix)!==note(starting) && note(prefix)!==note(incoming)) {
          return {shift:remember(latest.shift),status:'adopted',durable:latest.durable};
        }
        if(base===JSON.stringify(prefix) && prefix.calls.length<SHIFT_SIZE) {
          prefix.opened[slot]=[];
          if(prefix.margins) prefix.margins[slot]=emptyMargin();
        }
        if(!acceptsTransfer(prefix,incoming)) return {shift:remember(latest.shift),status:'adopted',durable:latest.durable};
        const restored=clone(incoming);
        return {shift:remember(restored),status:'saved',durable:save(restored)};
      });
    },
    /** Release an evicted private shift after any already submitted writes finish. */
    forget(shift,stillEvicted) {
      const key=keyOf(shift);
      function whenIdle() {
        const pending=pendingByNight.get(key);
        if(pending) {pending.then(whenIdle,whenIdle);return;}
        if(stillEvicted()) {isolated.delete(key);retryBases.delete(key);}
      }
      queueMicrotask(whenIdle);
    },
    /** Select the authoritative saved version under its normal signature guard. */
    activate(local) {
      if(!validShift(local)) throw new TypeError('Invalid local shift');
      const requested=clone(local);
      return guarded(requested,()=>{
        const shift=clone(read(requested).shift);
        return {status:'saved',shift:remember(shift),durable:save(shift,true)};
      });
    },
    /** @param {Shift} local @param {Shift} incoming */
    importShift(local,incoming,{activate=false}={}) {
      const current=clone(local), file=clone(incoming);
      return guarded(current,()=>{
        const latest=read(current);
        if(!acceptsTransfer(current,file) || !acceptsTransfer(latest.shift,file)) {
          return {status:'conflict',shift:remember(clone(latest.shift)),durable:latest.durable};
        }
        // Mutual compatibility means the same complete history and current draft.
        if(acceptsTransfer(file,latest.shift)) {
          return {status:'saved',shift:remember(clone(latest.shift)),durable:activate?save(latest.shift,true):latest.durable};
        }
        return {status:'saved',shift:remember(file),durable:save(file,activate)};
      });
    },
    /** @param {Shift} shift @param {number} index @param {{marginEdited?:boolean,onSaved?:(result:Shift,submitted:Shift)=>void}} options */
    draft(shift,index,options={}) { return transact(shift,index,options.marginEdited===true,null,options.onSaved); },
    /** @param {Shift} shift @param {number} index @param {import('../types.js').Call} call */
    sign(shift,index,call) {
      if (!ORDERS.some(order=>order.id===call)) throw new RangeError('Unknown duty call');
      return transact(shift,index,false,call);
    }
  };
}
