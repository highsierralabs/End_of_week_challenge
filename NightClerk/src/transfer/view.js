import {codeOf} from '../roster/identity.js';
import {transferText} from './file.js';
import {LOGBOOK_BYTES,logbookText,readTransferFile} from './logbook.js';

export function mountTransfer(root,shift,onOpen,listRecords=()=>[],exportContext=()=>({})) {
  const panel=document.createElement('details');
  panel.style.marginBlock='1rem';
  panel.innerHTML=`<summary style="cursor:pointer;padding:.7rem 0">Move your shift to another device</summary>
    <p>The shift file contains your signed calls, opened readings and private pencil notes. Save it here, then open it in the other device’s logbook.</p>
    <button class="log-button transfer-save" type="button">Save shift file</button>
    <div class="transfer-book" hidden><p><strong>Private logbook.</strong> Save this desk and up to eleven other recent nights together, including their signed calls, opened readings and private pencil notes.</p>
    <button class="log-button" type="button">Save private logbook</button></div>
    <p><label>Choose a shift file or private logbook <input type="file" accept=".json,application/json" style="display:block;max-width:100%;margin-top:.4rem"></label></p>
    <p class="transfer-preview" role="status"></p>
    <fieldset class="transfer-nights" hidden><legend>Choose one night to open</legend></fieldset>
    <div class="transfer-actions" hidden><button class="log-button" type="button">Open this shift</button>
    <button class="log-button" type="button">Cancel</button></div>`;
  root.append(panel);
  const chooser=panel.querySelector('input');
  const preview=panel.querySelector('.transfer-preview');
  const book=/** @type {HTMLElement} */ (panel.querySelector('.transfer-book'));
  const nights=/** @type {HTMLFieldSetElement} */ (panel.querySelector('.transfer-nights'));
  const actions=/** @type {HTMLElement} */ (panel.querySelector('.transfer-actions'));
  const [open,cancel]=actions.querySelectorAll('button');
  let candidate=null,selection=0;
  function resetNights() {
    nights.hidden=true;
    nights.querySelectorAll('label').forEach(label=>label.remove());
  }
  function clear() {
    selection++;
    candidate=null;
    chooser.value='';
    preview.textContent='';
    resetNights();
    actions.hidden=true;
  }
  cancel.addEventListener('click',()=>{clear();chooser.focus();});
  panel.addEventListener('toggle',()=>{
    if(!panel.open) {clear();return;}
    // The shelf reader falls back to this tab's in-memory nights if storage is blocked.
    try {book.hidden=!listRecords().some(record=>codeOf(record.shift)!==codeOf(shift));}
    catch {book.hidden=true;}
  });
  function download(text,name) {
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=name;
    panel.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  panel.querySelector('.transfer-save').addEventListener('click',()=>{
    download(transferText(shift),'night-clerk-'+codeOf(shift).toLowerCase()+'.shift.json');
  });
  book.querySelector('button').addEventListener('click',()=>{
    try {download(logbookText(shift,listRecords(),exportContext()),'night-clerk-private-logbook.json');}
    catch(error) {preview.textContent=error.message;}
  });
  chooser.addEventListener('change',async()=>{
    const file=chooser.files[0],ticket=++selection;
    candidate=null;
    actions.hidden=true;
    preview.textContent='';
    resetNights();
    if(!file) return;
    try {
      if(file.size>LOGBOOK_BYTES) throw new Error('Choose a logbook file of 128 KiB or less.');
      const parsed=readTransferFile(await file.text());
      if(ticket!==selection || !panel.isConnected) return;
      if(parsed.shift) {
        candidate=parsed.shift;
        preview.textContent='Night '+codeOf(candidate)+' · '+candidate.calls.length+' of 5 signed. Open it to continue on this device.';
      } else {
        preview.textContent=parsed.shifts.length+' nights in this private logbook. Choose one to continue on this device.';
        nights.hidden=false;
        for(const record of parsed.shifts) {
          const label=document.createElement('label'),radio=document.createElement('input');
          label.style.cssText='display:flex;align-items:center;gap:.5rem;min-height:44px;overflow-wrap:anywhere';
          radio.type='radio';
          radio.name='transfer-night';
          radio.value=codeOf(record);
          label.append(radio,radio.value+' · '+record.calls.length+' of 5 signed');
          nights.append(label);
          radio.addEventListener('change',()=>{
            candidate=record;
            open.disabled=false;
            preview.textContent='Night '+radio.value+' selected. Open it to continue on this device.';
          });
        }
      }
      open.disabled=!candidate;
      actions.hidden=false;
    } catch(error) {
      if(ticket===selection) preview.textContent=error.message;
    }
  });
  open.addEventListener('click',async()=>{
    if(!candidate || open.disabled) return;
    nights.disabled=chooser.disabled=open.disabled=cancel.disabled=true;
    try {
      const accepted=await onOpen(candidate);
      if(!accepted) preview.textContent='This device has a different history or later progress for this night. Its saved shift was kept.';
    } catch {
      preview.textContent='The shift could not be opened. Your file is still available to try again.';
    } finally {nights.disabled=chooser.disabled=open.disabled=cancel.disabled=false;}
  });
}
