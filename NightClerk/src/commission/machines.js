import {issuePaper} from '../relief/paper.js';
import {issueRing} from '../relief/ring.js';

export const machineInstruments=[
  {id:'paper',name:'Paper transport',title:'Two speeds across one strip',
    fixture:'The drive runs for 500 ms at 20 mm/s, then 500 ms at 40 mm/s. The gear card drives the chart capstan. An independent wheel punches the ruler at the start, change and stop. Allow ±1 mm on each span and fresh pull.',
    settings:[['nominal','Nominal transport'],['edge','Change punch +1 mm'],['slip','Change punch +2 mm'],['drift','Two short fresh pulls']]},
  {id:'ring',name:'Frame drawer',title:'Who occupies the slot?',
    fixture:'Four slots receive consecutive frame serials. Frame F goes into slot F modulo 4. Freeze the writer just after frame 110. Three raw pulls read the frozen slots. Then release the writer and read each of two new frames immediately.',
    settings:[['nominal','Expected wrap'],['wrong','Wrong slot on pull 1'],['mixed','One stale fresh read'],['stale','Two stale fresh reads']]}
];

function lengthRow(label,target,measured) {
  return {label,target:target+' mm',observed:measured+' mm',match:Math.abs(target-measured)<=1};
}
function frameRow(label,target,measured) {
  return {label,target:'Frame '+target,observed:'Frame '+measured,match:target===measured};
}

export function measurePaper(setting) {
  const change=setting==='edge'?1:setting==='slip'?2:0;
  const record={times:[100,600,1100],speeds:[20,40],route:'Chart capstan',positions:[12,22+change,42],
    trials:[{want:10,measured:setting==='drift'?8:10},{want:16,measured:setting==='drift'?14:16}]};
  const advances=record.speeds.map((rate,i)=>rate*(record.times[i+1]-record.times[i])/1000);
  const card=[record.positions[0]];
  for(const distance of advances) card.push(card.at(-1)+distance);
  const rows=advances.map((distance,i)=>lengthRow(['First span','Second span'][i],distance,record.positions[i+1]-record.positions[i]));
  rows.push(...record.trials.map((trial,i)=>lengthRow('Fresh pull '+(i+1),trial.want,trial.measured)));
  const decision=issuePaper(record).expected;
  const explanation=decision==='wake'?'The archived punches agree with the card. Both later pulls ran 2 mm short, which verifies a current transport fault.':
    decision==='watch'?'The first span is 2 mm long and the second 2 mm short. Their errors cancel at the stop punch. The two fresh pulls pass, so the archived discrepancy still needs an explanation.':
    setting==='edge'?'The change punch shifts the first advance to 11 mm and the second to 19 mm. Both land exactly on the inclusive ±1 mm limit. The stop and both fresh checks agree.':
    'At half a second per span, the card calls for 10 mm and then 20 mm. Subtract the consecutive wheel positions to recover those advances. Both fresh checks also pass.';
  return {machine:'paper',record,card,decision,rows,explanation};
}

export function measureRing(setting) {
  const capacity=4,newest=110;
  const requests=[106,107,108];
  const slots=Array(capacity);
  // Replay the last complete lap, in writing order. Each slot has exactly
  // one resident at the freeze, including the frame that just wrapped.
  for(let frame=newest-capacity+1;frame<=newest;frame++) slots[frame%capacity]=frame;
  const returns=requests.map(frame=>slots[frame%capacity]);
  if(setting==='wrong') returns[0]=slots[(requests[0]+capacity-1)%capacity];
  const tests=[newest+1,newest+2].map((issued,i)=>{
    const failed=setting==='stale'||(setting==='mixed' && i===1);
    return {issued,returned:failed?issued-capacity:issued};
  });
  const record={capacity,newest,requests,returns,tests};
  const rows=requests.map((frame,i)=>frameRow('Pull '+frame+' · S'+frame%capacity,slots[frame%capacity],returns[i]));
  rows.push(...tests.map(test=>frameRow('Write '+test.issued+' · S'+test.issued%capacity,test.issued,test.returned)));
  const decision=issueRing(record).expected;
  const explanation=decision==='wake'?'The frozen pulls all returned their expected occupants. After release, both fresh writes returned the previous occupants of their slots. Those immediate failures establish a current readback fault.':
    setting==='wrong'?'Frame 106 was overwritten by 110 in slot 2. The reader instead returned 109, the occupant of slot 1. Both fresh writes passed, so the archived discrepancy remains open.':
    setting==='mixed'?'The frozen drawer accounts for all three pulls. Frame 111 reads back immediately, but the write of 112 returns 108. One fresh miss leaves the fault unresolved.':
    'Frame 110 replaced 106 in slot 2. A raw pull for 106 therefore returns 110 as expected. The retained requests for 107 and 108 and both fresh writes return their own serials.';
  return {machine:'ring',record,slots,decision,rows,explanation};
}
