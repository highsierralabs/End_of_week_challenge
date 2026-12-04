import {codeOf} from '../roster/identity.js';
import {transferText} from './file.js';

export function downloadRecord(text,name) {
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

export function saveShiftFile(shift) {
  downloadRecord(transferText(shift),'night-clerk-'+codeOf(shift).toLowerCase()+'.shift.json');
}
