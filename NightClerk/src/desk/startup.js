// This small classic script is inlined when the static station is packed.
(() => {
  const entry=/** @type {HTMLScriptElement} */ (document.querySelector('script[type="module"][src]'));
  const notice=document.getElementById('startup-retry');
  const button=notice.querySelector('button');
  const message=notice.querySelector('p');
  function offerRetry() {
    if(notice.isConnected) notice.hidden=false;
  }
  entry.addEventListener('error',offerRetry);
  setTimeout(offerRetry,6000);

  button.addEventListener('click',async()=>{
    button.disabled=true;
    message.textContent='Checking the station files…';
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    async function refresh(url) {
      const response=await fetch(url,{cache:'reload',signal:controller.signal});
      if(!response.ok) return false;
      await response.arrayBuffer();
      return true;
    }
    const dependencies=Array.from(document.querySelectorAll('link[rel="modulepreload"]'),
      link=>/** @type {HTMLLinkElement} */ (link).href);
    try {
      // Fetch the current entry and warm its shared resources. WebKit can
      // retain an earlier failed module fetch through an ordinary reload.
      const [main]=await Promise.allSettled([entry.src,...dependencies].map(refresh));
      if(main.status==='fulfilled' && main.value) {
        location.reload();
      } else {
        message.textContent='The station is still unreachable. Retry when the connection returns.';
        button.disabled=false;
      }
    } finally {clearTimeout(timeout);}
  });
})();
