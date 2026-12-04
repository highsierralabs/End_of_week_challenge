import {EDITION_PREFIXES,nightCode,validSeed} from '../core.js';

export function identify(value) {
  if(typeof value!=='string') return null;
  const match=/^([0-9A-Z]+-)?([0-9A-Z]{7})$/i.exec(value);
  if(!match) return null;
  const prefix=match[1]?.toUpperCase() ?? '';
  const edition=Object.keys(EDITION_PREFIXES).find(key=>EDITION_PREFIXES[key]===prefix);
  if(!edition) return null;
  const seed=parseInt(match[2],36);
  return validSeed(seed) && nightCode(seed,edition)===value.toUpperCase()?{seed,edition}:null;
}
export function codeOf(shift) {return nightCode(shift.seed, shift.edition);}
export function sameNight(a,b) {return a && b && codeOf(a)===codeOf(b);}

export function dailyPosting(date=new Date()) {
  const day=date.toISOString().slice(0,10);
  let hash=2166136261;
  for(const char of 'Sable Ridge/'+day) hash=Math.imul(hash^char.charCodeAt(0),16777619);
  return {day, seed:hash>>>0,edition:'duty'};
}
