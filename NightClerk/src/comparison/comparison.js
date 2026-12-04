import {assess,callFor,channelsFor,durationMs,makeRecords} from './model.js';
import {formFor} from './forms.js';

export function makeComparisonNight(seed) {
  return makeRecords(seed).map((record,i)=>{
    const reason=assess(record);
    const form=formFor(record,reason);
    // A fresh checked module takes over between duty intervals, regardless of
    // the previous call. This keeps a later slip usable after a current fault.
    const drawer=i%2===0?'A':'B';
    form.checks[3].exhibit.receipt='Before the '+record.time+' event, the standby covered the change to drawer '+drawer+'. At changeover, three marks sent into drawer '+drawer+' were read back from it. This receipt covers that drawer at changeover.';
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
  const exhibit=slip?.checks?.find(reading=>reading.id===readingId)?.exhibit;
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

const replies={
  bench:{
    file:'I filed your strip with the service record.',
    watch:'I moved your watch slip to the service book at dawn.',
    wake:'After your page, we closed the slip against the service record during the shift.'
  },
  field:{
    file:'I found the originals in routine filing at dawn and asked both stations to preserve them.',
    watch:'I collected both originals when your watch slip reached me at dawn.',
    wake:'Your page reached me in time to secure both originals during the shift.'
  },
  fault:{
    file:'I found your slip in routine filing at dawn and marked the affected interval.',
    watch:'I took your slip from the watch shelf at dawn and traced the fault.',
    wake:'Your page got the bench crew to the fault during the shift.'
  },
  open:{
    file:'I moved your routine slip to the daylight worklist.',
    watch:'I kept your watch slip open for the day crew.',
    wake:'I picked up the still-open comparison at dawn after your overnight page.'
  }
};

export function comparisonReply(slip,call) {
  if(!slip?.comparison || !['file','watch','wake'].includes(call)) return null;
  const reason=assess(slip.comparison);
  const author=reason==='field'?'Ren · Duty scientist':reason==='open'?'Ari · Day operator':'Len · Instrument technician';
  const observation=slip.handoverObservation ?? formFor(slip.comparison,reason).handoverObservation;
  return {author,note:observation+' '+replies[reason][call]};
}
