import {assess} from '../comparison/model.js';
import {formFor} from '../comparison/forms.js';

export const comparisonInstruments=[
  {id:'offset',name:'Clock offset',title:'Bring two clocks onto one scale',
    fixture:'The hut stamps two marks at 300 and 700 ms. Juniper uses a separate field pickup. Subtract the signed Juniper-minus-hut offset from each local stamp. Add the clock error to each absolute difference. Both worst cases must be at most 16 ms.',
    settings:[['nominal','Juniper 40 ms behind'],['ahead','Juniper 40 ms ahead'],['edge','Second mark at the limit'],['uncertain','Widen the clock error']]},
  {id:'gate',name:'Gate edges',title:'Measure the rise and the release',
    fixture:'The hut latch rises at 300 ms and falls at 740 ms. Compare both edge times separately. A switch routed into the hut must match both within 8 ms. The separate field strip has a 12 ms allowance at each edge.',
    settings:[['nominal','Full switch closure'],['edge','Switch at both limits'],['isolated','Route switch to spare load'],['field','Field at both limits'],['short','Field releases early']]},
  {id:'counter',name:'Beat counter',title:'Account for each missing beat',
    fixture:'The input tap counts eight beats 100 ms apart, starting at 140 ms. The archive omits beats 3 and 6. Compare their numbers with the gate permit. Two later eight-beat batches bypass the gate. Compare sent, delivered and stored counts on each batch.',
    settings:[['nominal','Permitted gaps'],['permit','Permit a different beat'],['short','First batch arrives short'],['one','One fresh storage loss'],['fault','Two fresh storage losses']]}
];
const signed=n=>(n>0?'+':'')+n;
const timingRow=(label,delta,uncertainty,limit)=>({label,target:'≤ '+limit+' ms',observed:(Math.abs(delta)+uncertainty)+' ms',match:Math.abs(delta)+uncertainty<=limit});

export function offsetTest(setting) {
  const hut=[300,700],offset=setting==='ahead'?40:-40;
  const raw=hut.map(n=>n+offset);
  if(setting==='edge'||setting==='uncertain') raw[1]+=12;
  const error=setting==='uncertain'?8:4;
  const record={kind:'clock',hut,offset,raw,error,source:'local',limit:16,serviceRoute:'load',punch:[]};
  const reason=assess(record),issued=formFor(record,reason);
  const receipt=issued.checks[1].exhibit.rows;
  const spans=raw.map((stamp,i)=>({label:'Mark '+(i+1),delta:stamp-offset-hut[i],error,limit:16}));
  return {plate:'residual',record,reason,spans,heading:'Corrected stamp minus hut',max:24,
    details:['Juniper stamps '+issued.checks[0].exhibit.rows[0].slice(1).join(' / '),
      'Offset '+signed(offset)+' ms · Corrected stamps '+receipt.map(r=>r[2]).join(' / ')+' · Clock error ±'+error+' ms'],
    rows:spans.map(s=>timingRow(s.label+' worst case',s.delta,error,16)),
    outcome:reason==='field'?'Both timing brackets fit':'Second timing bracket crosses the limit',flag:reason==='open',
    explanation:reason==='open'?'The second corrected stamp is 712 ms. Its 8 ms error bracket runs from 704 to 720 ms. The hut allows up to 716 ms, so the field timing remains unresolved.':
      setting==='edge'?'The second corrected stamp is 712 ms, 12 ms after the hut. Adding 4 ms of error reaches 16 ms exactly. The entire bracket fits.':
      'Subtract '+signed(offset)+' ms from each Juniper stamp to recover 300 and 700 ms. Center differences are zero. The remaining error permits a 4 ms difference in either direction.'};
}

