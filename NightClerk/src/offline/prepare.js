import {mountUpdate} from './update.js';

function askWorker(worker,action) {
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(Error('No worker response'));},action==='check'?4000:90000);
    function finish(reply) {
      clearTimeout(timer);
      channel.port1.close();
      if(Number.isInteger(reply?.missing) && Number.isInteger(reply?.total) && reply.total>0 &&
        reply.missing>=0 && reply.missing<=reply.total) resolve(reply);
      else reject(Error('Offline catalogue unavailable'));
    }
    channel.port1.onmessage=event=>finish(event.data);
    channel.port1.onmessageerror=()=>finish(null);
    try {worker.postMessage({nightClerkOffline:action},[channel.port2]);}
    catch {channel.port2.close();finish(null);}
  });
}

/** Mount the logbook action without registering a worker on an ordinary visit. */
export function mountOffline(slot) {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='log-button';
  button.textContent='Keep station offline';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.setAttribute('aria-label','Offline files');
  slot.append(button,status);
  const scope=new URL('./',document.baseURI).href;
  let installed=null,needsRepair=false;
  button.disabled=true;
  function ready() {
    button.hidden=true;
    status.textContent='Station saved for offline visits in this browser.';
  }
  async function inspect() {
    try {
      const reg=await navigator.serviceWorker.getRegistration(scope);
      installed=reg?.scope===scope && reg.active?.state==='activated'?reg.active:null;
      needsRepair=false;
      if(!installed) {
        button.textContent='Keep station offline';
        status.textContent='';
        return;
      }
      mountUpdate(slot,reg);
      const {missing}=await askWorker(installed,'check');
      if(!missing) return ready();
      needsRepair=true;
      status.textContent=missing+' '+(missing===1?'file is':'files are')+' missing from the offline copy.';
      button.textContent='Repair offline copy';
    } catch {
      if(installed) {
        status.textContent='The installed station could not confirm its files.';
        button.textContent='Check offline copy again';
      }
    } finally {button.disabled=false;}
  }
  inspect();
  button.addEventListener('click',async()=>{
    button.disabled=true;
    if(installed) {
      if(!needsRepair) {await inspect();return;}
      status.textContent='Restoring missing station files…';
      try {
        const reg=await navigator.serviceWorker.getRegistration(scope);
        if(reg?.scope!==scope || !reg.active) {await inspect();return;}
        await askWorker(reg.active,'repair');
        ready();
      }
      catch {status.textContent='Reconnect to restore the missing station files.';}
      finally {button.disabled=false;}
      return;
    }
    status.textContent='Saving station files…';
    try {
      const reg=await navigator.serviceWorker.register(new URL('station-worker.js',scope),{scope,updateViaCache:'none'});
      const worker=reg.installing || reg.waiting || reg.active;
      if(!worker) throw Error();
      await new Promise((resolve,reject)=>{
        function check() {
          if(worker.state==='activated' || (worker.state==='installed' && reg.active)) {
            worker.removeEventListener('statechange',check);
            resolve(undefined);
          } else if(worker.state==='redundant') {
            worker.removeEventListener('statechange',check);
            reject(Error());
          }
        }
        worker.addEventListener('statechange',check);
        check();
      });
      mountUpdate(slot,reg);
      ready();
    } catch {
      button.disabled=false;
      status.textContent='Could not save the station. Reconnect and try again.';
    }
  });
}
