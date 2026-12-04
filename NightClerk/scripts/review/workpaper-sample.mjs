import {createHash} from 'node:crypto';
import {makeComparisonNight} from '../../src/comparison/comparison.js';
import {makeReliefNight} from '../../src/relief/relief.js';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

// Boundary proximity only determines which representative to draw from a stratum.
// The sealed answer is read back from the production browser at dawn.
function proximity(r) {
  const maxDiff=(left,right)=>Math.max(...left.map((n,i)=>Math.abs(n-right[i])));
  switch(r.kind) {
    case 'clock': return r.source==='local'?Math.abs(maxDiff(r.raw.map(t=>t-r.offset),r.hut)+r.error-r.limit):Infinity;
    case 'gate': return Math.min(Math.abs(maxDiff(r.edges,r.hut)-r.limit),
      r.outpost==='field'?Math.abs(maxDiff(r.returnEdges,r.hut)-r.fieldLimit):Infinity);
    case 'gain': return Math.min(...r.checks.map(t=>Math.abs(Math.abs(t.stored-t.meter*r.south)-r.limit)));
    case 'coverage': return r.wire==='field'?Math.min(Math.abs(r.windows[0][1]-r.hut[0]-r.error),Math.abs(r.hut[1]-r.windows[1][0]-r.error)):Infinity;
    case 'paper': return Math.min(...r.trials.map(t=>Math.abs(Math.abs(t.measured-t.want)-1)));
    case 'counter': return Math.min(...r.rounds.map(t=>Math.abs(t.input-t.stored-1)));
    case 'ring': return Math.min(...r.requests.map(t=>Math.abs(t-(r.newest-r.capacity+1))));
    default: throw Error('Unknown comparison instrument');
  }
}

export function workpaperSample(sample) {
  const selected=new Map();
  for(let i=0;i<96;i++) {
    const seed=parseInt(digest(sample+'/'+i).slice(0,8),16);
    for(const [prefix,generate] of [['C-',makeComparisonNight],['C2-',makeReliefNight]]) {
      for(const [slot,slip] of generate(seed).entries()) {
        if(prefix==='C2-' && !slip.relief) continue;
        const {family,expected}=slip;
        const stratum=family+'/'+expected;
        const rank=proximity(slip.comparison);
        const shuffle=digest(sample+'/'+prefix+'/'+seed+'/'+slot);
        const previous=selected.get(stratum);
        if(!previous || rank<previous.rank || (rank===previous.rank && shuffle<previous.shuffle))
          selected.set(stratum,{family,expected,prefix,seed,slot,rank,shuffle});
      }
    }
  }
  if(selected.size!==21) throw Error('Incomplete seven-by-three sample');
  return [...selected.values()].sort((a,b)=>a.shuffle.localeCompare(b.shuffle));
}
