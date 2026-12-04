import {randomSource, validSeed} from '../core.js';

export const durationMs=1200;
const sampleSpacing=4;
const kinds=['clock','gate','counter','gain','coverage'];
const integer=(random,min,max)=>min+Math.floor(random()*(max-min+1));
const pick=(random,items)=>items[integer(random,0,items.length-1)];
const grid=(random,min,max)=>4*integer(random,min,max);
const pair=(random)=>[grid(random,45,95),grid(random,150,230)];
const within=(value,limit)=>Math.abs(value)<=limit;

function clockRecord(random) {
  const hut=pair(random);
  const offset=pick(random,[-88,-64,-40,36,56,84]);
  const error=pick(random,[2,4,8,12,20]);
  const source=pick(random,['local','local','local','local','relay','empty']);
  const displacement=pick(random,[-32,-8,-4,0,0,4,8,28]);
  const skew=pick(random,[-8,-4,0,0,4,8]);
  const serviceRoute=pick(random,['input','input','load']);
  const serviceDelta=pick(random,[0,-1600,1800]);
  const punch=hut.map(t=>t+serviceDelta);
  // A genuine bench injection can have a matching replay. It never creates a field
  // record at Juniper. Any coincident comparison there belongs to a separate packet.
  const injected=serviceRoute==='input' && serviceDelta===0;
  const shift=injected ? 84 : displacement;
  const raw=source==='empty'?[]:source==='relay'?[...hut]:hut.map((t,i)=>t+offset+shift+i*skew);
  return {kind:'clock',hut,offset,error,limit:16,source,raw,serviceRoute,punch};
}

function gateRecord(random) {
  const open=grid(random,42,95), close=grid(random,155,230);
  const hut=[open,close];
  const serviceRoute=pick(random,['input','input','load']);
  // Two contacts can share the high latch. A shorter service closure is contained
  // in the observed shelf and only accounts for part of it.
  const edges=pick(random,[[open,close],[open+4,close-4],[open,close-56],[open+52,close],[open-1800,close-1800]]);
  const fullyExplained=serviceRoute==='input' && edges.every((t,i)=>within(t-hut[i],8));
  const outpost=pick(random,['field','field','field','reference','empty']);
  const shift=fullyExplained?76:pick(random,[-36,-4,0,4,44]);
  const returnEdges=outpost==='field'?[open+shift,close+shift+pick(random,[-4,0,4])]:[];
  return {kind:'gate',hut,edges,serviceRoute,outpost,returnEdges,limit:8,fieldLimit:12};
}

function counterRecord(random) {
  const taps=integer(random,6,9);
  const beats=Array.from({length:taps},(_,i)=>140+100*i);
  const first=integer(random,2,taps-2);
  const missing=pick(random,[[first],[first,first+1],[first,first+2]]);
  const permit=pick(random,[[...missing], [...missing], missing.slice(1), []]);
  const source=integer(random,6,10);
  const makeRound=()=>{
    const input=source-pick(random,[0,0,0,0,1]);
    const stored=input===source ? input-pick(random,[0,0,0,1,2]) : input;
    return {sent:source,input,stored};
  };
  return {kind:'counter',beats,missing,permit,rounds:[makeRound(),makeRound()]};
}

function gainRecord(random) {
  const signal=integer(random,6,13)*2;
  const north=pick(random,[1,2,3]);
  const south=pick(random,[1,2,3]);
  const errors=[-8,-5,-2,-1,0,0,1,2,4,7];
  const eventError=pick(random,errors);
  // A range error often persists, while intermittent errors can recover.
  const residual=()=>pick(random,[eventError,eventError,eventError, pick(random,errors)]);
  const peak=signal*south+eventError;
  const checks=[residual(),residual()].map(d=>({meter:signal,stored:signal*south+d}));
  return {kind:'gain',hut:pair(random),signal,north,south,peak,checks,limit:2};
}

function coverageRecord(random) {
  const hut=pair(random);
  const error=pick(random,[4,8,12]);
  const firstMargin=pick(random,[-32,0,4,12,40,60]);
  const lastMargin=pick(random,[-40,0,4,12,40,60]);
  // The field sampler opens on two separated apertures during the packet. Latches
  // retain any field arrival inside an aperture, including an incidental mark.
  const windows=[[hut[0]-64,hut[0]+firstMargin],[hut[1]-lastMargin,hut[1]+76]];
  const wire=pick(random,['field','field','field','field','relay']);
  const serviceRoute=pick(random,['input','load','load']);
  const punchDelta=pick(random,[0,0,-1600]);
  const punch=hut.map(t=>t+punchDelta);
  const locallyPulsed=serviceRoute==='input' && punchDelta===0;
  const displacement=locallyPulsed?48:pick(random,[-24,-4,0,0,4,28]);
  const proposed=hut.map((t,i)=>t+displacement+(i?pick(random,[-4,0,4]):0));
  const retained=wire==='relay'?[...hut]:proposed.filter(t=>windows.some(([lo,hi])=>lo<=t && t<=hi));
  return {kind:'coverage',hut,windows,error,wire,punch,serviceRoute,retained,limit:16};
}

