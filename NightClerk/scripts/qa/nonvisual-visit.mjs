import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

// These calls and reasons were recorded from the public AX evidence before the
// fifth signature. The replay verifies those same papers, with no generator,
// application state, CSS selectors, images or answer-key input.
const code='J-000H72X';
const predictions=[
  ['Wake scientist','124, 356','164, 396','The original local reel, corrected by +44 ms, is within 8 ms including error.'],
  ['Dawn watchlist','No marks','180, 388, 644','The requested patch lacks a second signature. There are no original marks or in-window key contacts.'],
  ['File event','320, 612','280, 572','Both downward key contacts match the downward hut notches.'],
  ['Wake scientist','160, 436, 648, 936','200, 476, 688, 976','The sealed local pickup agrees at all four stamps within the error allowance. The key is disconnected.'],
  ['File event','200, 472, 708','200, 472, 708','The countersigned relay copied the hut. Three upward key contacts account for the three upward crests.']
];
const view={viewport:{width:320,height:696},reducedMotion:'reduce'};
const role=(root,name,label)=>root.getByRole(name,{name:label,exact:typeof label==='string'});
const focusWithin=locator=>locator.evaluate(node=>{
  const active=document.activeElement;
  return active===node || (active!==document.body && active?.contains(node));
});

async function reach(page,locator,traversal='Tab') {
  await locator.waitFor();
  for(let i=0;i<160;i++) {
    if(await focusWithin(locator)) return;
    await page.keyboard.press(traversal);
  }
  throw Error('Could not reach '+locator+' with '+traversal+'.');
}
async function activate(page,target,key='Enter',traversal='Tab') {
  await reach(page,target,traversal);
  await page.keyboard.press(key);
}
const disclose=(page,root,label,traversal='Tab')=>activate(page,root.getByText(label,{exact:true}),'Enter',traversal);
const eventNo=n=>String(n).padStart(2,'0');

