import {witnessTicket} from './tickets.js';

function element(name,className,text) {
  const node=document.createElement(name);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

function captionedRow(label,track) {
  const line=element('div','wt-lane');
  line.append(element('span','wt-lane-name',label),track);
  return line;
}
function markTrack(ticket,field) {
  const track=element('span','wt-track wt-mark-track');
  for(const mark of ticket.marks) {
    const glyph=element('i','wt-mark'+(mark.relativeHeight==='lower'?' wt-low':''));
    glyph.style.left=(100*mark[field]/ticket.durationMs)+'%';
    track.append(glyph);
  }
  return track;
}

function timeScale(durationMs) {
  const axis=element('div','wt-axis');
  axis.append(element('span','','0'),element('span','',durationMs+' ms'));
  return axis;
}
function graphic(ticket) {
  const inset=element('div','wt-inset');
  inset.setAttribute('aria-hidden','true');
  const {form}=ticket;
  if(form==='timed' || form==='relay') {
    inset.append(captionedRow('Hut',markTrack(ticket,'hutMs')));
    const relay=form==='relay';
    inset.append(captionedRow(relay?'Feed':'Reel',markTrack(ticket,relay?'displayMs':'paperMs')));
    inset.append(timeScale(ticket.durationMs));
  } else if(form==='missing') {
    const gap=element('div','wt-gap');
    gap.append(element('span','','Roll ends'),element('span','wt-gap-band','Paper gap'),element('span','','Next roll'));
    inset.append(gap);
  } else if(form==='minute') {
    const swath=element('div','wt-minute','One raised minute reading');
    const scale=element('div','wt-coarse-axis');
    scale.append(element('span','','0 s'),element('span','','60 s'));
    inset.append(swath,scale);
  } else if(form==='unplaced') {
    inset.append(element('div','wt-unplaced','Pairs on undated paper'),element('div','wt-bracket','10 min · exact window unknown'));
  } else if(form==='check') {
    const route=element('div','wt-check-route');
    route.append(element('span','',ticket.register),element('span','wt-step','→'),element('span','',ticket.returnMark));
    inset.append(route);
  } else if(form==='level') {
    const line=element('span','wt-track wt-level-track');
    inset.append(captionedRow('Reel',line),element('div','wt-annotation',ticket.register+' · level schematic'));
  } else {
    inset.append(element('div','wt-register',ticket.register));
  }
  return inset;
}

function markLedger(ticket) {
  const details=element('details','wt-ledger');
  const relay=ticket.form==='relay';
  details.append(element('summary','','Read '+ticket.marks.length+' mark positions'));
  const table=element('table','wt-table');
  const caption=element('caption','',relay
    ? 'Hut and replay positions from strip start, rounded to 1 ms.'
    : 'Hut times rounded to 1 ms. Original reel read to the nearest '+ticket.divisionMs+' ms.');
  table.append(caption);
  const head=table.createTHead().insertRow();
  for(const text of ['Mark','Hut',relay?'Relay feed':'Juniper reel']) {
    const cell=element('th','',text);
    cell.scope='col';
    head.append(cell);
  }
  const body=table.createTBody();
  ticket.marks.forEach((mark,i)=>{
    const row=body.insertRow();
    const name=element('th','',String(i+1)+(mark.relativeHeight==='lower'?' · low':''));
    name.scope='row';
    row.append(name,element('td','',Math.round(mark.hutMs)+' ms'),element('td','',Math.round(relay?mark.displayMs:mark.paperMs)+' ms'));
  });
  details.append(table);
  return details;
}

/** Mount the retained outpost record. Unknown incident keys leave an empty slot. */
export function mountWitness(container,slip) {
  const ticket=witnessTicket(slip);
  if(!ticket) { container.replaceChildren(); return; }
  const paper=element('figure','wt-paper');
  const caption=element('figcaption','wt-caption');
  caption.append(element('span','','Juniper return'),element('span','wt-time',ticket.time+' slip'));
  paper.append(caption);
  const facts=element('dl','wt-facts');
  for(const [label,value] of [['Carrier',ticket.stock],['Input',ticket.input],['Clock',ticket.clock]]) {
    facts.append(element('dt','',label),element('dd','',value));
  }
  paper.append(facts,graphic(ticket),element('div','wt-observation',ticket.observation));
  if(ticket.marks.length) paper.append(markLedger(ticket));
  container.replaceChildren(paper);
  return ticket;
}
