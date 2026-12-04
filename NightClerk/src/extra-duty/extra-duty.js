import {randomSource} from '../core.js';
import {makeNight,dutyStoryKeys} from '../cases.js';
import {ledger} from '../library/ledger.js';
import {clippedKeys,clippedPapers} from './clipped.js';
import {steppedKeys,steppedPapers} from './stepped.js';
import {ringingKeys,ringingPapers} from './ringing.js';
import {capture,receipt,sampleParameters} from './record.js';
export {extraReply} from './replies.js';

const families={
  clipped:{keys:clippedKeys,papers:clippedPapers,leads:['service','outpost','health'],salt:0x4a7518cd},
  stepped:{keys:steppedKeys,papers:steppedPapers,leads:['service','service','outpost'],salt:0x6ed0cc81},
  ringing:{keys:ringingKeys,papers:ringingPapers,leads:['service','clock','health'],salt:0xc069a67b}
};
const orders=['file','watch','wake'];
const legacyCalls=new Map(Object.values(ledger).flat().map(record=>[record.key,record.expected]));

function deal(seed){
  const original=dutyStoryKeys(seed);
  const random=randomSource((seed^0x23902de1)>>>0);
  // Five positions taken from nine families. A blank keeps the original
  // duty incident at that exact position, including its drawer and clock.
  const deck=[null,null,null,null,null,null,...Object.keys(families)];
  for(let i=deck.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  const slots=deck.slice(0,original.length).map((family,i)=>({
    family,variant:family?Math.floor(random()*3):-1,original:original[i]
  }));
  const calls=slots.map(slot=>slot.family?orders[slot.variant]:legacyCalls.get(slot.original));
  if(calls.every(call=>call===calls[0])){
    // The original generator also avoids single-disposition shifts. Resolve a
    // tie inside a replacement so the ordinary rows always stay verbatim.
    const added=slots.filter(slot=>slot.family);
    const slot=added[Math.floor(random()*added.length)];
    slot.variant=(slot.variant+1+Math.floor(random()*2))%3;
  }
  return slots;
}

export function extendedStoryKeys(seed){
  return deal(seed).map(({family,variant,original})=>family?families[family].keys[variant]:original);
}

function issue(base,variant){
  const family=families[base.family], storyKey=family.keys[variant];
  const papers=family.papers(storyKey,base.extraCapture);
  const health=papers.checks.find(check=>check.id==='health');
  health.exhibit.receipt=receipt(Number(base.id.slice(5))-1);
  return {...base,...papers,storyKey,expected:orders[variant]};
}

export function makeExtendedNight(seed){
  const slots=deal(seed);
  return makeNight(seed).map((legacy,i)=>{
    const {family,variant}=slots[i];
    if(!family) return legacy;
    const extraCapture=sampleParameters(family,randomSource((seed^families[family].salt)>>>0));
    const base={extraDuty:true,id:legacy.id,time:legacy.time,family,extraCapture,...capture(family,extraCapture)};
    return issue(base,variant);
  });
}

function variantOf(slip){
  if(!slip?.extraDuty || !Object.hasOwn(families,slip.family)) return -1;
  return families[slip.family].keys.indexOf(slip.storyKey);
}
export function extraAlternates(slip){
  const current=variantOf(slip);
  if(current===-1) return [];
  const siblings=[0,1,2].filter(index=>index!==current);
  const [hours,minutes]=slip.time.split(':').map(Number);
  if((hours+minutes)%2) siblings.reverse();
  return siblings.map(variant=>issue(slip,variant));
}

export function extraLead(slip){
  const current=variantOf(slip);
  if(current===-1) return null;
  return slip.checks.find(check=>check.id===families[slip.family].leads[current])??null;
}
