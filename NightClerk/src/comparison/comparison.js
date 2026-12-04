import {assess,callFor,channelsFor,durationMs,makeRecords} from './model.js';
import {formFor} from './forms.js';

export function makeComparisonNight(seed) {
  return makeRecords(seed).map((record,i)=>{
    const reason=assess(record);
    const form=formFor(record,reason);
    // A fresh checked module takes over between duty intervals, regardless of
    // the previous call. This keeps a later slip usable after a current fault.
    form.checks[3].exhibit.receipt='Before this slip, the standby covered the change to drawer '+(i%2===0?'A':'B')+'. Three fresh input marks passed readback.';
    return {
      id:'comparison-'+(i+1),storyKey:'comparison-'+record.kind,family:record.kind,
      time:record.time,durationMs,channels:channelsFor(record),
      comparison:record,expected:callFor(reason),...form
    };
  });
}

function element(tag,className,text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=String(text);
  return node;
}

function paperPlot(exhibit) {
  const plot=element('div','cp-plot');
  plot.setAttribute('aria-hidden','true');
  for(const lane of exhibit.plot) {
    const row=element('div','cp-lane');
    row.append(element('span','cp-lane-name',lane.name));
    const track=element('span','cp-track');
    const points=lane.times || [];
    const intervals=lane.windows || [];
    if(!points.length && !intervals.length) {
      track.classList.add('cp-empty');
      track.textContent=lane.empty || 'No positions';
    }
    for(const t of points) {
      const mark=element('i','cp-punch');
      mark.style.left=100*t/durationMs+'%';
      track.append(mark);
    }
    for(const [lo,hi] of intervals) {
      const bar=element('i','cp-band');
      bar.style.left=100*lo/durationMs+'%';
      bar.style.width=100*(hi-lo)/durationMs+'%';
      track.append(bar);
    }
    row.append(track);
    plot.append(row);
  }
  const scale=element('div','cp-scale');
  scale.append(element('span','','0 ms'),element('span','',durationMs+' ms'));
  plot.append(scale);
  return plot;
}

export function mountComparisonExhibit(container,slip,readingId) {
  const exhibit=slip?.comparison && slip.checks.find(reading=>reading.id===readingId)?.exhibit;
  if(!exhibit) {container.replaceChildren();return;}
  const paper=element('figure','cp-ticket');
  const caption=element('figcaption','cp-caption',exhibit.title);
  paper.append(caption);
  if(exhibit.plot) paper.append(paperPlot(exhibit));
  const table=element('table','cp-sheet');
  table.setAttribute('aria-label',exhibit.title);
  const head=table.createTHead().insertRow();
  for(const title of exhibit.columns) {
    const cell=element('th','',title);
    cell.scope='col';
    head.append(cell);
  }
  const body=table.createTBody();
  for(const line of exhibit.rows) {
    const row=body.insertRow();
    line.forEach((value,i)=>{
      const cell=element(i===0?'th':'td','',value);
      if(i===0) cell.scope='row';
      row.append(cell);
    });
  }
  paper.append(table);
  if(exhibit.receipt) paper.append(element('div','cp-receipt',exhibit.receipt));
  container.replaceChildren(paper);
}

const annexNames={clock:'clock-transfer sheet',gate:'contact card',counter:'beat ledger',gain:'range card',coverage:'aperture register'};
const replies={
  bench:{
    file:'I found your envelope under routine work. I checked the instrument return and entered the packet with its service record.',
    watch:'I took your envelope off the watch shelf at dawn. The recorded bench work accounted for the strip, so I returned it to the service book.',
    wake:'I answered your page and took the instrument return down over the telephone. We could close the slip against the service book that night.'
  },
  field:{
    file:'I found the independent return during morning filing and called the scientist with the two original records.',
    watch:'I opened your envelope at first light. The independent return held up, so the scientist received the comparison on my morning call.',
    wake:'I took your page while both operators were still on duty. They kept their original records together with the clock comparison for the morning desk.'
  },
  fault:{
    file:'I opened the routine envelope at dawn and found the two failed live checks. I marked the recording interval for review.',
    watch:'I started the morning with your watch slip. The two failed live checks sent me straight to the bench to trace the affected interval.',
    wake:'Your page reached the bench during the shift. I could mark the last verified input and compare both failed readbacks while the crew was there.'
  },
  open:{
    file:'I lifted the packet from routine filing during the morning comparison. The evidence still left a question, so I opened a daylight work slip.',
    watch:'Your envelope was waiting on the watch shelf at first light. I kept the original readings and recorded exactly which comparison remained open.',
    wake:'I took your page and checked the returns with the night desk. The evidence left a question for daylight, and I entered it on the morning worklist.'
  }
};

export function comparisonReply(slip,call) {
  if(!slip?.comparison || !['file','watch','wake'].includes(call)) return null;
  const reason=assess(slip.comparison);
  const author=reason==='field'?'Ren · Duty scientist':reason==='open'?'Ari · Day operator':'Len · Instrument technician';
  return {author,note:replies[reason][call]+' The '+annexNames[slip.comparison.kind]+' stays attached.'};
}
