import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {nightCode,ORDERS} from '../../src/core.js';
import {drawSlips,replyFor} from '../../src/roster/dispatch.js';
import {serve} from '../serve.mjs';

const [mode,run,input]=process.argv.slice(2);
if(!['prepare','compare'].includes(mode) || !/^[a-z0-9][a-z0-9-]{0,40}$/.test(run??'') || (mode==='compare' && !input))
  throw Error('Use prepare RUN, then compare RUN ANONYMOUS-DECISIONS.json after the reader submits all 25 calls.');
const root=fileURLToPath(new URL('../../test-results/paper-reader/',import.meta.url));
const dir=join(root,run),reader=join(dir,'reader'),sealed=join(dir,'organizer');
const digest=value=>createHash('sha256').update(value).digest('hex');
const serialize=value=>JSON.stringify(value,null,2)+'\n';
const editions=['duty','extended','comparison','relief','changeover'];
const validCall=value=>ORDERS.some(o=>o.id===value);

async function inspectFile(browser,path,slips,code,nativeSamples) {
  const context=await browser.newContext({offline:true});
  try {
    const tab=await context.newPage(),url=pathToFileURL(path).href,requests=[],errors=[];
    tab.on('request',r=>requests.push(r.url()));tab.on('pageerror',e=>errors.push(e.message));
    await tab.goto(url);
    assert.equal(await tab.getByRole('radio').count(),15);
    assert.equal(await tab.locator('input:checked').count(),0);
    assert.equal(await tab.locator('#receipt textarea').inputValue(),'');
    assert.deepEqual(await tab.locator('article h2').allTextContents(),slips.map(s=>s.title));
    const metadata=await tab.evaluate(()=>[...document.querySelectorAll('*')].flatMap(el=>
      el.getAttributeNames().filter(k=>k.startsWith('data-')).map(k=>[k,el.getAttribute(k)])));
    assert.deepEqual(metadata,[['data-night',code]]);
    const content=await tab.locator('html').textContent();
    const raw=await readFile(path,'utf8');
    const scripts=await tab.locator('script').allTextContents();
    assert.equal(scripts.length,1);
    const scriptHash=digest(scripts[0]);
    for(const [i,slip] of slips.entries()) {
      assert.equal(await tab.locator('article').nth(i).locator('.paper').count(),4);
      const csv=await tab.locator('article').nth(i).locator('a[download]').getAttribute('href');
      assert.equal(digest(csv),nativeSamples[i],'Downloaded CSV differs from the issued native samples.');
      for(const secret of [slip.finding,slip.decisive,slip.storyKey,...ORDERS.map(o=>replyFor(slip,o.id).note)]) {
        assert.ok(!content.includes(secret) && !raw.includes(secret),'Private source field found in worksheet '+code+' event '+(i+1));
      }
    }
    assert.deepEqual(requests,[url]);assert.deepEqual(errors,[]);
    return scriptHash;
  } finally {await context.close();}
}

