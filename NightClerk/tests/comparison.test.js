import assert from 'node:assert/strict';
import test from 'node:test';
import {makeComparisonNight,comparisonReply} from '../src/comparison/comparison.js';
import {assess} from '../src/comparison/model.js';

const number=value=>parseInt(String(value),10);
const numbers=value=>(String(value).match(/-?\d+/g)||[]).map(Number);
const pairFits=(a,b,limit)=>a.length===2 && b.length===2 && a.every((x,i)=>Math.abs(x-b[i])<=limit);

// Independently apply the published station worksheet using the visible exhibits.
// These decoders do not consult the generated record, its classifier or its ruling.
function visitorCall(slip) {
  const [out,clock,service,health]=slip.checks;
  const rows=reading=>reading.exhibit.rows;
  const active=service.value==='Shared hut input';
  switch(slip.family) {
    case 'clock': {
      const k=rows(service);
      if(active && k.every(row=>Math.abs(number(row[1])-number(row[2]))<=4)) return 'file';
      const packet=rows(out)[0];
      if(packet[0]!=='Juniper pickup') return 'watch';
      const offset=number(clock.value);
      const c=rows(clock);
      const bounded=c.every((row,i)=>{
        const corrected=number(packet[i+1])-offset;
        assert.equal(corrected,number(row[2]));
        return Math.abs(corrected-number(row[1]))+numbers(row[3])[0]<=16;
      });
      return bounded?'wake':'watch';
    }
    case 'gate':
      if(active && rows(clock).every(row=>number(row[3])<=8)) return 'file';
      return out.value==='Field input' && rows(out).every(row=>Math.abs(number(row[1])-number(row[2]))<=12)?'wake':'watch';
    case 'counter': {
      const trials=rows(health);
      if(trials.every(([,sent,tap,archive])=>sent===tap && archive<tap)) return 'wake';
      const [blanked,logged]=rows(service)[0];
      return blanked===logged && trials.every(([,sent,tap,archive])=>sent===tap && tap===archive)?'file':'watch';
    }
    case 'gain': {
      const meter=number(rows(out)[1][1]);
      const setting=rows(clock)[1][1];
      const onCard=rows(health).map(([,sample,reading])=>Math.abs(number(reading)-number(sample)*setting)<=2);
      if(onCard.every(b=>!b)) return 'wake';
      const observed=number(rows(service)[1][2]);
      return onCard.every(Boolean) && Math.abs(observed-meter*setting)<=2?'file':'watch';
    }
    case 'coverage': {
      const k=rows(service);
      if(active && k.every(row=>Math.abs(number(row[1])-number(row[2]))<=4)) return 'file';
      if(out.value!=='Juniper field sampler') return 'watch';
      const times=numbers(rows(out)[0][1]);
      const intervals=rows(clock);
      const coverage=intervals.every(row=>{
        const [needStart,needEnd]=numbers(row[1]);
        const [opened,closed]=numbers(row[2]);
        return opened<=needStart && closed>=needEnd;
      });
      const error=numbers(clock.value)[0];
      return coverage && pairFits(times,intervals.map(row=>number(row[0])),16-error)?'wake':'watch';
    }
    default: throw Error('No worksheet for '+slip.family);
  }
}