export function gateTest(setting) {
  const hut=[300,740],field=setting==='field'||setting==='short';
  const edges=setting==='edge'?[308,732]:field?[308,716]:[...hut];
  const returnEdges=field?[312,setting==='short'?724:728]:[340,780];
  const record={kind:'gate',hut,edges,returnEdges,outpost:'field',serviceRoute:setting==='isolated'?'load':'input',limit:8,fieldLimit:12};
  const reason=assess(record),issued=formFor(record,reason);
  const spans=[['Switch',edges,8],['Field',returnEdges,12]].flatMap(([name,times,limit])=>
    hut.map((t,i)=>({label:name+' '+(i?'fall':'rise'),delta:times[i]-t,error:0,limit})));
  return {plate:'residual',record,reason,spans,heading:'Observed edge minus hut',max:48,
    details:['Switch stamps '+issued.checks[2].exhibit.rows.map(row=>row[2]).join(' / ')+' · '+issued.checks[2].value,
      'Field stamps '+issued.checks[0].exhibit.rows.map(row=>row[2]).join(' / ')+' · Independent pickup'],
    rows:spans.map(s=>timingRow(s.label,s.delta,0,s.limit)),
    outcome:reason==='bench'?'Shared hut switch accounts for the latch':reason==='field'?'Independent field strip fits':'Neither route explains both edges',flag:reason==='open',
    explanation:setting==='isolated'?'The switch times coincide with the hut, but its output goes to a separate load. Both independent field edges miss by 40 ms.':
      setting==='short'?'The switch releases 24 ms early. The field rise meets its 12 ms limit, but the field release is 16 ms early. Neither pair fits both ends.':
      setting==='field'?'The switch rise fits, but its release is 24 ms early. The independent field rise is 12 ms late and its fall is 12 ms early. Both field edges meet the inclusive limit.':
      setting==='edge'?'The switch rises 8 ms late and falls 8 ms early. Both edges meet their limits. Its shared connection can account for the whole hut shelf.':
      'The connected switch closes and opens at the two hut stamps. The separate field shelf begins and ends 40 ms later.'};
}

export function counterTest(setting) {
  const beats=Array.from({length:8},(_,i)=>140+100*i),missing=[3,6],permit=setting==='permit'?[3,5]:[3,6];
  const rounds=[0,1].map(i=>{
    const input=i===0&&setting==='short'?7:8;
    const loss=setting==='fault'?i+1:setting==='one'&&i===0?1:0;
    return {sent:8,input,stored:input-loss};
  });
  const record={kind:'counter',beats,missing,permit,rounds},reason=assess(record),issued=formFor(record,reason);
  const contact=issued.checks[2].exhibit.rows[0],trials=issued.checks[3].exhibit.rows;
  const rows=[{label:'Archived gaps',target:'Permit '+contact[1],observed:'Missing '+contact[0],match:contact[0]===contact[1]},
    ...trials.map(([n,sent,tap,stored])=>({label:'Fresh batch '+n,target:sent+' / '+sent+' / '+sent,
      observed:[sent,tap,stored].join(' / '),match:sent===tap&&tap===stored}))];
  return {plate:'beats',record,reason,rows,heading:'Archived train',details:[
    'Input beats '+issued.checks[0].exhibit.rows[0][1]+' · Archive beats '+issued.checks[0].exhibit.rows[1][1],
    'Permitted beats '+contact[1]+' · Fresh counts in sent / tap / stored order'],
    outcome:reason==='bench'?'Permitted gaps and two passing fresh batches':reason==='fault'?'Continuing archive loss verified':'Counter comparison remains open',flag:reason!=='bench',
    explanation:setting==='permit'?'The permit names two beats, but beat 5 survived and beat 6 disappeared. Equal counts do not explain the archived pattern. Both fresh batches pass.':
      setting==='short'?'Only seven of the first eight sent reached the tap. All seven were stored. That batch cannot verify the full path, and it supplies no evidence of storage loss.':
      setting==='one'?'The first complete input loses one beat after the tap. The second complete input passes. There is one fresh failure. Two are required to verify continuing loss.':
      setting==='fault'?'Both fresh batches arrive complete. The archive stores seven and then six out of eight. These immediate losses verify a continuing storage fault even though the earlier gaps had a permit.':
      'The gate actually blanked beats 3 and 6. These are exactly the archived gaps. Both unmasked batches deliver and store all eight beats.'};
}
