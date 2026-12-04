import {buildChangeoverRecords,infer,stageNames} from './route.js';
import {changeoverPapers} from './papers.js';

const stages=['opening','patch','splice','acceptance','relief'];
const entries=[
  'Inez takes the Juniper keys. The first strip and a carbon from the blue courier book arrive together. A roll can be printed at Juniper from either side of the line.',
  'There are two places for signatures on the patch card. Inez has sent down the carbon against the next hut strip. Trace which plug actually carried the paper.',
  'Inez unscrews the tin for the used roll. The hut catches two downward cuts while the courier waits by the paper drum.',
  'Len’s stamp comes back on a fresh length of paper. The acceptance line names the work it covers. Four marks have reached the hut.',
  'Sol signs in beside Inez at the east window. The blue book, the key and the last return cross the counter with the three-mark hut strip.'
];

function traces(r) {
  const down=r.polarity==='Down';
  const durationMs=1600;
  const channels=['North head','South head'].map((label,channel)=>{
    const baseline=down?(channel ? .69 : .83):(channel ? .12 : .19);
    const samples=Array.from({length:durationMs/4+1},(_,index)=>{
      const ms=index*4;
      const height=Math.max(...r.marks.map((center,i)=>{
        const width=ms<center?32+8*((r.slot+i)%3):76+12*((channel+i)%3);
        const distance=Math.min(1,Math.abs(ms-center)/width);
        const amplitude=(channel ? .40 : .60)*(1-.085*((i+r.slot)%3));
        return amplitude*(1+Math.cos(distance*Math.PI))/2;
      }));
      return Number((baseline+(down?-height:height)).toFixed(6));
    });
    return {id:channel?'south':'north',label,samples};
  });
  const shape=down?'downward notches':'upward crests';
  return {durationMs,channels,traceNote:'Both hut heads show '+shape+' at '+r.marks.join(', ')+' ms from strip opening. The two pens share the hut station.'};
}

function fieldGaps(r) {
  return r.paper.map((raw,i)=>Math.abs(raw-r.offset-r.marks[i]));
}

function verdict(r,reason) {
  if(reason==='fault') return {
    expected:'wake',finding:'The running continuous archive is losing fresh input.',
    decisive:'The independent tap counted all four lamps twice. The '+r.archiveDrawer+' archive returned '+r.tests[0].archive+' and '+r.tests[1].archive+' from those same batches. That live loss threatens later records, even with a surviving fast strip.'
  };
  if(reason==='test') return {
    expected:'file',finding:'The connected work key accounts for both hut traces.',
    decisive:'Len’s key fed both heads and the contact writer stamped '+r.key.join(', ')+' ms. Every hut deflection falls within the 4 ms bench allowance. Both fresh archive trials returned in full.'
  };
  if(reason==='field') return {
    expected:'wake',finding:'A separately wired field sheet supports the hut event.',
    decisive:r.roll+' took the sealed Juniper pickup. After clock correction its marks differ from the hut by '+fieldGaps(r).join(', ')+' ms in order. Even with the 4 ms clock error each stays within 12 ms. The work key cannot account for the strip. Its cause is still open.'
  };
  let gap;
  if(!r.roll) gap='The blue book shows an empty drum bed. No sheet exists for this interval, so nobody can report what the field head saw.';
  else if(r.source==='Hut replay') {
    const action=r.log.findLast(e=>/^(Selector sealed|Held for|Request withdrawn)/.test(e.entry));
    const patch=action.entry.startsWith('Held')?'The '+action.time+' hold left the plug in place. ':
      action.entry.startsWith('Request withdrawn')?'The '+action.time+' withdrawal left the plug in place. ':'';
    gap=patch+r.roll+' was printed at Juniper from the sealed hut replay line. Its matching stamps trace back to the original hut recorder.';
  }
  else if(r.guards!=='Both') gap='The roll took the separate Juniper pickup, but it has only an opening guard. The crew cannot place this sheet against the hut strip within the required time bound.';
  else if(!r.paper.length) gap='The guarded Juniper sheet covers the whole interval on the field pickup and carries no marks. It supplies a real quiet return for this window.';
  else if(r.paper.length!==r.marks.length) gap='The guarded field pickup has '+r.paper.length+' of the '+r.marks.length+' marks required for a complete timing comparison.';
  else gap='The guarded pickup marks differ from the hut marks by '+fieldGaps(r).join(', ')+' ms after correction. The allowance including clock error is 12 ms.';
  return {expected:'watch',finding:'The hut strip stays open for daylight review.',decisive:gap+' No connected work ticket explains the hut marks, and both fresh archive trials passed.'};
}