test('the public readings suffice for all 3,000 rulings across 600 reproducible nights',()=>{
  const outcomes=new Set(),orders=new Set(),clockSources=new Set();
  const clockCases={uncertain:0,mismatch:0,aligned:0};
  for(let seed=0;seed<600;seed++) {
    const night=makeComparisonNight(seed);
    assert.equal(night.length,5);
    assert.equal(new Set(night.map(s=>s.family)).size,5);
    assert.equal(new Set(night.map(s=>s.id)).size,5);
    orders.add(night.map(s=>s.family).join(' '));
    let prev=-1;
    for (const slip of night) {
      const [hr,min]=slip.time.split(':').map(Number);
      const afterDusk=(hr*60+min+240)%1440;
      assert.ok(afterDusk>prev);
      prev=afterDusk;
      assert.equal(slip.expected,visitorCall(slip),seed+' '+slip.family);
      outcomes.add(slip.family+':'+slip.expected);
      assert.deepEqual(slip.checks.map(c=>c.id),['outpost','clock','service','health']);
      for(const c of slip.checks) {
        assert.ok(c.result.length && c.label.length && c.value.length && c.exhibit.title.length);
        for(const row of c.exhibit.rows) {
          assert.equal(row.length,c.exhibit.columns.length);
          assert.ok(row.every(value=>value!==null && value!==undefined));
        }
      }
      for(const ch of slip.channels) {
        assert.equal(ch.samples.length,301);
        assert.ok(ch.samples.every(v=>Number.isFinite(v) && v>=0 && v<=1));
      }
      assert.ok(slip.finding && slip.decisive && !/undefined|NaN/.test(JSON.stringify(slip)));
      if(slip.family==='clock') {
        const r=slip.comparison;
        clockSources.add(r.source);
        if(r.source==='local') {
          const d=r.raw.map((t,i)=>Math.abs(t-r.offset-r.hut[i]));
          if(d.every(num=>num+r.error<=r.limit))clockCases.aligned++;
          else if(d.some(num=>num-r.error>r.limit))clockCases.mismatch++;
          else clockCases.uncertain++;
        }
      }
    }
  }
  assert.equal(outcomes.size,15);
  assert.ok(orders.size>105);
  assert.deepEqual(clockSources,new Set(['local','relay','empty']));
  for(const n of Object.values(clockCases)) assert.ok(n>0);
});

test('the exact timing allowance is accepted, while an uncertain or copied pair stays open',()=>{
  const record={kind:'clock',hut:[200,700],offset:50,error:4,limit:16,source:'local',raw:[262,762],serviceRoute:'load',punch:[200,700]};
  assert.equal(assess(record),'field');
  assert.equal(assess({...record,raw:[263,762]}),'open');
  assert.equal(assess({...record,error:17,raw:[250,750]}),'open');
  assert.equal(assess({...record,source:'relay'}),'open');
  assert.equal(assess({...record,source:'empty',raw:[] }),'open');
  assert.equal(assess({...record,serviceRoute:'input',punch:[204,696]}),'bench');
  assert.equal(assess({...record,serviceRoute:'input',punch:[205,696]}),'field');
});

test('both switch edges must fit the appropriate connected input',()=>{
  const r={kind:'gate',hut:[100,500],edges:[108,492],serviceRoute:'input',outpost:'field',returnEdges:[112,488],limit:8,fieldLimit:12};
  assert.equal(assess(r),'bench');
  assert.equal(assess({...r,edges:[108,491]}),'field');
  assert.equal(assess({...r,serviceRoute:'load'}),'field');
  assert.equal(assess({...r,serviceRoute:'load',returnEdges:[112,487]}),'open');
  assert.equal(assess({...r,serviceRoute:'load',outpost:'reference'}),'open');
});

test('the archive and gain tests require two current misses for a verified ongoing fault',()=>{
  const good={sent:8,input:8,stored:8};
  const lost={sent:8,input:8,stored:7};
  const c={kind:'counter',missing:[2,3],permit:[2,3],rounds:[good,good]};
  assert.equal(assess(c),'bench');
  assert.equal(assess({...c,permit:[2]}),'open');
  assert.equal(assess({...c,rounds:[lost,good]}),'open');
  assert.equal(assess({...c,rounds:[lost,lost]}),'fault');
  assert.equal(assess({...c,rounds:[lost,{sent:8,input:7,stored:7}]}),'open');
  const g={kind:'gain',signal:12,south:3,peak:38,limit:2,checks:[{meter:12,stored:34},{meter:12,stored:38}]};
  assert.equal(assess(g),'bench');
  assert.equal(assess({...g,peak:39}),'open');
  assert.equal(assess({...g,checks:[{meter:12,stored:33},g.checks[1]]}),'open');
  assert.equal(assess({...g,checks:[{meter:12,stored:33},{meter:12,stored:39}]}),'fault');
});

test('exposure must cover both entire timing brackets, including their edges',()=>{
  const r={kind:'coverage',hut:[200,800],error:8,limit:16,wire:'field',windows:[[192,208],[792,808]],punch:[200,800],serviceRoute:'load',retained:[192,808]};
  assert.equal(assess(r),'field');
  for(const change of [{windows:[[192,207],[792,808]]},{retained:[192]},{retained:[191,808]},{wire:'relay'}])
    assert.equal(assess({...r,...change}),'open');
  assert.equal(assess({...r,serviceRoute:'input'}),'bench');
});

