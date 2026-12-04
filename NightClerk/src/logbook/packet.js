import {html} from '../desk/format.js';
import {getExhibit} from '../exhibits/exhibit.js';
import {witnessTicket} from '../witness/tickets.js';

function table(title, columns, rows) {
  if (!rows.length) return '';
  const heading = columns.map(value=>'<th scope="col">'+html(value)+'</th>').join('');
  const body = rows.map(row=>'<tr>'+row.map((value,index)=>index===0
    ? '<th scope="row">'+html(value)+'</th>' : '<td>'+html(value)+'</td>').join('')+'</tr>').join('');
  return '<table><caption>'+html(title)+'</caption><thead><tr>'+heading+'</tr></thead><tbody>'+body+'</tbody></table>';
}

function juniper(slip) {
  const ticket=witnessTicket(slip);
  if (!ticket) return '';
  const facts=table('Juniper return · '+ticket.time,['Record','Entry'],[
    ['Carrier',ticket.stock],['Input',ticket.input],['Clock',ticket.clock],['Observation',ticket.observation]
  ]);
  if (!ticket.marks.length) return facts;
  const relay=ticket.form==='relay';
  const precision=relay?'Hut and replay positions rounded to 1 ms'
    :'Hut rounded to 1 ms · Juniper reel read to '+ticket.divisionMs+' ms';
  const rows=ticket.marks.map((mark,i)=>[String(i+1)+(mark.relativeHeight==='lower'?' · low':''),
    Math.round(mark.hutMs)+' ms',Math.round(relay?mark.displayMs:mark.paperMs)+' ms']);
  return facts+table(precision,['Mark','Hut',relay?'Relay feed':'Local reel'],rows);
}

export function evidencePaper(slip, reading) {
  if (reading.exhibit) {
    const {title,columns,rows,receipt}=reading.exhibit;
    return table(title,columns,rows)+(receipt?'<p>'+html(receipt)+'</p>':'');
  }
  if (reading.id==='outpost') return juniper(slip);
  const record=getExhibit(slip,reading.id);
  if (!record) return '';
  return table(record.title+' · '+record.period,['Record','Entry'],record.rows)
    +(record.handoff?'<p><b>'+html(record.handoffLabel)+'.</b> '+html(record.handoff)
      +(record.handoffScope?' '+html(record.handoffScope):'')+'</p>':'');
}
