import {ORDERS,SHIFT_SIZE} from '../core.js';
import {html,number} from '../desk/format.js';
import {identify} from '../roster/identity.js';
import {traceFigure} from '../logbook/trace-figure.js';
import {evidencePaper} from '../logbook/packet.js';
import {peakOf} from '../recorder.js';
import {sampleLink} from '../samples/csv.js';
import {peakLevel} from '../samples/levels.js';
import {getExhibit} from '../exhibits/exhibit.js';
import {formatReceipt} from './format.js';
import {worksheetStyle} from './worksheet-style.js';
import {printEventIdentity} from '../logbook/print-identity.js';

// This is the only script embedded in the portable file, alongside the shared
// receipt formatter. Read only the five radio groups in the recipient's copy.
export function wireWorksheet(format) {
  const section=document.getElementById('receipt');
  const field=section.querySelector('textarea');
  const status=section.querySelector('[role=status]');
  const groups=[...document.querySelectorAll('fieldset')];
  function refresh() {
    const calls=groups.map(group=>group.querySelector('input:checked')?.getAttribute('value'));
    const count=calls.filter(Boolean).length;
    const complete=count===5 && groups.length===5;
    status.textContent=count+' of '+groups.length+' calls entered.';
    field.parentElement.hidden=!complete;
    field.value=complete?format(section.dataset.night,calls):'';
  }
  document.addEventListener('change',refresh);
  window.addEventListener('pageshow',refresh);
  refresh();
}

function publicReading(slip,reading) {
  // On desk, an earlier handoff is filed with its original witness and period.
  // Preserve that placement without repeating it inside today's bench text.
  let text=reading.result;
  const earlier=reading.id==='health' && getExhibit(slip,reading.id)?.handoff;
  if(earlier && text.endsWith(earlier)) text=text.slice(0,-earlier.length).trimEnd();
  return '<section class="paper"><div class="paper-lead"><h4>'+html(reading.label)+'</h4><p class="instrument">'+html(reading.instrument)+'</p></div>'+
    '<p><strong>'+html(reading.value)+'</strong></p><p>'+html(text)+'</p>'+evidencePaper(slip,reading)+'</section>';
}

function eventSheet(slip,index,code) {
  const slot=number(index),id='event-'+slot;
  const peaks=slip.channels.map(channel=>{
    const peak=peakOf(channel.samples);
    return '<li>'+html(channel.label)+' reached '+peakLevel(peak.value)+' at '+
      Number((peak.fraction*slip.durationMs).toFixed(2))+' ms (relative amplitude, 0–1).</li>';
  }).join('');
  const papers=slip.checks.map(check=>publicReading(slip,check));
  const options=ORDERS.map(order=>'<label><input type="radio" name="call-'+slot+'" value="'+order.id+
    '"><span class="print-box" aria-hidden="true">□</span>'+html(order.label)+'</label>').join('');
  return '<article id="'+id+'" tabindex="-1" aria-labelledby="'+id+'-title"><header><p class="stamp">Event '+slot+' · '+html(slip.time)+' local</p>'+
    '<h2 id="'+id+'-title">'+html(slip.title)+'</h2><p>'+html(slip.entry)+'</p></header>'+traceFigure(slip)+
    '<ul class="peaks">'+peaks+'</ul><div class="samples">'+sampleLink(slip,code,{tabStop:true})+'</div>'+
    '<h3>Source records</h3>'+papers.slice(0,-1).join('')+
    '<div class="signing-paper">'+papers.at(-1)+'<fieldset><legend>Your call · Event '+slot+
    '<span class="print-id"> · '+html(code)+' · '+html(slip.time)+' local</span></legend>'+options+'</fieldset>'+
    '<div class="pencil-copy"><strong>Deciding clue (optional)</strong><div></div><div></div></div></div>'+
    '<a class="back" tabindex="0" href="#event-index">Event index</a></article>';
}

/** Only issued evidence and the public night identity cross the file boundary. */
export function worksheetDocument(code,slips) {
  if(!identify(code) || slips.length!==SHIFT_SIZE || !slips.every(s=>s.checks.length===4 && s.channels.length===2)) {
    throw Error('The worksheet requires a night code and five complete event sheets.');
  }
  const index=slips.map((s,i)=>'<li><a tabindex="0" href="#event-'+number(i)+'"><time>'+html(s.time)+'</time> '+html(s.title)+'</a></li>').join('');
  const paperReceipt='<p class="paper-receipt"><b>'+html(code)+' /</b> _____ &nbsp; _____ &nbsp; _____ &nbsp; _____ &nbsp; _____</p>';
  const orders=ORDERS.map(o=>'<dt>'+html(o.label)+' <small>'+html(o.id.toUpperCase())+'</small></dt><dd>'+html(o.rule)+'</dd>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<title>Second-reader worksheet · '+html(code)+'</title><style>'+worksheetStyle+printEventIdentity('Second-reader worksheet',code)+'</style></head><body>'+
    '<header class="cover"><p class="stamp">Sable Ridge Observatory · <span>Night '+html(code)+'</span></p><h1>Second-reader worksheet</h1>'+
    '<p>Read the hut entry, strip and four source records for each event. Choose one call per event. All records are synthetic and times are station local.</p>'+
    '<h2>Standing orders</h2><dl>'+orders+'</dl><nav id="event-index" tabindex="-1" aria-label="Event index"><h2>Event index</h2><ol>'+index+'</ol>'+
    '<a tabindex="0" href="#receipt">Return your receipt</a></nav><section class="cover-receipt"><h2>Return your receipt</h2><p>Enter FILE, WATCH or WAKE in event order.</p>'+paperReceipt+'</section></header><main>'+slips.map((s,i)=>eventSheet(s,i,code)).join('')+
    '<section id="receipt" data-night="'+html(code)+'" tabindex="-1" aria-label="Second-reader receipt"><h2>Return your receipt</h2>'+
    '<p>Send the night code, a slash and your five calls in event order. Use FILE, WATCH or WAKE.</p>'+
    paperReceipt+
    '<p role="status"></p><label hidden>Your receipt<textarea rows="2" readonly spellcheck="false"></textarea></label>'+
    '</section></main><script>('+wireWorksheet.toString()+')('+formatReceipt.toString()+');</script></body></html>';
}

export function saveWorksheet(code,slips) {
  const documentUrl=URL.createObjectURL(new Blob([worksheetDocument(code,slips)],{type:'text/html;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=documentUrl;
  link.download='sable-ridge-'+code.toLowerCase()+'-blank-worksheet.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(documentUrl),30000);
}
