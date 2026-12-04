import {blankShift,readShift,writeShift} from '../core.js';
import {sameNight} from '../roster/identity.js';

export function selectedShift(storage,shelf) {
  const pointer=readShift(storage);
  if(!pointer) return null;
  return shelf.stored(pointer.seed,pointer.edition) ?? pointer;
}

/** The caller has already stored the complete shift on the shelf. If a
 * second full copy exceeds quota, an older desk can still read this identity. */
export function selectArchived(storage,shift,previous) {
  if(writeShift(storage,shift) || sameNight(previous,shift)) return true;
  return writeShift(storage,blankShift(shift.seed,shift.edition));
}
