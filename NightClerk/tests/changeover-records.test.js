import test from 'node:test';
import assert from 'node:assert/strict';
import {makeChangeoverNight,changeoverReply} from '../src/changeover/records.js';

const fields=(slip,id)=>Object.fromEntries(slip.checks.find(c=>c.id===id).exhibit.rows);
const batchRows=slip=>slip.checks.find(c=>c.id==='health').exhibit.rows;
const stamps=text=>text.match(/[+-]?\d+/g)?.map(Number)||[];
const minutes=time=>{
  const [hr,min]=time.split(':').map(Number);
  return ((hr+6)%24)*60+min;
};

// Reconstruct the running hardware from signed entries. A request, counterfoil
// for the paper drive, or change of clerk is a separate operation.
function hardware(log) {
  let feed,roll=null;
  for(const {entry} of log) {
    const wired=/^Selector sealed on (Juniper pickup|Hut replay)\./.exec(entry);
    const spool=/^Roll (J-\d+) (mounted|lifted)\./.exec(entry);
    if(wired) feed=wired[1];
    if(spool) {
      if(spool[2]==='lifted') assert.equal(roll,spool[1]);
      roll=spool[2]==='mounted'?spool[1]:null;
    }
  }
  return {feed,roll};
}

// Use only the visitor's carbon copies and the accumulated book. No generator
// state, expected ruling, crew note or decisive explanation enters this reading.
function readPapers(slip) {
  const paper=fields(slip,'outpost'), clock=fields(slip,'clock'), service=fields(slip,'service');
  const {feed,roll}=hardware(slip.changeLog);
  const actual=paper['Carrier stamps (ms)'];
  const local=stamps(actual);
  const hut=stamps(clock['Hut stamps (ms)']);
  const rawKey=stamps(service['Contact stamps (hut ms)']);
  const loss=batchRows(slip).every(([,sent,tap,kept])=>+sent===+tap && +kept<+tap);
  const fits=(raw,offset,error,allowance)=>raw.length===hut.length && raw.every((ms,i)=>Math.abs(ms-offset-hut[i])+error<=allowance);
  if(loss) return 'wake';
  if(service['Key destination']==='Both hut heads' && fits(rawKey,0,0,4)) return 'file';
  if(!roll || feed!=='Juniper pickup' || clock['Guard return']!=='Both') return 'watch';
  const [offset]=stamps(clock['Juniper minus hut']);
  const [bound]=stamps(clock['Error after correction']);
  return fits(local,offset,bound,12)?'wake':'watch';
}

test('the four public papers reproduce every ruling and a title permits every call',()=>{
  const byStage=Array.from({length:5},()=>new Set());
  const covered=new Set();
  for(let seed=0;seed<384;seed++) {
    const night=makeChangeoverNight(seed);
    let previous=[];
    let previousMinute=-1;
    let previousFault=false;
    for(const [slot,slip] of night.entries()) {
      assert.equal(slip.changeover,true);
      assert.deepEqual(slip.checks.map(check=>check.id),['outpost','clock','service','health']);
      for(const {value,result,exhibit} of slip.checks){
        assert.ok(value.length && result.length && exhibit.title.length);
        assert.ok(exhibit.rows.every(row=>row.length===exhibit.columns.length && row.every(v=>typeof v==='string' && v.length)));
      }
      assert.equal(readPapers(slip),slip.expected,`seed ${seed}, ${slip.time}`);
      byStage[slot].add(slip.expected);
      const stamp=minutes(slip.time);
      assert.ok(stamp>previousMinute);
      assert.deepEqual(slip.changeLog.slice(0,previous.length),previous);
      const updates=slip.changeLog.slice(previous.length);
      assert.ok(updates.length>0);
      let last=previousMinute;
      for(const event of updates) {
        assert.ok(minutes(event.time)>last && minutes(event.time)<=stamp);
        last=minutes(event.time);
      }
      assert.equal(updates.some(e=>e.entry.includes('replaced the continuous archive')),previousFault);
      previousFault=batchRows(slip).every(([,sent,tap,kept])=>sent===tap && +kept<+tap);
      previousMinute=stamp;
      previous=slip.changeLog;
      const {roll,feed}=hardware(previous);
      const out=fields(slip,'outpost'), clock=fields(slip,'clock');
      assert.equal(out.Carrier,roll||'No roll mounted');
      const seal=previous.findLast(e=>e.entry.startsWith('Selector sealed on '));
      assert.equal(out['Running seal'],seal.time+' · '+seal.entry);
      assert.deepEqual(slip.checks[0].exhibit.rows.filter(([label])=>label.startsWith('Log · ')),
        slip.changeLog.map(event=>['Log · '+event.time,event.entry]));
      const raw=out['Carrier stamps (ms)'];
      assert.equal(raw==='No sheet',roll===null);
      assert.equal(clock['Guard return']==='No paper',roll===null);
      if(roll && feed==='Hut replay') assert.equal(raw,clock['Hut stamps (ms)']);
      if(!roll) covered.add('empty drum');
      if(raw==='No marks' && clock['Guard return']==='Both' && feed==='Juniper pickup') covered.add('timed negative');
      if(raw==='No marks' && clock['Guard return']==='Opening only') covered.add('unplaced negative');
      if(previousFault && fields(slip,'service')['Key destination']==='Both hut heads' && fields(slip,'service')['Contact stamps (hut ms)']===clock['Hut stamps (ms)']) covered.add('fault despite accounted signal');
      if(updates.some(e=>e.entry.startsWith('Held for'))) covered.add('held');
      if(updates.some(e=>e.entry.startsWith('Request withdrawn.'))) covered.add('withdrawn');
      if(slot>0 && updates.some(e=>e.entry.startsWith('Selector sealed on '))) covered.add('signed change');
      assert.ok(slip.decisive.length>60 && slip.finding.length>20);
    }
  }
  for(const calls of byStage) assert.deepEqual([...calls].sort(),['file','wake','watch']);
  assert.deepEqual([...covered].sort(),['empty drum','fault despite accounted signal','held','signed change','timed negative','unplaced negative','withdrawn'].sort());
});