async function prepare() {
  await mkdir(root,{recursive:true});
  await mkdir(dir); // Never overwrite a previously issued reader run.
  await mkdir(reader);await mkdir(sealed);
  const site=await serve(),browser=await chromium.launch(),records=[],seeds=new Set();
  try {
    for(const edition of editions) {
      let seed;
      do {seed=randomBytes(4).readUInt32BE();} while(seeds.has(seed));
      seeds.add(seed);
      const code=nightCode(seed,edition),slips=drawSlips({seed,edition});
      const context=await browser.newContext();
      try {
        const page=await context.newPage();
        await page.goto(site.url+'?night='+code);
        const nativeSamples=[];
        for(let i=0;i<5;i++) {
          // These independent fixed signatures merely open the download at dawn.
          await page.getByText('Read traces as text',{exact:true}).click();
          nativeSamples.push(digest(await page.locator('#recorder a[download]').getAttribute('href')));
          await page.locator('.order').nth(i%3).click();await page.locator('#sign').click();
        }
        await page.getByText('Compare two desks',{exact:true}).click();
        const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save blank worksheet'}).click()]);
        const name=file.suggestedFilename();
        assert.equal(name,'sable-ridge-'+code.toLowerCase()+'-blank-worksheet.html');
        await file.saveAs(join(sealed,name));
        await copyFile(join(sealed,name),join(reader,name));
        const bytes=await readFile(join(reader,name));
        const script=await inspectFile(browser,join(reader,name),slips,code,nativeSamples);
        const events=[];
        for(const [i,slip] of slips.entries()) {
          await page.locator('.dawn-list [data-review="'+i+'"]').click();
          const verdict=await page.locator('dialog .compare strong').nth(1).textContent();
          assert.equal(verdict,ORDERS.find(o=>o.id===slip.expected).label);
          events.push({event:i+1,title:slip.title,call:slip.expected,finding:slip.finding,decisive:slip.decisive});
          await page.getByRole('button',{name:'Close',exact:true}).click();
        }
        records.push({code,edition,name,bytes:bytes.length,sha256:digest(bytes),script,events});
      } finally {await context.close();}
    }
  } finally {await browser.close();await site.close();}
  assert.equal(new Set(records.map(r=>r.script)).size,1,'The portable controller must be case-independent.');
  const instructions='# Independent worksheet reading\n\nOpen the five HTML files locally. Each contains five fictional events and all the source records available for them. Read only these files and these orders. You can expand or download the supplied native trace samples if useful.\n\n'+
    ORDERS.map(o=>'- '+o.id.toUpperCase()+' — '+o.rule).join('\n')+'\n\n'+
    'Return one anonymous JSON array with five objects. Each object has a "night" string copied from its sheet and an "events" array of five objects in the printed order. Each event has a "call" of "file", "watch" or "wake", and an "evidence" string naming the observation or calculation that led to it. If a measurement is insufficient, record your call and what remains unresolved. Submit the whole array before discussing the results.\n';
  await writeFile(join(reader,'Read first.md'),instructions,{flag:'wx'});
  const key=serialize({version:1,run,records});
  await writeFile(join(sealed,'key.json'),key,{flag:'wx'});
  await writeFile(join(sealed,'key.sha256'),digest(key)+'\n',{flag:'wx'});
  console.log('Reader folder: '+reader+'\nOrganizer folder: '+sealed+'\nSealed SHA-256 '+digest(key));
  for(const r of records) console.log(r.name,r.bytes,r.sha256);
}

async function compare() {
  // Validate and freeze the complete submission before consulting the answer key.
  const raw=await readFile(input),sheet=JSON.parse(raw);
  assert.ok(Array.isArray(sheet) && sheet.length===5 && new Set(sheet.map(r=>r.night)).size===5);
  for(const row of sheet) {
    assert.deepEqual(Object.keys(row).sort(),['events','night']);
    assert.ok(typeof row.night==='string' && row.events.length===5);
    for(const e of row.events) {
      assert.deepEqual(Object.keys(e).sort(),['call','evidence']);
      assert.ok(validCall(e.call) && typeof e.evidence==='string' && e.evidence.trim().length>0);
    }
  }
  const submitted=join(sealed,'decisions-'+digest(raw)+'.json');
  try {await writeFile(submitted,raw,{flag:'wx'});} catch(e) {if(e.code!=='EEXIST') throw e;}
  const key=await readFile(join(sealed,'key.json'));
  assert.equal(digest(key),(await readFile(join(sealed,'key.sha256'),'utf8')).trim());
  const {records}=JSON.parse(key);
  const results=[];
  for(const r of records) {
    for(const folder of [reader,sealed]) assert.equal(digest(await readFile(join(folder,r.name))),r.sha256);
    const entry=sheet.find(s=>s.night===r.code);
    assert.ok(entry,'Missing public night '+r.code);
    const events=r.events.map((e,i)=>({...e,reader:entry.events[i].call,evidence:entry.events[i].evidence,agree:e.call===entry.events[i].call}));
    results.push({edition:r.edition,night:r.code,agreed:events.filter(e=>e.agree).length,events});
  }
  const output=join(sealed,'comparison-'+digest(raw)+'.json');
  await writeFile(output,serialize({responseSHA256:digest(raw),keySHA256:digest(key),results}));
  console.log(results.map(r=>r.edition+' '+r.agreed+'/5').join(', '));
  console.log('Auditable comparison: '+output);
}
if(mode==='prepare') await prepare();else await compare();
