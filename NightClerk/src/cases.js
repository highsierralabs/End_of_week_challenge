import {randomSource, SHIFT_SIZE, validSeed} from './core.js';
import {ledger} from './library/ledger.js';
import {makeTrace, peakGapsMs, shapeNames} from './library/traces.js';

const firstNight = 41207;
const openingShapes = ['knocks','notch','shelf','echo','comb'];
const openingRows = [1,0,2,2,1];

function shuffledShapes(random) {
  const shapes = [...shapeNames];
  for (let i=shapes.length-1;i>0;i--) {
    const other = Math.floor(random()*(i+1));
    [shapes[i],shapes[other]]=[shapes[other],shapes[i]];
  }
  return shapes.slice(0,SHIFT_SIZE);
}

function timeOfSlip(slot,random) {
  // Ordered without sorting by a clock label that wraps at midnight.
  const minutes = (20*60 + 120*slot + Math.floor(89*random())) % (24*60);
  const pad = value => String(value).padStart(2,'0');
  return pad(Math.floor(minutes/60))+':'+pad(minutes%60);
}

export function instrumentReturns(record,trace,slot) {
  const checks=record.checks.map(check=>({...check}));
  if (record.key==='delay-line') {
    const [gap]=peakGapsMs(trace.channels[0],trace.durationMs);
    const timing=checks.find(check=>check.id==='clock');
    timing.value=gap+' ms return';
    timing.result='Bench setting: '+gap+' ms. The hut recorder and the return unit were compared on the same time base.';
  }
  // The routine changeover occurs for every slip, irrespective of the last ruling.
  // A rotating, tested recorder can capture the next incident while the old module
  // remains on the bench. The standby buffers only the handoff.
  const health=checks.find(check=>check.id==='health');
  const drawer=slot%2===0 ? 'A' : 'B';
  const eventNumber=String(slot+1).padStart(2,'0');
  const priorEvent=String(slot).padStart(2,'0');
  const outgoing=drawer==='A' ? 'B' : 'A';
  const change=slot===0
    ? 'Before event '+eventNumber+', drawer A opened the shift.'
    : 'Between events '+priorEvent+' and '+eventNumber+', standby covered the change from drawer '+outgoing+' to drawer '+drawer+'.';
  health.result+=' '+change+' Drawer '+drawer+' stored and replayed three fresh input marks at acceptance. The receipt has no further readback between acceptance and this slip’s follow-up test.';
  return checks;
}

function selectDutyStories(seed) {
  if (!validSeed(seed)) throw new RangeError('Shift seeds must be unsigned 32-bit integers.');
  const random = randomSource(seed);
  const shapes = seed === firstNight ? openingShapes : shuffledShapes(random);
  const rows = shapes.map((shape,i) => seed === firstNight ? openingRows[i] : Math.floor(random()*ledger[shape].length));

  // A shift should ask for more than one kind of judgement. No fixed quota for any call.
  const outcomes = shapes.map((shape,i)=>ledger[shape][rows[i]].expected);
  if(outcomes.every(outcome=>outcome===outcomes[0])) {
    const slot = Math.floor(random()*SHIFT_SIZE);
    const alternatives = ledger[shapes[slot]].map((story,i)=>({story,i})).filter(row=>row.story.expected!==outcomes[0]);
    rows[slot]=alternatives[Math.floor(random()*alternatives.length)].i;
  }
  return {shapes,rows,random};
}

/** Public identifiers in issue order, without generating the times or recordings. */
export function dutyStoryKeys(seed) {
  const {shapes,rows}=selectDutyStories(seed);
  return shapes.map((shape,i)=>ledger[shape][rows[i]].key);
}

/** @param {number} seed
 * @returns {import('./types.js').Slip[]}
 */
export function makeNight(seed) {
  const {shapes,rows,random}=selectDutyStories(seed);
  return shapes.map((shape,i)=>{
    const record=ledger[shape][rows[i]];
    const time=timeOfSlip(i,random);
    const trace=makeTrace(shape,random);
    return {
      id:'slip-'+(i+1), family:shape, storyKey:record.key, ...trace,
      title:seed===firstNight && i===0 ? 'Three knocks' : trace.title,
      time, checks:instrumentReturns(record,trace,i),
      expected:record.expected, finding:record.finding, decisive:record.decisive
    };
  });
}
