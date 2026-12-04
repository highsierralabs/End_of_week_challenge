import {isValidMargins} from './margins/margin.js';
/** @typedef {import('./types.js').Call} Call */
/** @typedef {import('./types.js').Shift} Shift */
export const SHIFT_SIZE = 5;
/** Prefixes are part of the portable format. Old links and shelf keys depend on these values. */
export const EDITION_PREFIXES = Object.freeze({duty:'',comparison:'C-',relief:'C2-',extended:'D2-',changeover:'J-'});
export const SAVE_KEY = 'sable-ridge.night-clerk.v1';
export const ORDERS = Object.freeze([
  {id:'file', label:'File event', short:'File', rule:'A routine or local cause accounts for the signal. Enter it in the station log.'},
  {id:'watch', label:'Dawn watchlist', short:'Watchlist', rule:'Something remains unexplained, but independent support is missing. Leave it for the day crew.'},
  {id:'wake', label:'Wake scientist', short:'Wake', rule:'An unexplained event has independent support, or a verified ongoing fault threatens the rest of the night. Call the duty scientist.'}
]);
export function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ state >>> 15, state | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
export function newSeed() {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0];
}
/** @param {unknown} value @returns {value is import('./types.js').Edition} */
function isEdition(value) {
  return typeof value === 'string' && Object.hasOwn(EDITION_PREFIXES,value);
}
/** @returns {Shift} */
export function blankShift(seed, edition = 'duty') {
  const shift = /** @type {Shift} */ ({version:1, seed:seed >>> 0, calls:[], opened:Array.from({length:SHIFT_SIZE}, () => [])});
  if (edition !== 'duty' && isEdition(edition)) shift.edition = edition;
  return shift;
}
export function validSeed(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}
export function validShift(value) {
  return value?.version === 1 && validSeed(value.seed)
    && (value.edition === undefined || isEdition(value.edition))
    && Array.isArray(value.calls) && value.calls.length <= SHIFT_SIZE
    && value.calls.every(call => ORDERS.some(order => order.id === call))
    && Array.isArray(value.opened) && value.opened.length === SHIFT_SIZE
    && isValidMargins(value.margins,value.opened)
    && value.opened.every(ids => Array.isArray(ids) && ids.length <= 32
      && ids.every(id => typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id)));
}
/** @returns {Shift | null} */
export function readShift(storage) {
  try {
    const candidate = JSON.parse(storage.getItem(SAVE_KEY));
    return validShift(candidate) ? candidate : null;
  } catch { return null; }
}
export function writeShift(storage, shift) {
  try {
    if (!validShift(shift)) return false;
    storage.setItem(SAVE_KEY, JSON.stringify(shift));
    return true;
  } catch { return false; }
}
export function nightCode(seed, edition = 'duty') {
  const code = seed.toString(36).toUpperCase().padStart(7,'0');
  return (Object.hasOwn(EDITION_PREFIXES,edition)?EDITION_PREFIXES[edition]:'') + code;
}
