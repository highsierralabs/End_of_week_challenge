import {ORDERS, SHIFT_SIZE, validShift} from '../core.js';
import {codeOf, identify, sameNight} from '../roster/identity.js';
import {formatReceipt} from './format.js';
import {saveWorksheet} from './worksheet.js';

const labels=new Map(ORDERS.map(order=>[order.id,order.label]));
const maxReceiptLength=160;

export function receiptFor(shift) {
  if(!validShift(shift) || shift.calls.length!==SHIFT_SIZE || !Array.from(shift.calls).every(call=>labels.has(call))) return null;
  return formatReceipt(codeOf(shift),shift.calls);
}

export function compareReceipt(shift,text) {
  if(!receiptFor(shift)) return {error:'Finish all five calls before comparing receipts.'};
  const parts=typeof text==='string' && text.length<=maxReceiptLength ? text.trim().split('/') : [];
  const night=parts.length===2 && identify(parts[0].trim());
  const calls=parts.length===2 ? parts[1].trim().toLowerCase().split(/\s+/) : [];
  if(!night || calls.length!==SHIFT_SIZE || !calls.every(call=>labels.has(call))) {
    return {error:'Enter the night code, a slash and five calls in order. Use FILE, WATCH or WAKE.'};
  }
  if(!sameNight(shift,night)) return {error:'This receipt is for night '+codeOf(night)+'. Your desk worked '+codeOf(shift)+'.'};
  const rows=calls.map((call,i)=>({yours:labels.get(shift.calls[i]),theirs:labels.get(call),agree:call===shift.calls[i]}));
  return {rows,agreements:rows.filter(row=>row.agree).length};
}

function comparisonTable(slips,rows) {
  const table=document.createElement('table');
  table.createCaption().textContent='Signed calls in event order';
  const head=table.createTHead().insertRow();
  for(const title of ['Event','Your desk','Other desk']) {
    const th=document.createElement('th');
    th.scope='col';
    th.textContent=title;
    head.append(th);
  }
  const body=table.createTBody();
  rows.forEach((item,i)=>{
    const row=body.insertRow();
    const title=document.createElement('th');
    title.scope='row';
    const time=document.createElement('small');
    time.textContent=slips[i].time;
    title.append(time,slips[i].title);
    row.append(title);
    row.insertCell().textContent=item.yours;
    const other=row.insertCell();
    other.textContent=item.theirs;
    if(!item.agree) {
      row.className='other-call';
      const flag=document.createElement('strong');
      flag.textContent='Different call';
      other.append(flag);
    }
  });
  return table;
}

export function mountSecondReader(container,shift,slips) {
  container.replaceChildren();
  const receipt=receiptFor(shift);
  if(!receipt || slips?.length!==SHIFT_SIZE) return;
  const panel=document.createElement('details');
  panel.className='second-reader';
  panel.innerHTML=`<summary>Compare two desks</summary><div class="reader-sheet">
    <p>Give a second reader the five original events. Share the worksheet address, or save a copy for offline reading. The second reader can send back their own five calls.</p>
    <a class="reader-public" target="_blank" rel="noopener" href="./reader.html?night=${codeOf(shift)}">Open blank worksheet</a>
    <button class="reader-copy-link log-button" type="button">Copy worksheet link</button>
    <button class="reader-worksheet log-button" type="button">Save blank worksheet</button>
    <span class="worksheet-link-state" role="status"></span><label class="worksheet-address" hidden>Worksheet address<input type="url" readonly></label>
    <label>Your receipt<textarea class="reader-own" rows="2" readonly spellcheck="false"></textarea></label>
    <button class="reader-copy log-button" type="button">Copy your receipt</button>
    <span class="reader-copy-state" role="status"></span>
    <form><label>Other desk’s receipt<textarea name="receipt" rows="2" autocomplete="off" spellcheck="false" required></textarea></label>
    <button class="log-button" type="submit">Compare calls</button></form>
    <p class="reader-message" role="status"></p><div class="reader-results"></div></div>`;
  const [own,input]=panel.querySelectorAll('textarea');
  const message=panel.querySelector('.reader-message');
  const results=panel.querySelector('.reader-results');
  own.value=receipt;
  input.maxLength=maxReceiptLength;
  panel.querySelector('.reader-worksheet').addEventListener('click',()=>saveWorksheet(codeOf(shift),slips));
  panel.querySelector('.reader-copy-link').addEventListener('click',async()=>{
    const url=/** @type {HTMLAnchorElement} */ (panel.querySelector('.reader-public')).href;
    const status=panel.querySelector('.worksheet-link-state');
    const label=/** @type {HTMLLabelElement} */ (panel.querySelector('.worksheet-address'));
    try {
      await navigator.clipboard.writeText(url);
      status.textContent='Worksheet link copied.';
      label.hidden=true;
    } catch {
      const field=label.querySelector('input');
      field.value=url;
      label.hidden=false;
      field.focus();
      field.select();
      status.textContent='Worksheet address selected. Use your device’s Copy command.';
    }
  });
  panel.querySelector('.reader-copy').addEventListener('click',async()=>{
    const status=panel.querySelector('.reader-copy-state');
    try {
      await navigator.clipboard.writeText(receipt);
      status.textContent='Receipt copied.';
    } catch {
      own.focus();
      own.select();
      status.textContent='Receipt selected. Use your device’s Copy command.';
    }
  });
  input.addEventListener('input',()=>{
    input.removeAttribute('aria-invalid');
    message.textContent='';
    results.replaceChildren();
  });
  panel.querySelector('form').addEventListener('submit',event=>{
    event.preventDefault();
    results.replaceChildren();
    const comparison=compareReceipt(shift,input.value);
    if(comparison.error) {
      input.setAttribute('aria-invalid','true');
      message.textContent=comparison.error;
      input.focus();
      return;
    }
    input.removeAttribute('aria-invalid');
    message.textContent=comparison.agreements+' of '+SHIFT_SIZE+' calls match.';
    results.append(comparisonTable(slips,comparison.rows));
  });
  container.append(panel);
}
