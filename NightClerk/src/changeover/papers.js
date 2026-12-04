import {reading} from '../extra-duty/record.js';

const list=marks=>marks.join(', ');
const signed=n=>(n<0?'':'+')+n;
const cells=['Entry','Carbon copy'];

function outpost(r) {
  const seal=r.log.findLast(event=>event.entry.startsWith('Selector sealed on '));
  const onPaper=r.paper===null?'No sheet':r.paper.length?list(r.paper):'No marks';
  const returnText=r.roll
    ? 'The sheet came off the Juniper drum. Its input comes from the last sealed selector. A work request alone moves no plug.'
    : 'The courier brought the empty clip. No sheet survives from this interval.';
  return reading('outpost',r.roll?r.roll+' · retained roll':'Empty return clip',returnText,
    'Blue courier book',cells,[
      ['Running seal',seal.time+' · '+seal.entry],
      ['Input legend','Juniper pickup has its own field head and clock. Hut replay copies the hut marks with their original hut time tags.'],
      ['Carrier',r.roll||'No roll mounted'],
      ['Paper span',r.roll?'Unbroken, from one edge of the strip to the other':'Missing throughout'],
      ['Carrier stamps (ms)',onPaper],
      ...r.log.map(event=>['Log · '+event.time,event.entry])
    ]);
}

function clock(r) {
  const paired=r.guards==='Both';
  const status=paired?'Two guard stamps':r.guards==='Opening only'?'One guard stamp':'No sheet to bracket';
  const note=paired?'Both guard stamps bound clock error across the strip.':
    r.guards==='Opening only'?'Only the opening guard printed. Drift during the strip is unbounded.':'The clock ledger has no guard return for this strip.';
  return reading('clock',status,note,'Guard-clock comparison',cells,[
    ['Hut stamps (ms)',list(r.marks)],
    ['Guard return',r.guards],
    ['Juniper minus hut',r.guards==='No paper'?'Unmeasured':signed(r.offset)+' ms at opening'],
    ['Error after correction',paired?'At most '+r.uncertainty+' ms throughout':'Unbounded'],
    ['Timing rule','For a Juniper pickup sheet, subtract the signed offset from each stamp. Count every hut mark once in order. Each absolute difference plus the clock error must be at most '+r.limit+' ms.']
  ]);
}

function service(r) {
  const connected=r.servicePath==='Both hut heads';
  const note=connected?'The work key feeds the two hut heads together. The key writer keeps its own contact record on hut time.':
    r.key.length?'The work key was on a spare load. Neither hut head took its output.':
      'The work key was disconnected and the socket seal was intact for the strip.';
  return reading('service',r.servicePath,note,'Len’s key ticket',cells,[
    ['Key destination',r.servicePath],
    ['Contact stamps (hut ms)',r.key.length?list(r.key):'No contacts'],
    ['Zero','Strip opening. Negative stamps preceded the strip.'],
    ['Test shape',connected?'Each contact makes one '+r.polarity.toLowerCase()+'ward deflection on each hut head. The field pickup receives none.':
      r.key.length?'The contacts printed on the spare load only. The key was isolated from both hut heads and the field pickup.':'The disconnected key supplied no signal to the hut or field pickup.'],
    ['Bench allowance','One recorded contact per hut mark, in order, within 4 ms.']
  ]);
}

function health(r) {
  const trialRows=r.tests.map((trial,i)=>['Fresh trial '+(i+1),String(trial.sent),String(trial.tap),String(trial.archive)]);
  return reading('health','Continuous archive · '+r.archiveDrawer+' drawer',
    'At this slip’s bell Len ran two fresh batches through the live continuous archive. A separate input tap counted delivered lamps. The fast hut strip survives on a separate recorder.',
    'Live lamp readback',['Batch','Sent','Input tap','Archive'],trialRows);
}

export function changeoverPapers(record) {
  return [outpost(record),clock(record),service(record),health(record)];
}