export function makeChangeoverNight(seed) {
  return buildChangeoverRecords(seed).map(r=>{
    const reason=infer(r);
    return {
      id:'juniper-'+(r.slot+1),family:'juniper-'+stages[r.slot],storyKey:'changeover-'+stages[r.slot],
      changeover:true,changeLog:r.log,title:stageNames[r.slot],time:r.time,entry:entries[r.slot],
      ...traces(r),checks:changeoverPapers(r),...verdict(r,reason)
    };
  });
}

function watchReply(slip) {
  const courier=Object.fromEntries(slip.checks.find(c=>c.id==='outpost').exhibit.rows);
  const ledger=Object.fromEntries(slip.checks.find(c=>c.id==='clock').exhibit.rows);
  if(courier['Carrier stamps (ms)']==='No sheet') return 'I put the empty clip beside the splice carbon. An empty paper bed leaves a gap in the record.';
  if(courier['Running seal'].includes('sealed on Hut replay')) return 'I kept the local roll with the hut original. The selector receipt tells the next clerk why the same marks turned up twice.';
  if(ledger['Guard return']!=='Both') return 'I tagged the field roll with its opening guard. Without the closing guard the next clerk cannot put those sheets on a common clock.';
  if(courier['Carrier stamps (ms)']==='No marks') return 'I kept the quiet field sheet between both guards. Juniper had paper in that interval and its pen left no mark.';
  return 'I kept the field sheet beside the hut strip. The guard-clock worksheet shows exactly where the two mark trains fail the timing comparison.';
}

export function changeoverReply(slip,call) {
  const archive=slip.checks.find(c=>c.id==='health');
  const loss=archive.exhibit.rows.every(row=>Number(row[3])<Number(row[2]));
  const action=loss?'archive':slip.expected;
  const responses={
    archive:{
      file:'I found both short lamp returns in the file at handover. The tap had counted every lamp. We needed a live archive call while the drawer was losing marks.',
      watch:'The watchlist kept both counts for me. The second short batch had already established that the running drawer was losing input on your shift.',
      wake:'I took the call with both lamp tallies in front of me. We had a working fast strip and a failing continuous drawer to attend to on the same bench.'
    },
    wake:{
      file:'I lifted the roll out of the routine file. Its pickup seal and both guard stamps belong with the hut marks. We had two paths to put to the scientist.',
      watch:'I could reconstruct the pair from the watchlist. The sealed pickup and both guards were already there when you signed.',
      wake:'I answered with the blue book open. Between the selector seal and the corrected times, we could pair the field paper with the hut strip and leave the cause open.'
    },
    file:{
      file:'I filed the contact carbon against the hut strip. Every key stroke has its paired pen mark, and the work ticket carries the live socket entry.',
      watch:'I matched the watchlist strip to Len’s contact carbon. The ticket already put the key on both hut heads for every mark.',
      wake:'I opened the work book at the call. Its key destination and contact times already accounted for the paired strip.'
    },
    watch:{
      file:'I reopened the filed strip. The work key still leaves the hut marks unexplained.',
      watch:watchReply(slip),
      wake:'I took down the hut marks. The papers do not establish a matching field train, and the two live archive batches both read back in full.'
    }
  };
  const author=loss?'Len · archive bench':slip.storyKey==='changeover-relief'?'Sol · relief desk':'Inez · Juniper';
  return {author,note:'Docket '+slip.time+'. '+responses[action][call]};
}
