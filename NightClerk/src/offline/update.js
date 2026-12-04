const waitingMessage='A station update is ready. Close every Night Clerk tab or window, then reopen the station to use it.';

function completed(worker) {
  return new Promise((resolve,reject)=>{
    function changed() {
      if(['installed','activating','activated','redundant'].includes(worker.state)) {
        worker.removeEventListener('statechange',changed);
        if(worker.state==='redundant') reject(Error('The new catalogue was not installed.'));
        else resolve(undefined);
      }
    }
    worker.addEventListener('statechange',changed);
    changed();
  });
}

/** Existing installations can request the browser's normal, non-disruptive update. */
export function mountUpdate(slot,registration) {
  if(slot.querySelector('.station-update')) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='log-button station-update';
  button.textContent='Check for station update';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.setAttribute('aria-label','Station update');
  slot.append(button,status);
  if(registration.waiting) status.textContent=waitingMessage;
  button.addEventListener('click',async()=>{
    if(registration.waiting) {status.textContent=waitingMessage;return;}
    button.disabled=true;
    status.textContent='Checking for a station update…';
    let next=registration.installing;
    const discovered=()=>{next=registration.installing || next;};
    registration.addEventListener('updatefound',discovered);
    try {
      await registration.update();
      next=registration.installing || next;
      if(next) await completed(next);
      status.textContent=registration.waiting || next?.state==='installed' ? waitingMessage :
        'The installed station is up to date.';
    } catch {
      status.textContent='Could not complete the update check. Reconnect and try again.';
    } finally {
      registration.removeEventListener('updatefound',discovered);
      button.disabled=false;
    }
  });
}
