import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {pagesHost} from '../qa-support/pages-host.mjs';
import {prefix} from '../serve.mjs';

const [temporary,adbPath,adbPort,serial,debugPort]=process.argv.slice(2);
if(!temporary || !adbPath || !/^\d+$/.test(adbPort) || !/^emulator-\d+$/.test(serial) || !/^\d+$/.test(debugPort))
  throw Error('Run the isolated android-visit.ps1 launcher.');
assert.equal((await readFile(join(temporary,'temporary-visit.marker'),'utf8')).trim(),'Night Clerk optional Android visit');
const adb=(...args)=>execFileSync(adbPath,['-P',adbPort,'-s',serial,...args],{windowsHide:true,encoding:'utf8',timeout:20000}).trim();
const shell=(...args)=>adb('shell',...args);
assert.equal(shell('getprop','ro.boot.qemu.avd_name'),'NightClerkVisit');
assert.equal(shell('getprop','ro.kernel.qemu'),'1');
assert.equal(shell('settings','get','global','airplane_mode_on'),'1');
assert.equal(shell('ip','route'),'');
const tap=(x,y)=>shell('input','tap',String(Math.round(x)),String(Math.round(y)));
const key=code=>shell('input','keyevent',code);
const publicCode='J-0000020';
let dump=0;
function nodes() {
  // Unique output prevents a busy first-run screen from returning a stale dump.
  const path='/data/local/tmp/night-clerk-'+(++dump)+'.xml';
  const result=shell('uiautomator','dump',path);
  if(!result.includes('dumped to')) return [];
  const xml=adb('exec-out','cat',path);
  return [...xml.matchAll(/<node ([^>]+)>/g)].map(([,tag])=>{
    const attr=Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
    const [x,y,right,bottom]=attr.bounds.match(/\d+/g).map(Number);
    return {...attr,x,y,right,bottom};
  });
}
const label=n=>(n.text||n['content-desc']||'').trim();
const hit=n=>tap((n.x+n.right)/2,(n.y+n.bottom)/2);
async function nativeItem(match,tries=4) {
  for(let i=0;i<tries;i++) {
    const found=nodes().find(match);
    if(found) return found;
    await delay(350);
  }
}
async function openChrome(allowPackageLaunch=false) {
  key('KEYCODE_HOME');
  let entered=false;
  for(let launch=0;launch<3 && !entered;launch++) {
    const app=await nativeItem(n=>label(n)==='Chrome');
    if(app) hit(app);
    else if(allowPackageLaunch) {
      shell('am','start','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER','-p','com.android.chrome');
    } else assert.fail('Temporary guest launcher has no Chrome icon');
    for(let i=0;i<16;i++) {
      if(/topResumedActivity=.*com\.android\.chrome\//.test(shell('dumpsys','activity','activities'))) {entered=true;break;}
      await delay(400);
    }
  }
  assert.ok(entered,'Android launcher did not start Chrome.');
  const body=await nativeItem(n=>label(n)==='Use without an account' || n['resource-id']?.endsWith('/tab_switcher_button') || label(n)==='No thanks',10);
  if(body && label(body)==='Use without an account') {
    const terms=await nativeItem(n=>n.text?.includes('Manage') && n.text.includes('Chrome'));
    if(terms) {
      tap(terms.x+(terms.right-terms.x)*.58,terms.bottom-18);
      const option=await nativeItem(n=>n.checkable==='true');
      assert.ok(option,'Unknown Chrome diagnostics screen');
      if(option.checked==='true') hit(option);
      hit(await nativeItem(n=>label(n)==='Done'));
      await delay(400);
    }
    let without=await nativeItem(n=>label(n)==='Use without an account');
    for(let i=0;i<2 && without;i++) {
      hit(without);await delay(650);
      without=await nativeItem(n=>label(n)==='Use without an account',1);
    }
  }
  const skip=await nativeItem(n=>label(n)==='No thanks',1);
  if(skip) hit(skip);
}
async function attach() {
  adb('forward','tcp:'+debugPort,'localabstract:chrome_devtools_remote');
  const address='http://127.0.0.1:'+debugPort;
  for(let attempt=0;attempt<40;attempt++) {
    try {
      const version=await fetch(address+'/json/version');
      if(version.ok) return await chromium.connectOverCDP(address);
    } catch { /* Chrome is starting. */ }
    await delay(250);
  }
  throw Error('Temporary mobile Chrome exposed no debugging endpoint.');
}
async function openAddress(browser,url,ready='#work-title') {
  // The Android first-run activity can replace its initial native New Tab
  // target. Enter the address through Chrome's own omnibox and then attach
  // assertions to the resulting tab.
  for(let attempt=0;attempt<3;attempt++) {
    const bar=await nativeItem(n=>n['resource-id']?.endsWith('/url_bar') ||
      n['resource-id']?.endsWith('/search_box_text') || /^Search or type URL$/i.test(label(n)));
    if(!bar) continue;
    hit(bar);await delay(250);
    shell('input','keycombination','KEYCODE_CTRL_LEFT','KEYCODE_A');
    shell('input','text',url);key('KEYCODE_ENTER');
    for(let i=0;i<40;i++){
      const page=browser.contexts()[0].pages().find(p=>p.url()===url);
      if(page && await page.locator(ready).count().catch(()=>0)) return page;
      await delay(250);
    }
  }
  throw Error('Mobile Chrome did not open the local address from its omnibox.');
}
async function touch(locator) {
  // The Android Chrome endpoint exposes real display coordinates. Send an
  // Android touchscreen event, accounting for the moving browser toolbar.
  await locator.scrollIntoViewIfNeeded();
  const names=await locator.evaluate(el=>[el.getAttribute('aria-label'),el.innerText].filter(Boolean).map(t=>t.trim()));
  const native=nodes();
  const exact=native.find(n=>n.clickable==='true' && n.bottom-n.y>12 && n.right-n.x>12 && names.includes(label(n)));
  if(exact){hit(exact);return;}
  const box=await locator.boundingBox();
  const display=await locator.evaluate(()=>({density:devicePixelRatio*visualViewport.scale,height:visualViewport.height}));
  const view=native.find(n=>n['resource-id']?.endsWith('/compositor_view_holder'));
  assert.ok(view && box,'No visible Android compositor or web control');
  const cx=view.x+(box.x+box.width/2)*display.density;
  const cy=view.bottom+(box.y+box.height/2-display.height)*display.density;
  assert.ok(cx>=view.x && cx<view.right && cy>=view.y && cy<view.bottom,'Touch target outside Android surface');
  tap(cx,cy);
}
async function shortcut(page) {
  await page.evaluate(()=>scrollTo(0,0));
  const more=await nativeItem(n=>label(n)==='More options' || n['resource-id']?.endsWith('/menu_button'));
  if(!more) return 'Chrome menu unavailable';
  hit(more);
  const add=await nativeItem(n=>/Add to Home screen/i.test(label(n)),2);
  if(!add) {key('KEYCODE_BACK');return 'Local shortcut was not offered in the menu';}
  hit(add);
  let choices=nodes();
  const local=choices.find(n=>/create shortcut/i.test(label(n)));
  if(local) {hit(local);await delay(350);choices=nodes();}
  const next=choices.find(n=>['Add','Create'].includes(label(n)));
  if(!next) {key('KEYCODE_BACK');return 'No account-free local shortcut confirmation';}
  hit(next);await delay(400);
  const pin=await nativeItem(n=>/^(Add to home screen|Add automatically)$/i.test(label(n)) && n.clickable==='true',2);
  if(pin) hit(pin);
  return 'Shortcut requested';
}
function savedPair(page) {
  return page.evaluate(()=>{
    const active=JSON.parse(localStorage.getItem('sable-ridge.night-clerk.v1'));
    const shelf=JSON.parse(localStorage.getItem('sable-ridge.night-clerk.shelf.v1.J-0000020'))?.shift;
    const view=shift=>shift?{seed:shift.seed,edition:shift.edition,calls:shift.calls,note:shift.margins?.[0]?.note}:null;
    return {active:view(active),shelf:view(shelf)};
  });
}
async function home() {
  key('KEYCODE_HOME');
  // A backgrounded Android tab suspends animation-frame polling. Check the
  // activity manager directly for the launcher taking foreground ownership.
  for(let i=0;i<20;i++){
    if(/topResumedActivity=.*launcher/i.test(shell('dumpsys','activity','activities'))) return;
    await delay(200);
  }
  throw Error('Android did not bring its launcher to the foreground.');
}
async function findPinned() {
  let icon=await nativeItem(n=>/Night Clerk/i.test(label(n)),1);
  if(!icon) {
    shell('input','swipe','640','620','70','620','350');
    icon=await nativeItem(n=>/Night Clerk/i.test(label(n)),2);
  }
  return icon;
}
async function blankWorksheet(page) {
  const name='sable-ridge-j-0000020-blank-worksheet.html';
  await touch(page.locator('.second-reader > summary'));
  await touch(page.getByRole('button',{name:'Save blank worksheet'}));
  for(let i=0;i<12 && !shell('ls','/sdcard/Download').split(/\r?\n/).includes(name);i++) await delay(350);
  if(!shell('ls','/sdcard/Download').split(/\r?\n/).includes(name)) return 'HTML did not appear in Android Downloads';
  await page.evaluate(()=>scrollTo(0,0));
  const menu=await nativeItem(n=>n['resource-id']?.endsWith('/menu_button'));
  if(!menu) return 'the browser toolbar was unavailable';
  hit(menu);
  const downloads=await nativeItem(n=>label(n)==='Downloads');
  if(!downloads) return 'there was no browser Downloads action';
  hit(downloads);
  const html=await nativeItem(n=>label(n).includes(name));
  if(!html) return 'the Downloads list did not expose the saved HTML entry';
  hit(html);
  let choices=nodes();
  if(choices.some(n=>/Open with|Complete action using/i.test(label(n)))) {
    const chrome=choices.find(n=>label(n)==='Chrome');
    if(!chrome) return 'Android offered an external HTML viewer without a Chrome document';
    hit(chrome);choices=nodes();
    const once=choices.find(n=>/Just once/i.test(label(n)));if(once) hit(once);
  }
  let opened;
  for(let i=0;i<16 && !opened;i++) {
    opened=page.context().pages().find(p=>p.url().startsWith('content:'));
    if(!opened) await delay(350);
  }
  if(!opened) return 'no inspectable Chrome content-URI page opened from Downloads';
  await opened.getByRole('heading',{name:'Second-reader worksheet',exact:true}).waitFor({timeout:5000});
  assert.equal(await opened.locator('fieldset').count(),5);
  assert.equal(await opened.locator('input:checked').count(),0);
  assert.equal(await opened.locator('#receipt [role=status]').textContent(),'0 of 5 calls entered.');
  assert.ok(!(await opened.locator('body').innerText()).includes('Juniper timing'));
  return 'PASS Chrome displayed the blank, working five-event worksheet through an Android content URI';
}
async function transferThroughFiles(page) {
  const filename='night-clerk-j-0000020.shift.json';
  const shelf=async()=>{
    const move=page.locator('summary').filter({hasText:'Move your shift to another device'});
    for(let i=0;i<3 && !await move.isVisible();i++) {
      await touch(page.getByRole('button',{name:'Logbook',exact:true}));
      await move.waitFor({timeout:2500}).catch(()=>{});
    }
    await touch(move);
  };
  await shelf();
  // Let Android Chrome and Downloads handle the file themselves.
  const session=await page.context().newCDPSession(page);
  await session.send('Browser.setDownloadBehavior',{behavior:'default'});
  await touch(page.getByRole('button',{name:'Save shift file',exact:true}));
  for(let i=0;i<4;i++) {
    if(shell('ls','/sdcard/Download').split(/\r?\n/).includes(filename)) break;
    const confirm=await nativeItem(n=>['Download','Download again','Save'].includes(label(n)) && n.clickable==='true',1);
    if(confirm) hit(confirm);else await delay(500);
  }
  assert.ok(shell('ls','/sdcard/Download').split(/\r?\n/).includes(filename),'Android Downloads did not retain the shift file');
  const clean=await pagesHost();
  const port=adb('reverse','tcp:0','tcp:'+new URL(clean.url).port);
  try {
    await page.goto('http://127.0.0.1:'+port+prefix);
    await page.locator('.docket .count').filter({hasText:'0 / 5 signed'}).waitFor();
    assert.equal((await savedPair(page)).shelf,null);
    await shelf();
    await session.send('Page.setInterceptFileChooserDialog',{enabled:false});
    await touch(page.locator('input[type=file]'));
    const file=await nativeItem(n=>label(n).includes(filename) && n.package?.includes('documentsui'),3);
    assert.ok(file,'Android system picker did not list the downloaded shift');
    hit(file);
    await touch(page.getByRole('button',{name:'Open this shift',exact:true}));
    await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    const imported=await savedPair(page);
    assert.deepEqual(imported.active.calls,['watch','file','wake','watch','file']);
    assert.equal(imported.active.note,'Juniper timing');
    assert.deepEqual(imported.active,imported.shelf);
    console.log('PASS Android Chrome saved the private JSON in Downloads and the Android system picker reopened it on a fresh origin with all five calls and the original signed note.');
    console.log('Worksheet result: '+await blankWorksheet(page)+'.');
  } finally {adb('reverse','--remove','tcp:'+port);await clean.close();}
}

if(['talkback','reader'].includes(process.argv[7])) {
  const {runTalkback}=await import('./android-talkback.mjs');
  await runTalkback({adb,shell,key,tap,openChrome,attach,openAddress},process.argv[7]);
  await new Promise(resolve=>process.stdout.write('',resolve));
  process.exit(0);
}

const host=await pagesHost();
const devicePort=adb('reverse','tcp:0','tcp:'+new URL(host.url).port);
assert.match(devicePort,/^\d+$/);
const url='http://127.0.0.1:'+devicePort+prefix;
let active=true,browser;
try {
  await openChrome();
  browser=await attach();
  console.log('Android '+shell('getprop','ro.build.version.release')+', API '+shell('getprop','ro.build.version.sdk')+', Chrome '+browser.version());
  let page=await openAddress(browser,url+'?night='+publicCode);
  page.setDefaultTimeout(12000);
  const signed=async n=>page.locator('.docket .count').filter({hasText:n+' / 5 signed'}).waitFor();
  await signed(0);
  // A clean launch retains the active shift. Use exact navigation here:
  // Android's omnibox can append the just-visited night query by autocomplete.
  await page.goto(url);
  assert.equal(await page.locator('.status-id').textContent(),'Night '+publicCode);
  const manifest=await page.locator('link[rel=manifest]').evaluate(async link=>({href:link.href,manifest:await (await fetch(link.href)).json()}));
  assert.equal(new URL(manifest.manifest.start_url,manifest.href).href,url);
  const launcher=await shortcut(page);
  console.log('Guest Chrome opened the nested desk. '+launcher+'.');
  const note='Juniper timing';
  await touch(page.locator('.reading[data-id=outpost] > summary'));
  await touch(page.locator('.nc-margin > summary'));
  const box=page.getByRole('textbox',{name:'Reason for this call'});
  await touch(box);
  for(let i=0;i<15 && !shell('dumpsys','input_method').includes('mInputShown=true');i++) await delay(200);
  assert.match(shell('dumpsys','input_method'),/mInputShown=true/);
  // Android delivers these key events to the focused field with its IME open.
  shell('input','text','Juniper%stimings');key('KEYCODE_DEL');
  assert.equal(await box.inputValue(),note);
  console.log('Android keyboard visible and edited the draft.');
  key('KEYCODE_BACK');
  shell('settings','put','system','accelerometer_rotation','0');
  shell('settings','put','system','user_rotation','1');
  await page.waitForFunction(()=>matchMedia('(orientation: landscape)').matches);
  assert.equal(await box.inputValue(),note);
  shell('settings','put','system','user_rotation','0');
  await page.waitForFunction(()=>matchMedia('(orientation: portrait)').matches);
  console.log('Guest rotated through landscape and back.');
  const calls=[1,0,2,1,0];
  const sign=async i=>{
    await touch(page.locator('.order').nth(calls[i]));
    await touch(page.locator('#sign'));
    if(i<4) await signed(i+1);
    else await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  };
  await sign(0);await sign(1);
  console.log('Two calls signed through the Android touchscreen.');
  await touch(page.getByRole('button',{name:'Logbook',exact:true}));
  await touch(page.getByRole('button',{name:'Keep station offline'}));
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const expected={seed:72,edition:'changeover',calls:['watch','file'],note};
  assert.deepEqual(await savedPair(page),{active:expected,shelf:expected});
  // Android redacts the path in dumpsys. Verify the exact URL in the real
  // Chrome tab after launching from the icon.
  const pinned=shell('dumpsys','shortcut').split('ShortcutInfo {').some(info=>info.includes('shortLabel=Night Clerk') && info.includes('dat='+new URL(url).origin+'/') && /flags=.*\[Pin/.test(info));
  console.log('Offline copy ready. Active and shelf records each show the two signed calls and pencil note for '+publicCode+'. Pinned to this origin: '+pinned+'.');
  const before=shell('pidof','com.android.chrome');
  await home();
  await openChrome();
  await page.waitForFunction(()=>document.visibilityState==='visible');
  assert.equal(shell('pidof','com.android.chrome'),before);
  assert.deepEqual(await savedPair(page),{active:expected,shelf:expected});
  await signed(2);
  console.log('Normal Android task return kept the same process, both signed calls and the pencil note.');
  await home();
  // Chrome can flush DOM storage after backgrounding. A JS read above covers
  // the origin's visible records; only a new process can check recovery.
  await delay(6500);
  // Closing both local transports makes a network visit to the source impossible.
  adb('reverse','--remove','tcp:'+devicePort);
  await host.close();active=false;
  shell('am','force-stop','com.android.chrome');
  const priorPid=shell('ps','-A').split('\n').some(line=>line.trim().endsWith(' com.android.chrome'));
  assert.equal(priorPid,false);
  const icon=pinned?await findPinned():null;
  if(icon) hit(icon);
  else await openChrome();
  browser=await attach();
  assert.notEqual(shell('pidof','com.android.chrome'),before);
  const context=browser.contexts()[0];
  let launched=context.pages().find(p=>p.url().startsWith(url));
  for(let i=0;icon && !launched && i<20;i++) {
    await delay(250);
    launched=context.pages().find(p=>p.url().startsWith(url));
  }
  const openedByIcon=Boolean(icon && launched);
  page=launched??context.pages()[0]??await context.newPage();
  if(openedByIcon) {
    await page.locator('#work-title').waitFor();
    assert.equal(page.url(),url);
  }
  const visit=await page.goto(url);
  assert.equal(visit.fromServiceWorker(),true);
  const resumed=await savedPair(page);
  console.log('New process reports '+await page.locator('.status-id').textContent()+'; active calls '+(resumed.active?.calls.length??'missing')+', J-0000020 shelf calls '+(resumed.shelf?.calls.length??'missing')+'.');
  assert.deepEqual(resumed,{active:expected,shelf:expected});
  await signed(2);
  await touch(page.getByRole('button',{name:'Review event 01'}));
  assert.equal(await page.locator('dialog .nc-margin-quote').innerText(),note);
  await touch(page.getByRole('button',{name:'Close',exact:true}));
  for(let i=2;i<5;i++) await sign(i);
  assert.equal(await page.locator('.dawn-list article').count(),5);
  await page.reload();
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sable-ridge.night-clerk.v1')).calls),['watch','file','wake','watch','file']);
  console.log('PASS native IME draft edit, OS rotation, two signatures, background, Chrome process restart without a source connection, preserved signed note, five calls and dawn reload.');
  console.log(openedByIcon?'PASS genuine pinned launcher icon opened the correct offline origin.':launcher+'; exact launch from the home icon was not observed.');
  await transferThroughFiles(page);
} finally {
  if(active) await host.close();
  try {adb('forward','--remove','tcp:'+debugPort);} catch { /* The guest may already be stopping. */ }
  if(browser?.isConnected()) await browser.close();
}
