import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {digest,workpaperSample} from '../review/workpaper-sample.mjs';

const [mode,name,sample=name]=process.argv.slice(2);
if(!['blind','compare'].includes(mode)||![name,sample].every(s=>/^[a-z0-9][a-z0-9-]{0,45}$/.test(s??''))) throw Error('Use blind RUN [SAMPLE], or compare RUN after the review is signed.');
const root=new URL('../../shots/workpaper-audit/',import.meta.url);
const run=new URL(name+'/',root);
const reader=new URL('reader/',run);
const json=data=>JSON.stringify(data,null,2)+'\n';
const ids=['outpost','clock','service','health'];
const rulings={'File event':'file','Dawn watchlist':'watch','Wake scientist':'wake'};

async function collect(browser,url,record,n) {
  const {prefix,seed,slot}=record;
  const page=await browser.newPage({viewport:n%2?{width:390,height:844}:{width:1280,height:800},reducedMotion:'reduce'});
  try {
    const code=prefix+seed.toString(36).toUpperCase().padStart(7,'0');
    await page.goto(url+'?night='+code);
    let sheet,orders;
    for(let i=0;i<5;i++) {
      await page.waitForFunction(n=>document.querySelector('.docket .count')?.textContent===n+' / 5 signed',i);
      if(i===slot) {
        orders=await page.locator('.call-card .order').allInnerTexts();
        assert.equal(orders.length,3);
        await page.locator('.nc-rec-description > summary').click();
        sheet={id:'W'+String(n+1).padStart(2,'0'),title:await page.locator('#work-title').innerText(),
          entry:await page.locator('.left-col .log-entry').innerText(),trace:await page.locator('.nc-rec-description p, .nc-rec-description li').allInnerTexts(),papers:[]};
        for(const id of ids) {
          const check=page.locator('.reading[data-id="'+id+'"]');
          await check.locator(':scope > summary').click();
          await check.locator('tbody tr').first().waitFor();
          sheet.papers.push({instrument:await check.locator('.check-name').innerText(),return:await check.locator('.reading-body').innerText()});
        }
      }
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
    }
    await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    await page.locator('.dawn-list [data-review]').nth(slot).click();
    const label=await page.locator('dialog .compare strong').nth(1).textContent();
    const call=rulings[label];
    assert.equal(call,record.expected,'Production ruling differs from sampling stratum');
    assert.ok(!json(sheet).includes(code));
    return {sheet,orders,key:{id:sheet.id,seed,prefix,slot,family:record.family,call}};
  } finally {await page.close();}
}

async function issue() {
  const sampleRows=workpaperSample(sample);
  await mkdir(root,{recursive:true});await mkdir(run);await mkdir(reader);
  const site=await serve();
  const browser=await chromium.launch();
  const rows=[];
  try {
    // Distinct isolated contexts exercise real five-signature state and dawn.
    for(let i=0;i<sampleRows.length;i+=3) {
      rows.push(...await Promise.all(sampleRows.slice(i,i+3).map((record,j)=>collect(browser,site.url,record,i+j))));
    }
  } finally {await browser.close();await site.close();}
  const orders=rows[0].orders;
  for(const row of rows) assert.deepEqual(row.orders,orders);
  const paper=json({orders,sheets:rows.map(r=>r.sheet)});
  const sha=digest(paper);
  const key=json({papersSHA256:sha,sample,rows:rows.map(r=>r.key)});
  await writeFile(new URL('papers.json',reader),paper);
  await writeFile(new URL('judgments.json',reader),json(rows.map(({sheet})=>({id:sheet.id,call:'',reason:'',wording:''}))));
  await writeFile(new URL('sealed-key.json',run),key);
  console.log(json({sheets:rows.length,reader:reader.pathname,papersSHA256:sha,keySHA256:digest(key)}));
}

async function compare() {
  const paper=await readFile(new URL('papers.json',reader),'utf8');
  const keyText=await readFile(new URL('sealed-key.json',run),'utf8');
  const key=JSON.parse(keyText);
  assert.equal(digest(paper),key.papersSHA256);
  const sheets=JSON.parse(paper).sheets;
  const signed=await readFile(new URL('judgments.json',reader),'utf8');
  const answers=JSON.parse(signed);
  assert.equal(answers.length,21);assert.equal(sheets.length,21);assert.equal(key.rows.length,21);
  for(const [i,a] of answers.entries()) {
    assert.equal(a.id,sheets[i].id);assert.equal(a.id,key.rows[i].id);
    assert.ok(Object.values(rulings).includes(a.call) && a.reason?.trim().length>0,'Missing signed call or reasoning');
  }
  const families={};
  const differences=[];
  for(const [i,{id,call,reason,wording}] of answers.entries()) {
    const target=key.rows[i];
    const tally=families[target.family]??={read:0,agreed:0};
    tally.read++;
    if(call===target.call) tally.agreed++;
    else differences.push({id,family:target.family,call,crew:target.call,reason});
    if(wording?.trim()) (tally.wording??=[]).push({id,wording});
  }
  console.log(json({papersSHA256:key.papersSHA256,keySHA256:digest(keyText),judgmentsSHA256:digest(signed),families,differences}));
}
if(mode==='blind') await issue();else await compare();