test('the traces have exactly their printed crests or troughs and remain normalized',()=>{
  for(const seed of [0,1,72,41207,0x80000000,0xffffffff]) {
    const night=makeChangeoverNight(seed);
    assert.deepEqual(night,makeChangeoverNight(seed));
    assert.equal(new Set(night.map(s=>s.id)).size,5);
    for(const [i,slip] of night.entries()) {
      const raw=fields(slip,'clock')['Hut stamps (ms)'];
      assert.ok(slip.traceNote.includes(raw));
      assert.equal(slip.channels.length,2);
      for(const channel of slip.channels) {
        const samples=channel.samples;
        const step=slip.durationMs/(samples.length-1);
        const marks=[];
        samples.forEach((value,n)=>{
          assert.ok(Number.isFinite(value) && value>=0 && value<=1);
          const extremum=i===2?value<samples[n-1]&&value<samples[n+1]:value>samples[n-1]&&value>samples[n+1];
          if(extremum) marks.push(n*step);
        });
        assert.deepEqual(marks,stamps(raw));
      }
      const replies=['file','watch','wake'].map(call=>changeoverReply(slip,call));
      assert.ok(replies.every(r=>r.author.length>0 && r.note.includes(slip.time)));
      assert.equal(new Set(replies.map(r=>r.note)).size,3);
    }
    night[0].changeLog[0].entry='Locally marked';
    assert.notEqual(night[1].changeLog[0].entry,'Locally marked');
  }
  for(const seed of [-1,4294967296,NaN,'72',1.25]) assert.throws(()=>makeChangeoverNight(seed),RangeError);
});

test('one signed sequence links an aborted transfer, absent spool, accepted pickup, then a live failure',()=>{
  const night=makeChangeoverNight(72);
  assert.deepEqual(night.map(s=>s.time),['20:39','22:21','00:22','02:39','04:42']);
  assert.deepEqual(night.map(s=>s.expected),['watch','watch','file','wake','wake']);
  assert.deepEqual(night.map(s=>hardware(s.changeLog)),[
    {feed:'Hut replay',roll:'J-28'},{feed:'Hut replay',roll:'J-28'},
    {feed:'Hut replay',roll:null},{feed:'Juniper pickup',roll:'J-29'},{feed:'Juniper pickup',roll:'J-29'}
  ]);
  assert.match(night[0].decisive,/original hut recorder/);
  assert.match(night[3].decisive,/clock error/);
  assert.match(night[4].decisive,/live loss/);
});

test('the inclusive field timing allowance includes clock error on each stamp',()=>{
  const inside=makeChangeoverNight(7)[3];
  const outside=makeChangeoverNight(31)[1];
  for(const [slip,gap,call] of [[inside,8,'wake'],[outside,12,'watch']]) {
    const paper=fields(slip,'outpost'), clock=fields(slip,'clock');
    assert.equal(hardware(slip.changeLog).feed,'Juniper pickup');
    assert.equal(clock['Guard return'],'Both');
    const local=stamps(paper['Carrier stamps (ms)']);
    const offset=stamps(clock['Juniper minus hut'])[0];
    const hut=stamps(clock['Hut stamps (ms)']);
    assert.equal(hut.length,local.length);
    assert.ok(local.every((stamp,i)=>Math.abs(stamp-offset-hut[i])===gap));
    assert.equal(clock['Error after correction'],'At most 4 ms throughout');
    assert.equal(slip.expected,call);
  }
});