async function sign(page,choice,n) {
  const group=role(page,'group','Event disposition');
  await reach(page,role(group,'radio','File event'));
  for(let steps=0;!await focusWithin(role(group,'radio',choice));steps++) {
    assert.ok(steps<3,'Decision is in this radio group');
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Space');
  assert.ok(await role(group,'radio',choice).isChecked());
  await activate(page,role(page,'button',/^Sign/));
  const message='Event '+eventNo(n)+' signed. '+(n===5?'Dawn handover ready.':'Next event on desk.');
  await page.getByRole('status').filter({hasText:message}).waitFor({state:'attached'});
  assert.ok(await focusWithin(page.getByRole('heading',{level:2})),message+' · focus moved to the work heading');
}

async function receiptCheck(page,slot) {
  const [choice,carrier,hut]=predictions[slot];
  const checks=role(page,'region','Follow-up checks');
  for(const title of ['Outpost return','Clock ledger','Service log','Health check']) await disclose(page,checks,title);
  const carrierBook=role(checks,'table','Blue courier book');
  const clock=role(checks,'table','Guard-clock comparison');
  await role(carrierBook,'row','Carrier stamps (ms) '+carrier).waitFor();
  await role(clock,'row','Hut stamps (ms) '+hut).waitFor();
  assert.match(await clock.ariaSnapshot(),/12 ms/);
  if(slot===2 || slot===4) {
    await disclose(page,page,'Read traces as text','Shift+Tab');
    assert.match(await role(page,'region','Strip recorder').ariaSnapshot(),slot===2?/downward notches at 280, 572/:/upward crests at 200, 472, 708/);
  }
  if(slot===0) {
    await disclose(page,page,'Clerk’s margin');
    await reach(page,role(page,'textbox','Reason for this call'));
    await page.keyboard.insertText(predictions[0][3]);
    const cite=role(page,'checkbox',/^Clock ledger/);
    await activate(page,cite,'Space');
    assert.ok(await cite.isChecked());
  }
  await sign(page,choice,slot+1);
}

async function handover(browser,page,folder) {
  assert.match(await page.getByRole('main').ariaSnapshot(),/5 of your calls matched/);
  const opener=role(page,'button',/^Open slip 01/);
  await activate(page,opener);
  const dialog=page.getByRole('dialog');
  await role(dialog,'heading','From the day crew').waitFor();
  const review=await dialog.ariaSnapshot();
  assert.ok(review.includes(predictions[0][3]) && review.includes('Clock ledger'));
  await page.keyboard.press('Escape');
  assert.ok(await focusWithin(opener));
  await disclose(page,page,'Juniper change log','Shift+Tab');
  const dawn=await page.getByRole('main').ariaSnapshot();
  assert.match(dawn,/Juniper pickup/);
  assert.match(dawn,/Hut replay/);
  const file=join(folder,'dawn.html');
  const pending=page.waitForEvent('download');
  await activate(page,role(page,'button','Save handover'),'Enter','Shift+Tab');
  await (await pending).saveAs(file);
  const offline=await browser.newContext({...view,offline:true,javaScriptEnabled:false});
  try {
    const paper=await offline.newPage();
    const external=[];
    paper.on('request',req=>{if(/^https?:/.test(req.url())) external.push(req.url());});
    await paper.goto(pathToFileURL(file).href);
    const log=role(paper,'table','Signed duty log');
    assert.equal(await log.getByRole('row').count(),6);
    assert.match(await log.ariaSnapshot(),/Your call Day crew/);
    for(let i=0;i<5;i++) {
      const cells=log.getByRole('row').nth(i+1).getByRole('cell');
      assert.deepEqual(await cells.allTextContents(),[predictions[i][0],predictions[i][0]]);
    }
    await activate(paper,role(log,'link',/Taking the keys/));
    assert.equal(new URL(paper.url()).hash,'#event-01');
    assert.equal(await role(paper,'table','Guard-clock comparison').count(),5);
    assert.ok((await paper.ariaSnapshot()).includes(predictions[0][3]));
    assert.deepEqual(external,[]);
  } finally {await offline.close();}
}

async function ordinary(browser,site,engine) {
  const page=await browser.newPage(view);
  let cdp;
  try {
    await page.goto(site.url+'?night=000003J');
    const recorder=role(page,'region','Strip recorder');
    const cursor=role(recorder,'slider','Inspect recording time');
    await reach(page,cursor);
    await page.keyboard.press('Home');
    const zero=await cursor.getAttribute('aria-description');
    assert.match(zero,/^0 ms, North head [\d.]+, South head [\d.]+$/);
    await page.keyboard.press('ArrowRight');
    const one=await cursor.getAttribute('aria-description');
    assert.notEqual(one,zero);
    if(engine==='chromium') {
      cdp=await page.context().newCDPSession(page);
      await cdp.send('Accessibility.enable');
      const {nodes}=await cdp.send('Accessibility.getFullAXTree');
      const probe=nodes.find(n=>!n.ignored && n.role.value==='slider' && n.name.value==='Inspect recording time');
      assert.equal(probe.description.value,one);
      assert.ok(probe.properties.some(p=>p.name==='focused' && p.value.value));
      const disclosures=nodes.filter(n=>n.role.value==='DisclosureTriangle').map(n=>n.name.value);
      assert.ok(disclosures.includes('Read traces as text'));
      console.log('Chromium AX ·',probe.role.value,probe.name.value,'·',probe.description.value,'·',disclosures.find(s=>s.startsWith('Outpost strip')));
    }
    await disclose(page,recorder,'Read traces as text');
    const text=await recorder.ariaSnapshot();
    assert.match(text,/North head reached/);assert.match(text,/South head reached/);
    const statuses=page.getByRole('status');
    // Observe existing polite status outputs, excluding the trace's ordinary
    // rapidly changing readout. A screen reader's speech is not measured.
    await page.evaluate(()=>{
      window.qaMessages=[];
      window.qaStatusObserver=new MutationObserver(changes=>{
        const changed=new Set();
        for(const change of changes) {
          let node=change.target.nodeType===Node.ELEMENT_NODE?change.target:change.target.parentElement;
          while(node) {
            if(['status','alert','log'].includes(node.getAttribute('role')) ||
              ['polite','assertive'].includes(node.getAttribute('aria-live'))) {
              changed.add(node);
              break;
            }
            node=node.parentElement;
          }
        }
        for(const node of changed) if(node.textContent.trim()) window.qaMessages.push(node.textContent.trim());
      });
      window.qaStatusObserver.observe(document.body,{subtree:true,childList:true,characterData:true});
    });
    await activate(page,role(recorder,'button','Restart capture'),'Enter','Shift+Tab');
    await statuses.filter({hasText:'Capture complete.'}).waitFor();
    const messages=await page.evaluate(()=>{window.qaStatusObserver.disconnect();return window.qaMessages;});
    assert.deepEqual(messages,['Capture complete.']);
    await sign(page,'Dawn watchlist',1);
    const opening=role(page,'button',/^Review event 01\b/);
    await disclose(page,page,'Outpost strip');
    const layLocal=role(page,'button','Lay Juniper original reel on recorder');
    await activate(page,layLocal);
    await activate(page,opening);
    const dialog=page.getByRole('dialog');
    await disclose(page,dialog,'Outpost strip');
    await activate(page,role(dialog,'button','Lay Juniper relay copy on recorder'));
    assert.equal(await role(dialog,'button','Clear paper').count(),1);
    if(cdp) {
      const {nodes}=await cdp.send('Accessibility.getFullAXTree');
      assert.equal(nodes.filter(n=>!n.ignored && n.role.value==='button' && n.name.value==='Clear paper').length,1);
    }
    assert.match(await role(dialog,'region','Paper on recorder').ariaSnapshot(),/repeats the hut feed/);
    await activate(page,role(dialog,'button','Clear paper'));
    assert.ok(await focusWithin(role(dialog,'slider','Inspect recording time')));
    assert.match(await dialog.ariaSnapshot(),/0 \/ 4 read before signing/);
    await page.keyboard.press('Escape');
    assert.ok(await focusWithin(opening));
    assert.match(await role(page,'region','Paper on recorder').ariaSnapshot(),/Separate local paper/);
    console.log(engine+' · replay status '+JSON.stringify(messages)+' · isolated sealed and active paper controls.');
  } finally {await cdp?.detach();await page.close();}
}

const site=await serve(),folder=await mkdtemp(join(tmpdir(),'nc-nonvisual-'));
try {
  for(const engine of [chromium,firefox,webkit]) {
    const browser=await engine.launch();
    try {
      if(engine===chromium) {
        const desk=await browser.newPage(view);
        await desk.goto(site.url+'?night='+code);
        for(let i=0;i<5;i++) await receiptCheck(desk,i);
        await handover(browser,desk,folder);
        console.log(code+' · five evidence-led calls agreed at dawn, including a cited note, signed focus transitions and the disconnected HTML handover.');
        await desk.close();
      }
      await ordinary(browser,site,engine.name());
    } finally {await browser.close();}
  }
} finally {await site.close();await rm(folder,{recursive:true,force:true});}
