import {amplitudeAt, peakOf, referenceInterval, tracePath} from '../recorder.js';
import {assess, channelsFor, durationMs} from '../comparison/model.js';
import {machineInstruments,measurePaper,measureRing} from './machines.js';
import {comparisonInstruments,offsetTest,gateTest,counterTest} from './comparison-fixtures.js';

export const instruments=[
  {id:'time',name:'Time base',title:'Two pulses, one clock',
    fixture:'The calibrator writes nine samples 25 ms apart. The first peak is at 50 ms and the second at 150 ms. A test point halfway between the 25 and 50 ms samples should read 0.500.',
    settings:[['nominal','Nominal clock'],['long','Stretch time base by 10%'],['short','Compress time base by 10%']]},
  {id:'gain',name:'Gain stage',title:'A known input on two ranges',
    fixture:'The calibrator sends a 20-count peak through a unity reference and a ×2 return. Full scale is 100 counts. The fictional bench accepts a return within two counts of 40.',
    settings:[['nominal','Nominal return'],['edge','Add 2 counts to the return'],['loss','Remove 6 counts from the return']]},
  {id:'source',name:'Source path',title:'Two marks across the saddle',
    fixture:'Hut marks at 288 and 720 ms each need a local Juniper observation covering the entire ±8 ms timing bracket. A relay can reproduce the pattern while adding no independent evidence.',
    settings:[['nominal','Local reel connected'],['relay','Select the hut replay'],['clip','Shorten the second gate by 1 ms'],['missing','Remove the outpost reel']]},
  ...machineInstruments,...comparisonInstruments
];

function testRow(label,target,observed,format,tolerance=0) {
  const match=typeof target==='number' ? Math.abs(target-observed)<=tolerance+1e-10 : observed===target;
  return {label,target:format(target),observed:format(observed),match};
}
const millis=value=>Number(value.toFixed(2))+' ms';
const level=value=>value.toFixed(3);
const counts=value=>Number(value.toFixed(2))+' counts';
const gain=value=>'×'+Number(value.toFixed(2));
const plain=value=>String(value);

function lane(name,samples,span) {
  return {name,path:samples.length ? tracePath(samples,{start:0,end:1}) : null,span};
}

function timeTest(setting) {
  const samples=[0,.2,.8,.2,0,.1,.6,.1,0];
  const span=setting==='long'?220:setting==='short'?180:200;
  const maximum=samples.length-1;
  const peaks=[];
  for(let i=1;i<maximum;i++) {
    if(samples[i]>samples[i-1] && samples[i]>samples[i+1]) peaks.push(i);
  }
  const pin=referenceInterval(peaks[0],peaks[1],maximum,span,{start:0,end:1});
  const end=referenceInterval(maximum,maximum,maximum,span,{start:0,end:1});
  const probe=amplitudeAt(samples,37.5/span);
  return {
    maxMs:220,
    lanes:[lane('Calibrator · 200 ms window',samples,200),lane('Recorder · '+span+' ms window',samples,span)],
    rows:[
      testRow('First peak',50,pin.timeMs,millis),
      testRow('Peak separation',100,pin.deltaMs,millis),
      testRow('Level at 37.5 ms',.5,probe,level),
      testRow('Last sample',200,end.timeMs,millis)
    ],
    explanation:setting==='nominal'?'The recorder places both peaks on the reference clock. At 37.5 ms it interpolates halfway between levels 0.200 and 0.800.':
      'The sample values stayed the same. Changing the time base moves their marks along the time axis and changes which pair of samples surrounds the 37.5 ms probe.'
  };
}

function gainTest(setting) {
  const added=setting==='edge'?2:setting==='loss'?-6:0;
  const fixture={kind:'gain',hut:[240,800],signal:20,north:1,south:2,peak:40+added,
    checks:[{meter:20,stored:40+added},{meter:20,stored:40+added}],limit:2};
  const [reference,returnLane]=channelsFor(fixture);
  const referencePeak=peakOf(reference.samples).value*100;
  const returnPeak=peakOf(returnLane.samples).value*100;
  const result=assess(fixture)==='bench'?'Accepted':'Outside band';
  return {
    maxMs:durationMs,
    lanes:[lane('Unity reference',reference.samples,durationMs),lane('Amplified return',returnLane.samples,durationMs)],
    rows:[
      testRow('Reference peak',20,referencePeak,counts),
      testRow('Return peak · ±2',40,returnPeak,counts,2),
      testRow('Effective gain · ±0.1',2,returnPeak/referencePeak,gain,.1),
      testRow('Two test returns','Accepted',result,plain)
    ],
    explanation:setting==='nominal'?'The stored peak is twice the reference. Both live test returns land at the center of the station’s acceptance band.':
      setting==='edge'?'A two-count excess lands exactly on the inclusive limit. The return differs from nominal and still meets the stated tolerance.':
      'The meter still sees 20 counts. The stored return now peaks at 34, and both fresh test returns fall below the allowed band.'
  };
}

function markSamples(times) {
  // A missing recording supplies no samples. An intact quiet recording has
  // samples with no pulses; it is a different kind of evidence.
  if(times===null) return [];
  return Array.from({length:301},(_,i)=>{
    const t=i*4;
    return times.reduce((value,at)=>Math.max(value,Math.max(0,1-Math.abs(t-at)/16)*.78),.10);
  });
}

function sourceTest(setting) {
  const windowEnd=setting==='clip'?727:728;
  const source=setting==='relay'?'relay':'field';
  const recorded=setting==='missing'?null:[288,720];
  const fixture={kind:'coverage',hut:[288,720],error:8,windows:[[280,296],[712,windowEnd]],
    wire:source,retained:recorded || [],limit:16,serviceRoute:'load',punch:[]};
  const covered=fixture.hut.filter(t=>fixture.windows.some(([a,b])=>a<=t-fixture.error && b>=t+fixture.error)).length;
  const origin=recorded===null?'No reel':source==='relay'?'Hut relay':'Juniper pickup';
  return {
    maxMs:durationMs,
    lanes:[lane('Main hut · original',markSamples(fixture.hut),durationMs),lane('Juniper · '+origin,markSamples(recorded),durationMs)],
    rows:[
      testRow('Outpost source','Juniper pickup',origin,plain),
      testRow('Recorded marks','2',recorded===null?'No record':String(recorded.length),plain),
      testRow('Gates covering ±8 ms',2,covered,v=>v+' of 2'),
      testRow('Independent match','Supported',assess(fixture)==='field'?'Supported':'Unresolved',plain)
    ],
    explanation:setting==='nominal'?'The separate field path recorded both marks. The gates include both ends of each timing bracket, including their boundary points.':
      setting==='relay'?'The patterns match perfectly, but both displays are showing the hut feed. Their agreement cannot establish a second observation.':
      setting==='clip'?'The second mark remains on paper. Its gate now closes at 727 ms, one millisecond before the required upper boundary at 728 ms.':
      'The timing schedule still covers both windows, but there is no returned reel to inspect. No recorded marks are available to compare.'
  };
}

const fixtures={time:timeTest,gain:gainTest,source:sourceTest,paper:measurePaper,ring:measureRing,offset:offsetTest,gate:gateTest,counter:counterTest};
export function measure(id,setting) {
  const instrument=instruments.find(item=>item.id===id);
  if(!instrument?.settings.some(([key])=>key===setting)) throw new RangeError('Unknown commissioning setting.');
  return fixtures[id](setting);
}
