import {makeComparisonNight} from '../comparison/comparison.js';
import {durationMs} from '../comparison/model.js';
import {randomSource,validSeed} from '../core.js';
import {paperIncident,issuePaper} from './paper.js';
import {ringIncident,issueRing} from './ring.js';
import {integer} from './record.js';

export function makeReliefNight(seed) {
  if(!validSeed(seed)) throw new RangeError('Relief shifts require an unsigned 32-bit seed.');
  const base=makeComparisonNight(seed);
  const random=randomSource((seed^0x83f6502d)>>>0);
  const paperSlot=integer(random,0,4);
  const next=integer(random,0,3);
  const ringSlot=next>=paperSlot?next+1:next;
  return base.map((slip,i)=>{
    if(i!==paperSlot && i!==ringSlot) return slip;
    const paper=i===paperSlot;
    const record=paper?paperIncident(random):ringIncident(random);
    const issued=paper?issuePaper(record):issueRing(record);
    // Keep the original slot's shift time and the receipt for its tested drawer.
    const health=issued.checks.find(check=>check.id==='health');
    health.exhibit.receipt=slip.checks.find(check=>check.id==='health').exhibit.receipt;
    return {...issued,id:slip.id,storyKey:'relief-'+record.kind,family:record.kind,time:slip.time,durationMs,comparison:record,relief:true};
  });
}

const paperReplies={
  file:{
    file:'I clipped the wheel ruler to the feed card in the morning file.',
    watch:'I recalculated both lengths at dawn and closed your watch entry against the capstan card.',
    wake:'I answered your page and checked the change punch with the bench. The card accounted for both advances.'
  },
  watch:{
    file:'I reopened the routine slip at dawn and kept the wheel ruler for another transport check.',
    watch:'Your watch slip brought the two timed spans onto my bench for the morning feed check.',
    wake:'I took the night call, kept the three ruler marks together and left the capstan for a measured morning repeat.'
  },
  wake:{
    file:'I found the two fresh misses in routine filing and flagged this capstan interval for the repair bench.',
    watch:'The two failed fresh pulls put the capstan onto the bench when your watch slip arrived at dawn.',
    wake:'Your page reached me during the shift. I tagged the chart interval and put the two independent ruler checks on the repair ticket.'
  }
};
const ringReplies={
  file:{
    file:'I entered your ticket under ordinary slot reuse and filed the freeze counter with the raw pulls.',
    watch:'Your watch slip led me through the frozen lap at dawn. The slot ledger closed the case as an ordinary wrap.',
    wake:'I took the call and reconstructed the occupied slots with the night desk. The freeze card accounted for the tickets.'
  },
  watch:{
    file:'The morning archive check brought your routine slip back out. I kept the freeze counter and requested another addressed read.',
    watch:'I took your watch slip to the ring bench at dawn and asked the technician to repeat the recorded slot sequence.',
    wake:'I answered during the shift and preserved the pull tickets. The open comparison went onto the day bench.'
  },
  wake:{
    file:'I found both failed immediate reads when I opened the routine file and tagged this ring interval for review.',
    watch:'I took the two fresh-write misses from the morning watch shelf to the ring repair bench.',
    wake:'Your page brought me to the readback bench that night. I marked the affected writer interval and kept the two failing trials with the ring module.'
  }
};

export function reliefReply(slip,call) {
  if(!slip?.relief || !['file','watch','wake'].includes(call)) return null;
  const replies=slip.family==='paper'?paperReplies:slip.family==='ring'?ringReplies:null;
  if(!replies || !Object.hasOwn(replies,slip.expected)) return null;
  const author=call==='wake'?'Ren · Duty scientist':slip.expected==='watch'?'Ari · Day operator':'Len · Instrument technician';
  return {author,note:slip.handoverObservation+' '+replies[slip.expected][call]};
}
