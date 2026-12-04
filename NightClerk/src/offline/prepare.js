/** Mount the logbook action without registering a worker on an ordinary visit. */
export function mountOffline(slot) {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='log-button';
  button.textContent='Keep station offline';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  slot.append(button,status);
  const scope=new URL('./',document.baseURI).href;
  function ready() {
    button.hidden=true;
    status.textContent='Station saved for offline visits in this browser.';
  }
  navigator.serviceWorker.getRegistration(scope).then(reg=>{
    if(reg?.scope===scope && reg.active?.state==='activated') ready();
  }).catch(()=>{});
  button.addEventListener('click',async()=>{
    button.disabled=true;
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
      ready();
    } catch {
      button.disabled=false;
      status.textContent='Could not save the station. Reconnect and try again.';
    }
  });
}
