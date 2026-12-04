const instruments={
  outpost:['Outpost return','Juniper hut'],
  clock:['Clock ledger','Timing rack'],
  service:['Service log','Station work book'],
  health:['Health check','Test bench']
};

export function reading(id,value,result,title,columns,rows) {
  const [label,instrument]=instruments[id];
  return {id,label,instrument,value,result,exhibit:{title,columns,rows}};
}

export function receipt(slot) {
  const drawer=slot%2?'B':'A';
  const opening=slot===0?'At the start of event 01, drawer A opened the shift.':
    'Between events '+String(slot).padStart(2,'0')+' and '+String(slot+1).padStart(2,'0')+
    ', standby covered the change from drawer '+(drawer==='A'?'B':'A')+' to drawer '+drawer+'.';
  return opening+' Drawer '+drawer+' stored and replayed three fresh input marks at acceptance. No other readback is logged before this slip’s follow-up.';
}

export function sampleParameters(family,random) {
  const grid=(a,b)=>4*(a+Math.floor(random()*(b-a+1)));
  if(family==='clipped') return {peaks:[grid(56,83),grid(169,207)]};
  if(family==='stepped') return {edges:[grid(53,72),grid(124,148),grid(212,244)]};
  return {crest:grid(52,76),period:80+16*Math.floor(random()*3)};
}

const titles={clipped:'The tops are missing',stepped:'Three landings on the zero line',ringing:'The bell after the mark'};
const entries={
  clipped:'Two peaks have flat tops on both hut heads. The slopes survive on either side of each cap. Neither pen records above its stop.',
  stepped:'Both hut baselines climb in two steps and return to their opening levels. The edge clock stamped all three changes.',
  ringing:'A single kick set both hut traces swinging about their resting lines. Each swing is smaller than the last.'
};

export function capture(family,marks) {
  const durationMs=1200;
  let note,level;
  if(family==='clipped'){
    const [first,second]=marks.peaks;
    const width=[72,96];
    level=(t,i)=>{
      const base=i ? .14 : .18, ceiling=i ? .74 : .82, height=i ? .92 : 1.04;
      const pulse=Math.max(0,...marks.peaks.map((center,n)=>1-Math.abs(t-center)/width[n]));
      return Math.min(ceiling,base+height*pulse);
    };
    note='The centers of the two flat tops are '+first+' and '+second+' ms. North stops at 0.82 and South at 0.74 of full scale. Both fall back between the caps.';
  }else if(family==='stepped'){
    const [first,second,down]=marks.edges;
    level=(t,i)=>{
      const stops=i?[.14,.28,.42]:[.18,.36,.52];
      return t<first||t>=down?stops[0]:t<second?stops[1]:stops[2];
    };
    note='The levels change at '+marks.edges.join(', ')+' ms. North moves from 0.18 to 0.36 to 0.52 and back to 0.18. South moves from 0.14 to 0.28 to 0.42 and back to 0.14.';
  }else{
    const {crest,period}=marks;
    level=(t,i)=>{
      const base=i ? .42 : .48, amplitude=i ? .24 : .34, elapsed=t-crest;
      if(elapsed< -period/4 || elapsed>=4.5*period) return base;
      if(elapsed<0) return base+amplitude*(1+Math.cos(Math.PI*elapsed/(period/4)))/2;
      const half=elapsed/(period/2), beat=Math.floor(half), u=(1-Math.cos(Math.PI*(half-beat)))/2;
      const left=(-.78)**beat, right=beat===8?0:(-.78)**(beat+1);
      return base+amplitude*(left+(right-left)*u);
    };
    note='The first crest is at '+crest+' ms. Crests recur every '+period+' ms and shrink toward the North and South resting levels of 0.48 and 0.42.';
  }
  return {title:titles[family],entry:entries[family],traceNote:note,durationMs,
    channels:['North head','South head'].map((label,i)=>({id:i?'south':'north',label,samples:Array.from({length:301},(_,n)=>Number(level(n*4,i).toFixed(6)))}))};
}
