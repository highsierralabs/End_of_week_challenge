// Render two already-downloaded packets using Firefox's own WebDriver BiDi PDF path.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {access,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {firefox} from 'playwright';

const [handover,worksheet,outputParent]=process.argv.slice(2);
if(!handover || !worksheet || !outputParent) {
  throw new Error('Usage: node scripts/platform/firefox-paper.mjs SIGNED.html BLANK.html OUTPUT_DIRECTORY');
}
await Promise.all([handover,worksheet].map(file=>access(resolve(file))));
await mkdir(resolve(outputParent),{recursive:true});
const output=await mkdtemp(join(resolve(outputParent),'firefox-paper-'));
const profile=await mkdtemp(join(tmpdir(),'night-clerk-firefox-'));
const prefs=[
  'user_pref("javascript.enabled", false);',
  'user_pref("network.dns.disablePrefetch", true);',
  'user_pref("network.captive-portal-service.enabled", false);',
  'user_pref("network.connectivity-service.enabled", false);',
];
let processHandle,socket,exited;
function deadline(promise,label,ms=30000) {
  let timer;
  const limit=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),ms);});
  return Promise.race([promise,limit]).finally(()=>clearTimeout(timer));
}
try {
  await writeFile(join(profile,'user.js'),prefs.join('\n'));
  processHandle=spawn(firefox.executablePath(),['--headless','--no-remote','--profile',profile,'--remote-debugging-port','0','about:blank'],{
    windowsHide:true,stdio:['ignore','pipe','pipe']
  });
  exited=new Promise(resolve=>processHandle.once('close',resolve));
  const address=await deadline(new Promise((accept,reject)=>{
    processHandle.once('error',reject);
    processHandle.once('exit',()=>reject(Error('Firefox exited before BiDi became available.')));
    for(const stream of [processHandle.stdout,processHandle.stderr]) {
      let log='';
      stream.on('data',chunk=>{
        log=(log+chunk).slice(-4096);
        const match=/WebDriver BiDi listening on (ws:\/\/[^\s]+)/.exec(log);
        if(match) accept(match[1]);
      });
    }
  }),'Firefox startup');
  socket=new WebSocket(address+'/session');
  await deadline(once(socket,'open'),'BiDi connection');
  let sequence=0;
  const waiting=new Map();
  socket.onmessage=event=>{
    const reply=JSON.parse(event.data),request=waiting.get(reply.id);
    if(!request) return;
    waiting.delete(reply.id);
    if(reply.type==='error') request.reject(Error(reply.error+': '+reply.message));
    else request.resolve(reply.result);
  };
  function command(method,params) {
    const id=++sequence;
    const answer=new Promise((resolve,reject)=>waiting.set(id,{resolve,reject}));
    socket.send(JSON.stringify({id,method,params}));
    return deadline(answer,method);
  }
  const {capabilities}=await command('session.new',{capabilities:{}});
  console.log('Firefox '+capabilities.browserVersion+' → '+output);
  const {contexts:[{context}]}=await command('browsingContext.getTree',{});
  await command('emulation.setNetworkConditions',{contexts:[context],networkConditions:{type:'offline'}});
  for(const [label,file] of [['signed',handover],['blank',worksheet]]) {
    await command('browsingContext.navigate',{context,url:pathToFileURL(resolve(file)).href,wait:'complete'});
    for(const [format,width,height] of [['A4',21,29.7],['Letter',21.59,27.94]]) {
      const {data}=await command('browsingContext.print',{
        context,page:{width,height},scale:1,background:false,shrinkToFit:false,orientation:'portrait'
      });
      const pdf=Buffer.from(data,'base64');
      if(!pdf.subarray(0,5).equals(Buffer.from('%PDF-'))) throw Error('Firefox did not return a PDF.');
      await writeFile(join(output,label+'-'+format+'.pdf'),pdf);
    }
  }
  await command('browser.close',{});
} finally {
  socket?.close();
  if(processHandle && exited && processHandle.exitCode===null && processHandle.pid) {
    await deadline(exited,'Firefox shutdown',3000).catch(()=>processHandle.kill());
    await exited;
  }
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

