import {dutyStoryKeys} from '../cases.js';
import {extendedStoryKeys} from '../extra-duty/extra-duty.js';
import {newSeed,SHIFT_SIZE,validSeed} from '../core.js';

const candidateLimit=24;
const rememberedNights=6;
const keysFor={duty:dutyStoryKeys,extended:extendedStoryKeys};

/**
 * Draw a fresh ordinary posting. Shelf entries arrive newest first. Only the
 * seed and number of issued slips are needed; pending work does not count.
 * @param {Array<{shift:{edition?:string,seed:number,calls:unknown[]}}>|null} history
 * @param {()=>number} drawSeed
 * @param {'duty'|'extended'} edition
 */
export function pickFreshDuty(history=[],drawSeed=newSeed,edition='duty') {
  const occupied=new Set();
  const historyCodes=new Set();
  const penalty=new Map();
  let nights=0;
  for(const entry of history ?? []) {
    const shift=entry?.shift;
    const previousEdition=shift?.edition??'duty';
    if(!shift || !validSeed(shift.seed) || !Object.hasOwn(keysFor,previousEdition)) continue;
    const identity=previousEdition+'-'+shift.seed;
    if(historyCodes.has(identity)) continue;
    historyCodes.add(identity);
    if(previousEdition===edition) occupied.add(shift.seed);
    if(nights===rememberedNights) continue;
    const seen=Math.min(SHIFT_SIZE,shift.calls.length+1);
    // Six is one more than the slip count: one repeat from a newer night
    // outweighs every possible repeat from earlier nights combined.
    const cost=(SHIFT_SIZE+1)**(rememberedNights-1-nights);
    for(const key of keysFor[previousEdition](shift.seed).slice(0,seen)) {
      if(!penalty.has(key)) penalty.set(key,cost);
    }
    nights++;
  }

  const tried=new Set();
  let last=0,best=0,bestScore=Infinity;
  for(let i=0;i<candidateLimit;i++){
    last=drawSeed();
    if(!validSeed(last)) throw new RangeError('Candidate seeds must be unsigned 32-bit integers.');
    if(occupied.has(last) || tried.has(last)) continue;
    if(!nights) return last;
    tried.add(last);
    const score=keysFor[edition](last).reduce((sum,key)=>sum+(penalty.get(key)??0),0);
    if(score===0) return last;
    if(score<bestScore){best=last;bestScore=score;}
  }
  if(bestScore<Infinity) return best;
  // Even a constant random source must produce an unarchived posting. At
  // most the number of occupied seeds can precede the first free neighbor.
  let next=(last+1)>>>0;
  while(occupied.has(next)) next=(next+1)>>>0;
  return next;
}
