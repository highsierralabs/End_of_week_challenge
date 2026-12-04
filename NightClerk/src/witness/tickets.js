import {pulseIndices} from '../library/traces.js';

// Stock, field selection, clock and observations are transcribed separately.
// "Not entered" deliberately preserves information that the authored return lacks.
const localPaper='Local paper drive';
const field='Juniper field pickup';
const reference='Juniper test reference';
const full='Entire event window';
const entries={
  'brass-key':{
    form:'quiet',stock:'Battery recorder · local paper',input:field,clock:'Local comparison marks before and after',
    observation:'The reference marks continue. No triplet appears between them.',register:'Reference marks only'
  },
  'carbon-copy':{
    form:'relay',stock:'Console replay · paper drive stopped',input:'Main hut feed',clock:'Display inherits the hut clock',
    observation:'Three marks on the screen. The last local paper mark predates the window.'
  },
  'saddle-triple':{
    form:'timed',stock:'Wind-up drive · original reel',input:field,clock:'Local marks bracket the group',
    observation:'Three arrivals on the original reel. Compare the two gaps with the hut.'
  },
  'reference-hold':{
    form:'level',stock:localPaper,input:'Juniper recorder · selector unlisted',clock:'No separate comparison entered',
    observation:'The received length of paper stays level. Its exact overlap with the hut shelf is unknown.',register:'Steady level'
  },
  'shut-shutters':{
    form:'level',stock:localPaper,input:'Test reference · field disconnected',clock:'Selector flag covers both edges',
    observation:'The reference line is flat throughout the window.',register:'Reference level'
  },
  'stalled-spool':{
    form:'check',stock:'Independent advancing strip',input:'Juniper local check input',clock:'Live check after the drawer opened',
    observation:'Fresh test marks reach the advancing outpost strip.',register:'Test requested',returnMark:'Fresh mark stored'
  },
  'roof-drive':{
    form:'quiet',stock:localPaper,input:'Juniper pickup',clock:full,
    observation:'The local spool contains no run of evenly spaced teeth.',register:'No tooth train'
  },
  'unpaired-teeth':{
    form:'missing',stock:'Paper roll change',input:'Local recorder · paper absent',clock:'Roll change spans the window',
    observation:'The old roll ends before the first tooth. The replacement begins after the last.'
  },
  'two-combs':{
    form:'timed',stock:'Local drive · original reel',input:field,clock:'Separate clock marks bracket the train',
    observation:'A run of teeth on the local reel covers the same start and stop as the hut sequence.'
  },
  'gate-cycle':{
    form:'level',stock:localPaper,input:reference,clock:'Paper covers both gate intervals',
    observation:'The outpost reference continues through both hut gaps.',register:'Unbroken reference'
  },
  'unlogged-gap':{
    form:'level',stock:'Independent local strip',input:reference,clock:'Comparison ticks span both gaps',
    observation:'The local reference stays present through both hut dips.',register:'Unbroken reference'
  },
  'blind-gaps':{
    form:'check',stock:'Local advancing paper',input:'Juniper test source',clock:'Live check after the drawer opened',
    observation:'Every beat of the separate test source makes a mark.',register:'Test beat',returnMark:'Paper mark returned'
  },
  'brush-noise':{
    form:'level',stock:'Independent local strip',input:'Juniper pickup',clock:'Paper covers the rough patch',
    observation:'The outpost line stays smooth while the hut strip turns rough.',register:'Smooth line'
  },
  'blind-saddle':{
    form:'minute',stock:'Slow integrating chart',input:field,clock:'One reading per minute',
    observation:'The reading covering the event minute is raised. The paper holds one value for the whole minute.'
  },
  'live-ground':{
    form:'check',stock:'Independent local strip',input:'Juniper test reference',clock:'Live check after the drawer opened',
    observation:'The outpost reference remains visible. Fresh test marks come back clean.',register:'Local test input',returnMark:'Clean mark returned'
  },
  'delay-line':{
    form:'quiet',stock:'Local service strip',input:'Single calibration ticks',clock:'Paper covers the event window',
    observation:'The outpost retains its ordinary single calibration ticks.',register:'Single ticks only'
  },
  'offset-pair':{
    form:'unplaced',stock:localPaper,input:'Juniper local pickup',clock:'One comparison · ten-minute ambiguity',
    observation:'Several high–low pairs are on this roll. Their time within the ten-minute span cannot be recovered.'
  },
  'paired-field':{
    form:'timed',stock:'Local drive · original reel',input:field,clock:'Independent marks before and after',
    observation:'A high mark and a smaller one appear on the field reel within the bracketed window.'
  }
};

// Original-paper transcriptions resolve 20 ms divisions. A relay copy can instead
// carry the exact hut samples. No independent pulse height beyond the stated
// high/low relationship is assigned to the field paper.
const divisionMs=20;
export function witnessTicket(slip) {
  if(!slip || !Object.hasOwn(entries,slip.storyKey)) return null;
  const entry=entries[slip.storyKey];
  const ticket={...entry, time:slip.time, durationMs:slip.durationMs, divisionMs, marks:[]};
  if(entry.form==='timed' || entry.form==='relay') {
    const channel=slip.channels[0];
    const last=channel.samples.length-1;
    ticket.marks=pulseIndices(channel.samples).map((index,i)=>{
      const hutMs=index*slip.durationMs/last;
      return {
        index, hutMs,
        paperMs:entry.form==='timed' ? Math.round(hutMs/divisionMs)*divisionMs : null,
        displayMs:entry.form==='relay' ? hutMs : null,
        relativeHeight:slip.family==='echo' && i===1 ? 'lower' : 'mark'
      };
    });
  }
  return ticket;
}
