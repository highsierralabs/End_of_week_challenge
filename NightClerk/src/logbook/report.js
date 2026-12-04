import { ORDERS } from '../core.js';
import {codeOf} from '../roster/identity.js';
import {replyFor} from '../roster/dispatch.js';
import {routeBook} from '../switchboard/book.js';
import { html, number } from '../desk/format.js';
import {receiptFor} from '../second-reader/second-reader.js';
import {evidencePaper} from './packet.js';
import {marginSummary} from '../margins/margin.js';
import {sampleLink} from '../samples/csv.js';
const label = (id) => ORDERS.find((o) => o.id === id).label;
function traceFigure(slip) {
  const lines = slip.channels.map((c, i) => {
    const points = c.samples
      .map(
        (s, n) =>
          ((n * 600) / Math.max(1,c.samples.length - 1)).toFixed(1) + ',' + (i * 61 + 54 - s * 49).toFixed(1),
      )
      .join(' ');
    return (
      '<polyline points="' +
      points +
      '" fill="none" stroke="' +
      (i ? '#dcad6e' : '#86dbcf') +
      '" stroke-width="1.5"/>'
    );
  });
  return (
    '<figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 120" role="img" aria-label="' +
    html(slip.traceNote) +
    '"><rect width="600" height="120" fill="#132837"/>' +
    lines.join('') +
    '</svg><figcaption>' +
    html(slip.channels[0].label) +
    ' (upper) · ' +
    html(slip.channels[1].label) +
    ' (lower) · ' +
    slip.durationMs +
    ' ms. ' +
    html(slip.traceNote) +
    '</figcaption></figure>'
  );
}
function cover(shift,slips) {
  const agreed=slips.filter((s,i)=>s.expected===shift.calls[i]).length;
  const rows=slips.map((slip,i)=>'<tr><th scope="row"><a href="#event-'+number(i)+'"><time>'+html(slip.time)+'</time> '+html(slip.title)+'</a></th><td>'+label(shift.calls[i])+'</td><td>'+label(slip.expected)+'</td></tr>').join('');
  return '<header><small>SABLE RIDGE OBSERVATORY · NIGHT '+html(codeOf(shift))+'</small><h1>Dawn handover</h1>'
    +'<p>Five events signed. '+agreed+' of your calls matched the station’s standing orders.</p>'
    +'<nav aria-label="Event index"><table class="index"><caption>Signed duty log</caption><thead><tr><th scope="col">Event · Local time</th><th scope="col">Your call</th><th scope="col">Day crew</th></tr></thead><tbody>'+rows+'</tbody></table></nav>'
    +'<p class="reader-code"><b>Second reader receipt</b><br>'+html(receiptFor(shift))+'</p>'
    +'<p>Each event sheet includes the original strip, your signed margin, the crew’s reply and the four instrument returns. All station records are synthetic.</p></header>';
}

export function handoverDocument(shift, slips) {
  if (shift.calls.length !== 5 || slips.length !== 5) throw new Error('Five sealed calls are required.');
  const code = codeOf(shift);
  const entries = slips.map((s, i) => {
    const reply=replyFor(s,shift.calls[i]);
    const checks = s.checks
      .map(
        (c) =>
          '<section class="receipt"><h4>' +
          html(c.label) +
          ' · ' +
          (shift.opened[i].includes(c.id) ? 'Read before signing' : 'Unread at signing') +
          '</h4><p>' +
          html(c.value) +
          ' — ' +
          html(c.result) +
          '</p>' + evidencePaper(s,c) + '</section>',
      )
      .join('');
    return (
      '<article><small>EVENT ' +
      number(i) +
      ' · ' +
      html(s.time) +
      ' LOCAL</small><h2 id="event-' + number(i) + '">' +
      html(s.title) +
      '</h2><p>' +
      html(s.entry) +
      '</p>' +
      traceFigure(s) +
      sampleLink(s,code) +
      '<dl><dt>Your call</dt><dd>' +
      label(shift.calls[i]) +
      '</dd><dt>Day crew</dt><dd>' +
      label(s.expected) +
      '</dd></dl><p>' +
      html(s.finding) +
      '</p><p><b>Deciding evidence.</b> ' +
      html(s.decisive) +
      '</p><blockquote>'+html(reply.note)+'<br>— '+html(reply.author)+'</blockquote>' +
      marginSummary(shift,i,s) + '<h3>Source records</h3>' + checks +
      '</article>'
    );
  });
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Night ' +
    code +
    ' · Dawn handover</title><style>*{box-sizing:border-box}body{background:#f7f5ed;color:#162e38;font:16px/1.5 system-ui,sans-serif;max-width:52rem;padding:1.5rem;margin:auto}h1,h2{font-family:Georgia,serif;line-height:1.15}h1{font-size:3rem;margin:.4rem 0}article{margin:2rem 0;border-top:2px solid #59756c;padding-top:1rem}figure{margin:1rem 0}svg{display:block;width:100%;height:auto}figcaption,small{font:12px/1.45 monospace}dl{display:grid;grid-template-columns:auto 1fr;gap:.2rem 1rem}dd{font-weight:bold;margin:0}header{padding:1rem 0 2rem}.index{width:100%;margin-block:1.5rem}.index caption{font:1.35rem Georgia,serif;padding-bottom:.55rem}.index time{font:90% monospace}.index tr>*{padding:.6rem .45rem}.reader-code{overflow-wrap:anywhere;font-family:monospace}.reader-code b{font:600 .9rem system-ui}a{color:#234e53}h4{margin:1rem 0 .3rem}.receipt{border-top:1px solid #a1ada1;margin-block:1rem}table{border-collapse:collapse;font-size:.9rem;max-width:100%;overflow-wrap:anywhere}caption{text-align:left;font-weight:bold}.receipt table:has(thead th:nth-child(2):last-child) tbody th{width:30%}td,th{text-align:left;vertical-align:top;border-bottom:1px solid #bac6c0;padding:.25rem .5rem} .switchboard-heading time{margin-right:.4rem}.switchboard-stop{margin-block:.7rem}.switchboard-stop li{margin:.2rem 0}footer{border-top:1px solid #a1ada1;padding:1rem 0}@media print{.switchboard{break-before:page}.switchboard-stop{break-inside:avoid}figure svg rect{fill:#f2f4f2}figure svg polyline{stroke:#214d50}figure svg polyline:nth-of-type(2){stroke:#734720}a[download]{display:none!important}.receipt{break-inside:avoid}body{background:white;max-width:none;font-size:10pt;padding:0}article{break-before:page;margin:0}figure,table,blockquote{break-inside:avoid}h2,h3,h4,caption{break-after:avoid}a{color:inherit}}</style>' + cover(shift,slips) + '<main>' +
    entries.join('') + routeBook(slips,{portable:true}) +
    '</main><footer>End of night '+html(code)+'. This standalone copy can be read offline.</footer></html>'
  );
}
export function downloadHandover(shift, slips) {
  const data = new Blob([handoverDocument(shift, slips)], { type: 'text/html;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(data);
  link.href = url;
  link.download = 'sable-ridge-' + codeOf(shift).toLowerCase() + '.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
