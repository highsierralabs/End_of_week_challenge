import {codeOf} from '../roster/identity.js';
import {FILE_LIMIT,parseTransfer,transferText} from './file.js';

export function mountTransfer(root,shift,onOpen) {
  const panel=document.createElement('details');
  panel.style.marginBlock='1rem';
  panel.innerHTML=`<summary style="cursor:pointer;padding:.7rem 0">Move your shift to another device</summary>
    <p>The shift file contains your signed calls, opened readings and private pencil notes. Save it here, then open it in the other device’s logbook.</p>
    <button class="log-button transfer-save" type="button">Save shift file</button>
    <p><label>Choose a shift file <input type="file" accept=".json,application/json" style="display:block;max-width:100%;margin-top:.4rem"></label></p>
    <p class="transfer-preview" role="status"></p>
    <div class="transfer-actions" hidden><button class="log-button" type="button">Open this shift</button>
    <button class="log-button" type="button">Cancel</button></div>`;
  root.append(panel);
  const chooser=panel.querySelector('input');
  const preview=panel.querySelector('.transfer-preview');
  const actions=/** @type {HTMLElement} */ (panel.querySelector('.transfer-actions'));
  const [open,cancel]=actions.querySelectorAll('button');
  let candidate=null,selection=0;
  function clear() {
    selection++;
    candidate=null;
    chooser.value='';
    preview.textContent='';
    actions.hidden=true;
  }
  cancel.addEventListener('click',()=>{clear();chooser.focus();});
  panel.addEventListener('toggle',()=>{if(!panel.open) clear();});
  panel.querySelector('.transfer-save').addEventListener('click',()=>{
    const url=URL.createObjectURL(new Blob([transferText(shift)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='night-clerk-'+codeOf(shift).toLowerCase()+'.shift.json';
    panel.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  });
  chooser.addEventListener('change',async()=>{
    const file=chooser.files[0],ticket=++selection;
    candidate=null;
    actions.hidden=true;
    preview.textContent='';
    if(!file) return;
    try {
      if(file.size>FILE_LIMIT) throw new Error('Choose a shift file of 16 KiB or less.');
      const parsed=parseTransfer(await file.text());
      if(ticket!==selection || !panel.isConnected) return;
      candidate=parsed;
      preview.textContent='Night '+codeOf(parsed)+' · '+parsed.calls.length+' of 5 signed. Open it to continue on this device.';
      actions.hidden=false;
    } catch(error) {
      if(ticket===selection) preview.textContent=error.message;
    }
  });
  open.addEventListener('click',async()=>{
    if(!candidate || open.disabled) return;
    chooser.disabled=open.disabled=cancel.disabled=true;
    try {
      const accepted=await onOpen(candidate);
      if(!accepted) preview.textContent='This device has a different history or later progress for this night. Its saved shift was kept.';
    } catch {
      preview.textContent='The shift could not be opened. Your file is still available to try again.';
    } finally {chooser.disabled=open.disabled=cancel.disabled=false;}
  });
}
