import {channel,integer,pick,reading} from './record.js';

const tolerance=1; // Millimetres per span; both edges share this inclusive rule.
const clean=random=>pick(random,[-1,0,0,1]);
const bad=random=>pick(random,[-3,-2,2,3]);
const signed=n=>(n>0?'+':'')+n;

export function paperIncident(random) {
  const split=pick(random,[500,600,700]);
  const times=[100,split,1100];
  const first=pick(random,[10,20,30,40,50]);
  const speeds=[first,pick(random,[10,20,30,40,50].filter(rate=>rate!==first))];
  const predicted=speeds.map((rate,i)=>rate*(times[i+1]-times[i])/1000);
  const route=pick(random,['Chart capstan','Chart capstan','Chart capstan','Test spool only']);
  const mode=pick(random,['steady','steady','shifted','offset']);
  const offset=bad(random);
  const errors=mode==='steady'?[clean(random),clean(random)]:mode==='shifted'?[offset,-offset]:[clean(random),offset];
  const origin=integer(random,12,94);
  const positions=[origin,origin+predicted[0]+errors[0],origin+predicted[0]+errors[0]+predicted[1]+errors[1]];
  const fresh=pick(random,['clear','clear','clear','mixed','mixed','drift']);
  const trials=[integer(random,8,14),integer(random,15,24)].map((want,i)=>({
    want, measured:want+(fresh==='drift'||(fresh==='mixed'&&i===0)?bad(random):clean(random))
  }));
  return {kind:'paper',times,speeds,route,positions,trials};
}

export function issuePaper(record) {
  const {times,speeds,route,positions,trials}=record;
  const prediction=speeds.map((rate,i)=>rate*(times[i+1]-times[i])/1000);
  const travel=positions.slice(1).map((end,i)=>end-positions[i]);
  const residual=travel.map((distance,i)=>distance-prediction[i]);
  const deviations=trials.map(trial=>Math.abs(trial.measured-trial.want));
  const currentFault=deviations.every(n=>n>tolerance);
  const accounted=route==='Chart capstan'&&residual.every(n=>Math.abs(n)<=tolerance)&&deviations.every(n=>n<=tolerance);
  const expected=currentFault?'wake':accounted?'file':'watch';
  const summary='The card called for '+prediction.join(' and ')+' mm. The wheel travelled '+travel.join(' and ')+' mm, with a ±1 mm limit on each span.';
  const follow='Fresh pulls missed their targets by '+deviations.join(' and ')+' mm.';
  const finding=currentFault?'The two fresh pulls both missed the ruler limit. The current capstan record needs the duty scientist.':
    accounted?'The active capstan card accounts for both timed advances. Both fresh pulls are within the station limit.':
    'The original run remains open for daylight inspection. The fresh pulls do not establish a continuing transport fault.';
  const reason=currentFault?follow:route==='Test spool only'?'The card drove the separate test spool during this run. A matching length there cannot account for the chart feed. '+follow:
    'The two span errors were '+residual.map(signed).join(' and ')+' mm. '+follow;
  function position(t,distances,wheel) {
    if(t<=times[0])return 0;
    let sum=0;
    for(let i=0;i<2;i++){
      if(t>=times[i+1]){sum+=distances[i];continue;}
      const fraction=(t-times[i])/(times[i+1]-times[i]);
      // The measuring wheel's small within-span variation vanishes at each ruler mark.
      const variation=wheel ? .12*Math.sin(2*Math.PI*fraction) : 0;
      return (sum+distances[i]*fraction+variation)/64;
    }
    return sum/64;
  }
  return {
    title:'The paper changes gear',entry:'The paper ran at two speeds. Compare the drive card with the independent measuring wheel, one timed span at a time.',
    channels:[channel('card','Drive card',t=>position(t,prediction,false)),channel('wheel','Measuring wheel',t=>position(t,travel,true))],
    traceNote:'Both lines show cumulative travel from the first punch. Full scale is 64 mm. The card advances '+prediction.join(' then ')+' mm. The wheel advances '+travel.join(' then ')+' mm.',
    checks:[
      reading('outpost','Ruler punches','Measuring wheel','Three ruler marks',
        'An independent follower marked the sheet at start, gear change and stop. Subtract consecutive positions to get each advance.',
        'Wheel ruler',['Punch','Position (mm)'],['Start','Change','Stop'].map((label,i)=>[label,positions[i]])),
      reading('clock','Dwell timer','Contact clock','Two timed spans',
        'Multiply each selected speed in mm/s by its span in seconds. Compare the two advances separately, including the change punch.',
        'Timed contacts',['Span','Start (ms)','Stop (ms)'],[['First',times[0],times[1]],['Second',times[1],times[2]]]),
      reading('service','Drive card','Feed selector',route,
        'The selected destination tells which mechanism received this card. A test-spool setting does not drive the chart capstan.',
        'Feed route and speed',['Span','Destination','Rate (mm/s)'],[['First',route,speeds[0]],['Second',route,speeds[1]]]),
      reading('health','Fresh pulls','Length bench','Two ruler checks',
        'The station allows ±1 mm on each original span and each fresh pull. Two fresh misses verify a continuing fault. File an explained capstan run with two passing checks. Retain other cases for dawn.',
        'Capstan trials after this strip',['Trial','Target (mm)','Wheel (mm)','Limit (±mm)'],trials.map((t,i)=>[i+1,t.want,t.measured,tolerance]))
    ],expected,finding,decisive:summary+' '+reason,
    handoverObservation:'The wheel travelled '+travel.join(' / ')+' mm. The card called for '+prediction.join(' / ')+' mm on '+route.toLowerCase()+'. '+follow
  };
}
