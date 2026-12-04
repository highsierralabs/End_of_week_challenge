import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {makeNight} from '../../src/cases.js';
import {ORDERS, randomSource} from '../../src/core.js';
import {getExhibit} from '../../src/exhibits/exhibit.js';
import {witnessTicket} from '../../src/witness/tickets.js';
import {peakOf} from '../../src/recorder.js';

// blind RUN creates sheets and a blank judgements.json. Complete each row
// before running compare RUN. For a revision, blind NEW_RUN ORIGINAL_SAMPLE
// reuses the same sampled nights and sheet order without reusing the old output.
const [mode, run, sample] = process.argv.slice(2);
const validName = name => /^[a-z0-9][a-z0-9-]{0,60}$/.test(name ?? '');
if (!['blind','compare'].includes(mode) || !validName(run) || (sample!==undefined && (mode!=='blind' || !validName(sample)))) {
  throw Error('Usage: node scripts/qa/incident-audit.mjs blind RUN [SAMPLE] | compare RUN');
}
const root = new URL('../../shots/incident-audit/', import.meta.url);
const folder = new URL(run+'/', root);
const digest = text => createHash('sha256').update(text).digest('hex');
const json = value => JSON.stringify(value,null,2)+'\n';
const file = name => new URL(name,folder);
const saved = mode==='compare' ? JSON.parse(await readFile(file('judgements.json'),'utf8')) : null;
const sampleName = saved?.sample ?? sample ?? run;

function sampleCases() {
  const random = randomSource(parseInt(digest(sampleName).slice(0,8),16));
  const cases = new Map();
  for (let trial=0; trial<1024 && cases.size<18; trial++) {
    const seed = Math.floor(random()*0x100000000);
    for (const [slot,slip] of makeNight(seed).entries()) {
      if (!cases.has(slip.storyKey)) cases.set(slip.storyKey,{slip,seed,slot});
    }
  }
  if (cases.size!==18) throw Error('Could not sample the 18 original incidents.');
  const rows = [...cases.values()];
  for (let i=rows.length-1; i>0; i--) {
    const j = Math.floor(random()*(i+1));
    [rows[i],rows[j]] = [rows[j],rows[i]];
  }
  return rows.map((row,i)=>({...row,id:String(i+1).padStart(2,'0')}));
}

function sheet({id,slip}) {
  const text = ['# Sheet '+id+' · '+slip.time, '', slip.title, slip.entry,
    'Capture: '+slip.durationMs+' ms. '+slip.traceNote];
  for (const channel of slip.channels) {
    const peak = peakOf(channel.samples);
    text.push(channel.label+' maximum: '+peak.value.toFixed(3)+' at '+Math.round(peak.fraction*slip.durationMs)+' ms.');
  }
  for (const check of slip.checks) {
    text.push('', '## '+check.label+' · '+check.value, '',check.result);
    if (check.id==='outpost') {
      const ticket = witnessTicket(slip);
      text.push([ticket.stock,ticket.input,ticket.clock].join(' / '),ticket.observation);
      if (ticket.register) text.push([ticket.register,ticket.returnMark].filter(Boolean).join(' → '));
      if (ticket.marks.length) {
        const relay=ticket.form==='relay';
        text.push('Hut ms / '+(relay?'relay ms':'local paper ms (nearest '+ticket.divisionMs+' ms)')+': '+
          ticket.marks.map(m=>Math.round(m.hutMs)+' / '+Math.round(relay?m.displayMs:m.paperMs)+(m.relativeHeight==='lower'?' (lower)':'')).join('; '));
      }
    } else {
      const paper = getExhibit(slip,check.id);
      if (paper) text.push(paper.period,...paper.rows.map(row=>row.join(' — ')));
    }
  }
  return text.join('\n')+'\n';
}

const rows = sampleCases();
const packet = '# Original incident review\n\n'+ORDERS.map(order=>order.label+': '+order.rule).join('\n')+
  '\n\nAll times and traces are synthetic. The companion samples.json contains the values inspectable on the recorder.\n\n'+
  rows.map(sheet).join('\n---\n\n');
const samples = json(rows.map(({id,slip})=>({id,durationMs:slip.durationMs,channels:slip.channels})));
const fingerprint = digest(packet+samples);
if (mode==='blind') {
  await mkdir(root,{recursive:true});
  await mkdir(folder);
  const judgements = {sample:sampleName, fingerprint, priorExposure:'', decisions:rows.map(({id})=>({id,call:'',evidence:'',couldChange:'',concerns:''}))};
  await Promise.all([
    writeFile(file('sheets.md'),packet),
    writeFile(file('samples.json'),samples),
    writeFile(file('judgements.json'),json(judgements))
  ]);
  console.log('Prepared 18 evidence sheets in '+folder.pathname+'. Record decisions in judgements.json before comparison.');
} else {
  const judgements = saved;
  if (fingerprint!==judgements.fingerprint ||
      fingerprint!==digest(await readFile(file('sheets.md'),'utf8')+await readFile(file('samples.json'),'utf8'))) {
    throw Error('Evidence changed since preparation. Use a new run to review the revised station.');
  }
  const {decisions} = judgements;
  if (!judgements.priorExposure?.trim() || !Array.isArray(decisions) || decisions.length!==rows.length ||
      rows.some(({id},i)=>decisions[i]?.id!==id || !ORDERS.some(order=>order.id===decisions[i].call) ||
        !decisions[i].evidence?.trim() || !decisions[i].couldChange?.trim())) {
    throw Error('Record prior exposure and one call, evidence and change condition for each sheet before comparing.');
  }
  const {crewReply} = await import('../../src/day-crew/reply.js');
  const comparisons = rows.map(({slip,seed,slot},i)=>{
    const decision = decisions[i];
    const replies = Object.fromEntries(ORDERS.map(({id})=>[id,crewReply(slip,id)]));
    return {story:slip.storyKey,seed,slot:slot+1,...decision,expected:slip.expected,
      agrees:decision.call===slip.expected,finding:slip.finding,decisive:slip.decisive,replies};
  });
  await writeFile(file('comparison.json'),json({fingerprint,priorExposure:judgements.priorExposure,comparisons}),{flag:'wx'});
  console.log(comparisons.filter(row=>row.agrees).length+'/18 calls agree. Rulings and day-crew replies are now in comparison.json.');
}
