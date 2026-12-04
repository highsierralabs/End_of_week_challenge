import {channel,integer,pick,reading} from './record.js';

const pullTimes=[160,500,840], gateWidth=184;
const remainder=(n,capacity)=>((n%capacity)+capacity)%capacity;
const resident=(frame,newest,capacity)=>newest-remainder(newest-frame,capacity);

export function ringIncident(random) {
  const capacity=pick(random,[4,6,8]);
  const newest=integer(random,120,340), oldest=newest-capacity+1;
  const start=oldest-pick(random,[1,2]);
  const requests=[start,start+1,start+2];
  const returns=requests.map(request=>resident(request,newest,capacity));
  if(random()<.45) {
    const i=integer(random,0,2);
    returns[i]=resident(requests[i]+pick(random,[1,-1]),newest,capacity);
  }
  const fresh=pick(random,['clean','clean','clean','one','both']);
  const tests=[newest+1,newest+2].map((issued,i)=>({
    issued,returned:issued-(fresh==='both'||(fresh==='one'&&i===1)?capacity:0)
  }));
  return {kind:'ring',capacity,newest,requests,returns,tests};
}

export function issueRing(record) {
  const {capacity,newest,requests,returns,tests}=record;
  const oldest=newest-capacity+1;
  const expectedFrames=requests.map(frame=>resident(frame,newest,capacity));
  const successes=tests.map(test=>test.issued===test.returned);
  const fault=successes.every(hit=>!hit);
  const routine=successes.every(Boolean)&&expectedFrames.every((frame,i)=>frame===returns[i]);
  const expected=fault?'wake':routine?'file':'watch';
  const origin=newest-2*capacity-2, fullScale=2*capacity+4;
  function marks(frames,t) {
    const i=pullTimes.findIndex(start=>t>=start&&t<start+gateWidth);
    return i===-1?0:(frames[i]-origin)/fullScale;
  }
  const summary='At the freeze, slots retained frames '+oldest+' through '+newest+'. The addressed slots should return '+expectedFrames.join(', ')+'. The tickets carry '+returns.join(', ')+'.';
  const fresh='Fresh writes '+tests.map(t=>t.issued).join(' / ')+' returned '+tests.map(t=>t.returned).join(' / ')+'.';
  const finding=fault?'Both immediate readbacks missed the frame just written. The active ring needs attention during the shift.':
    routine?'The raw pulls read the current occupants, including the slots reused after wrap. The two immediate readbacks also passed.':
    'The paper does not close the archived pulls and both fresh trials as routine. The day crew can repeat the slot check.';
  return {
    title:'A lap of the frame ring',entry:'Three requests went into a frozen ring of numbered frames. Work out what each slot held when the writer stopped, then inspect the live readbacks.',
    channels:[channel('request','Requested tag',t=>marks(requests,t)),channel('return','Returned tag',t=>marks(returns,t))],
    traceNote:'The upper line carries requests '+requests.join(', ')+'. The lower carries returns '+returns.join(', ')+'. During a pull, multiply the displayed level by '+fullScale+', add '+origin+' and round to the nearest whole frame. The text summary rounds levels to three decimals. The request and raw memory tickets give the exact serials for these same pulls. Zero outside a pull means idle.',
    checks:[
      reading('outpost','Request ticket','Pull sequencer','Three numbered pulls',
        'These are the serials requested on the upper trace. The numbered storage slots can be reused as writing continues.',
        'Request stamps',['Pull','Time (ms)','Requested frame'],requests.map((n,i)=>[i+1,pullTimes[i],n])),
      reading('clock','Freeze counter','Writer latch','One frozen snapshot',
        'Frame serials advance one at a time. The writer stayed latched through all three pulls. At the freeze the ring retained its latest complete lap, including the newest frame.',
        'Snapshot counter',['Field','Value'],[['Newest frame',newest],['Number of slots',capacity],['First slot number',0]]),
      reading('service','Raw slot pulls','Address selector','Slot contents',
        'Frame F is written in slot F modulo the number of slots. A raw pull reads the newest occupant of its slot, even if the requested serial has wrapped out.',
        'Raw memory tickets',['Pull','Slot','Returned frame'],returns.map((n,i)=>[i+1,remainder(requests[i],capacity),n])),
      reading('health','Fresh writes','Readback bench','Two immediate reads',
        'After releasing the freeze, read each fresh write immediately at its own slot. Two misses verify a continuing fault. File a fully explained snapshot with two passing reads. Retain other cases for dawn.',
        'Read after each fresh write',['Trial','Written frame','Slot','Read frame'],tests.map((t,i)=>[i+1,t.issued,remainder(t.issued,capacity),t.returned]))
    ],expected,finding,decisive:summary+' '+fresh,handoverObservation:'The frozen ring held '+oldest+'–'+newest+'. Its slot returns were '+returns.join(' / ')+'. '+fresh
  };
}