test('traces, counts and endpoints agree with the measured records',()=>{
  for(let seed=0;seed<100;seed++) for(const s of makeComparisonNight(seed)) {
    const r=s.comparison;
    const [north,south]=s.channels.map(c=>c.samples);
    if(r.kind==='gate'){
      assert.ok(north[r.hut[0]/4]>north[r.hut[0]/4-1]);
      assert.ok(north[r.hut[1]/4]<north[r.hut[1]/4-1]);
    } else if(r.kind==='counter'){
      r.beats.forEach((t,i)=>{
        assert.ok(north[t/4]>.65);
        assert.equal(south[t/4]>.6,!r.missing.includes(i+1));
      });
      assert.ok(r.permit.every(beat=>r.missing.includes(beat)));
    } else if(r.kind==='gain'){
      assert.equal(Math.round(100*north[r.hut[1]/4]),r.signal*r.north);
      assert.equal(Math.round(100*south[r.hut[1]/4]),r.peak);
    } else {
      for(const lane of [north,south]) {
        for(const t of r.hut) assert.ok(lane[t/4]>lane[t/4-1] && lane[t/4]>lane[t/4+1]);
        assert.ok(lane[r.hut[0]/4]>lane[r.hut[1]/4]);
      }
      if(r.kind==='coverage' && r.wire==='field')
        for(const t of r.retained) assert.ok(r.windows.some(([lo,hi])=>lo<=t && t<=hi));
    }
  }
});

test('boundary seeds reproduce, records stay isolated, and the actual signed call selects its reply',()=>{
  for (const seed of [0,0xffffffff,0x80000000,41207]) {
    const first=makeComparisonNight(seed);
    assert.deepEqual(makeComparisonNight(seed),first);
    for(const s of first) {
      const replies=['file','watch','wake'].map(call=>comparisonReply(s,call));
      assert.equal(new Set(replies.map(r=>r.note)).size,3);
      assert.ok(replies.every(r=>r.author.length && r.note.length));
    }
    first[0].channels[0].samples[0]=10;
    assert.notEqual(makeComparisonNight(seed)[0].channels[0].samples[0],10);
  }
  assert.equal(comparisonReply({storyKey:'duty-only'},'wake'),null);
  for(const s of [-1,2**32,2.5,'123',NaN]) assert.throws(()=>makeComparisonNight(s),RangeError);
});

test('C-00SABLE separates selected routes from possible routes and reports its measured outcomes at dawn',()=>{
  const slips=makeComparisonNight(parseInt('00SABLE',36));
  const [gate,counter,gain,clock,coverage]=slips;
  assert.deepEqual(slips.map(s=>s.family),['gate','counter','gain','clock','coverage']);
  for(const [i,slip] of slips.entries()) {
    const receipt=slip.checks[3].exhibit.receipt;
    assert.ok(receipt.includes('Before the '+slip.time+' event'));
    assert.ok(receipt.includes('marks sent into drawer '+(i%2?'B':'A')+' were read back from it'));
  }
  assert.deepEqual(gain.checks[1].exhibit.rows.map(row=>row[1]),[3,3]);
  assert.doesNotMatch(gain.entry,/different ranges/i);
  assert.equal(clock.checks[2].value,'Isolated test load');
  assert.match(clock.checks[2].exhibit.title,/Isolated test load/);
  assert.match(clock.checks[3].exhibit.title,/possible routes/);
  assert.ok(clock.checks[3].exhibit.rows.some(([route,end])=>route==='Key on isolated load' && end==='Test load only'));
  const cases=[
    [gate,/1800 ms \/ 1800 ms.*8 ms.*no timed field/, 'Ari'],
    [counter,/missed beat 3.*no beats.*8 of 8 received.*8 of 8 received/, 'Ari'],
    [gain,/16 mV.*48 div.*±2 div.*40 div.*40 div and 40 div/, 'Len'],
    [clock,/32 ms \/ 32 ms.*16 ms/, 'Ari'],
    [coverage,/Hut replay link retained 2 marks.*0 of the two timing intervals/, 'Ari']
  ];
  for(const [slip,measurement,author] of cases) {
    for(const call of ['file','watch','wake']) {
      const reply=comparisonReply(slip,call);
      assert.match(reply.note,measurement);
      assert.match(reply.author,new RegExp('^'+author));
    }
  }
  assert.equal(comparisonReply(clock,'unsigned'),null);
  assert.deepEqual(comparisonReply({comparison:clock.comparison},'watch'),comparisonReply(clock,'watch'));
});
