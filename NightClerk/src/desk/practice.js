import {codeOf,identify} from '../roster/identity.js';

// Pair a specific issued paper with a fixture that exercises its operation.
// Clock offsets, for example, are a different adjustment from clock rate.
const matches=[
  {family:'clock',paper:'Transfer worksheet',id:'offset',title:'Clock offset'},
  {family:'gate',paper:'Edge ledger',id:'gate',title:'Gate edges'},
  {family:'counter',paper:'Contact receipt',id:'counter',title:'Beat counter'},
  {family:'gain',paper:'Range card',id:'gain',title:'Gain stage'},
  {family:'coverage',paper:'Coverage register',id:'source',title:'Source path'},
  {family:'paper',paper:'Wheel ruler',id:'paper',title:'Paper transport'},
  {family:'ring',paper:'Raw memory tickets',id:'ring',title:'Frame drawer'}
];
export function practiceFor(slip) {
  return matches.find(m=>m.family===slip?.family && slip.checks.some(reading=>reading.exhibit?.title===m.paper)) ?? null;
}

export function practiceFragment(code,index,fixture) {
  return '#'+new URLSearchParams({night:code,slip:String(index+1),fixture}).toString();
}

/** The fragment is public navigation. Validate the local signed record again
 * on the desk, where its completion and its actual paper can be checked. */
export function readPractice(hash) {
  if(typeof hash!=='string' || !hash.startsWith('#') || hash.length>100) return null;
  const parts=new URLSearchParams(hash.slice(1));
  if(parts.size!==3) return null;
  const night=identify(parts.get('night'));
  const slot=parts.get('slip');
  const fixture=parts.get('fixture');
  if(!night || !/^[1-5]$/.test(slot??'') || !matches.some(m=>m.id===fixture)) return null;
  return {code:codeOf(night),index:Number(slot)-1,fixture};
}

export function signedPracticeIndex(context,shift,slips) {
  if(!context || !shift || shift.calls.length!==5 || codeOf(shift)!==context.code) return null;
  return practiceFor(slips[context.index])?.id===context.fixture?context.index:null;
}
