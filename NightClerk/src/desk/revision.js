import {codeOf} from '../roster/identity.js';
import {saveShiftFile} from '../transfer/download.js';

/** Only offer another desk when the same host actually publishes a different tool set. */
export async function newerDeskUrl(shift) {
  const previous=document.querySelector('script[data-tools]')?.getAttribute('data-tools');
  if(!previous) return null;
  const url=new URL('./index.html',document.baseURI);
  url.searchParams.set('night',codeOf(shift));
  try {
    const response=await fetch(url,{cache:'reload',redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!response.ok) return null;
    const page=new DOMParser().parseFromString(await response.text(),'text/html');
    const published=page.querySelector('script[data-tools]')?.getAttribute('data-tools');
    return published && new URL(published,url).href!==new URL(previous,document.baseURI).href?url:null;
  } catch {return null;}
}

export function showNewDesk(status,url,currentShift) {
  status.textContent='A newer station is available. You can keep working here or save your shift and open it on the updated desk. ';
  const save=document.createElement('button');
  save.className='log-button';
  save.type='button';
  save.textContent='Save current shift file';
  const message=document.createElement('span');
  save.addEventListener('click',()=>{
    try {saveShiftFile(currentShift());}
    catch {message.textContent='The shift file could not be saved. Keep this desk open.';}
  });
  const open=document.createElement('a');
  open.href=url.href;
  open.target='_blank';
  open.rel='noopener';
  open.textContent='Open updated desk';
  status.append(save,' ',open,' ',message);
}