const factories={clock:clockRecord,gate:gateRecord,counter:counterRecord,gain:gainRecord,coverage:coverageRecord};
export function makeRecords(seed) {
  if(!validSeed(seed)) throw new RangeError('Comparison shifts require an unsigned 32-bit seed.');
  const random=randomSource((seed^0xb321da41)>>>0);
  const order=[...kinds];
  for(let i=order.length-1;i>0;i--) {
    const j=integer(random,0,i);
    [order[i],order[j]]=[order[j],order[i]];
  }
  return order.map((kind,i)=>{
    const minutes=(1200+i*120+integer(random,0,83))%1440;
    const time=[Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
    return {...factories[kind](random),time};
  });
}

function matchingPair(left,right,tolerance) {
  return left.length===2 && right.length===2 && left.every((t,i)=>within(t-right[i],tolerance));
}
const sameBeats=(a,b)=>a.length===b.length && a.every((n,i)=>n===b[i]);

/** Apply the station's inclusive limits to the same observations supplied to the desk. */
export function assess(record) {
  switch(record.kind) {
    case 'clock': {
      if(record.serviceRoute==='input' && matchingPair(record.hut,record.punch,4)) return 'bench';
      const corrected=record.raw.map(t=>t-record.offset);
      if(record.source==='local' && matchingPair(corrected,record.hut,record.limit-record.error)) return 'field';
      return 'open';
    }
    case 'gate':
      if(record.serviceRoute==='input' && matchingPair(record.hut,record.edges,record.limit)) return 'bench';
      if(record.outpost==='field' && matchingPair(record.returnEdges,record.hut,record.fieldLimit)) return 'field';
      return 'open';
    case 'counter': {
      const liveLoss=round=>round.input===round.sent && round.stored<round.input;
      if(record.rounds.every(liveLoss)) return 'fault';
      const clean=record.rounds.every(r=>r.sent===r.input && r.input===r.stored);
      if(clean && sameBeats(record.missing,record.permit)) return 'bench';
      return 'open';
    }
    case 'gain': {
      const withinSpec=row=>within(row.stored-row.meter*record.south,record.limit);
      if(record.checks.every(row=>!withinSpec(row))) return 'fault';
      if(within(record.peak-record.signal*record.south,record.limit) && record.checks.every(withinSpec)) return 'bench';
      return 'open';
    }
    case 'coverage': {
      if(record.serviceRoute==='input' && matchingPair(record.punch,record.hut,4)) return 'bench';
      const covered=record.hut.every(t=>record.windows.some(([lo,hi])=>lo<=t-record.error && hi>=t+record.error));
      if(covered && record.wire==='field' && matchingPair(record.retained,record.hut,record.limit-record.error)) return 'field';
      return 'open';
    }
    default: throw new RangeError('Unknown comparison instrument');
  }
}

export const callFor=reason=>({bench:'file',field:'wake',fault:'wake',open:'watch'})[reason];

function pulseAt(t,center,height) {
  const delta=t-center;
  return delta<0 ? height*Math.exp(-0.5*(delta/5)**2) : height*Math.exp(-delta/12);
}
function pulseChannel(id,label,marks,heights,base=0.10) {
  const samples=Array.from({length:durationMs/sampleSpacing+1},(_,i)=>{
    const t=i*sampleSpacing;
    const signal=marks.reduce((a,x,k)=>Math.max(a,pulseAt(t,x,heights[k])),0);
    return Math.round(10000*(base+signal))/10000;
  });
  return {id,label,samples};
}
export function channelsFor(r) {
  if(r.kind==='gate') {
    return ['North head','South head'].map((label,i)=>({
      id:i?'south':'north',label,
      samples:Array.from({length:durationMs/sampleSpacing+1},(_,j)=>
        j*sampleSpacing>=r.hut[0] && j*sampleSpacing<r.hut[1] ? (i?0.66:0.79) : (i?0.14:0.1))
    }));
  }
  if(r.kind==='counter') {
    const retained=r.beats.filter((_,i)=>!r.missing.includes(i+1));
    return [pulseChannel('north','Input tap',r.beats,r.beats.map(()=>0.67)),
      pulseChannel('south','Archive lane',retained,retained.map(()=>0.58))];
  }
  if(r.kind==='gain') {
    const a=r.signal*r.north/100,b=r.peak/100;
    return [pulseChannel('north','North range',r.hut,[a/2,a],0),
      pulseChannel('south','South range',r.hut,[b/2,b],0)];
  }
  return [pulseChannel('north','North head',r.hut,[0.67,0.43]),
    pulseChannel('south','South head',r.hut,[0.53,0.39])];
}
