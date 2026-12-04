import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const [mode,name,sample=name]=process.argv.slice(2);
if(!['blind','compare'].includes(mode) || ![name,sample].every(s=>/^[a-z0-9][a-z0-9-]{0,45}$/.test(s??''))) {
  throw new Error('Use blind RUN to issue sheets or compare RUN after recording independent judgments.');
}
const root=new URL('../../shots/changeover-audit/',import.meta.url);
const folder=new URL(name+'/',root);
const sums=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=data=>JSON.stringify(data,null,2)+'\n';
const file=name=>new URL(name,folder);
const calls={'File event':'file','Dawn watchlist':'watch','Wake scientist':'wake'};

async function issue() {
  await mkdir(root,{recursive:true});
  await mkdir(folder);
  const site=await serve(),browser=await chromium.launch();
  const records=[];
  try {
    const seeds=[12,72,...[1,2,3].map(i=>parseInt(sums(sample+'/'+i).slice(0,8),16))];
    for(const [which,seed] of seeds.entries()) {
      const page=await browser.newPage({viewport:which%2?{width:320,height:696}:{width:1280,height:800}});
      try {
        await page.goto(site.url+'?night=J-'+seed.toString(36).padStart(7,'0').toUpperCase());
        const night=[];
        for(let i=0;i<5;i++) {
          await page.waitForFunction(n=>document.querySelector('.docket .count').textContent===n+' / 5 signed',i);
          const sheet={title:await page.locator('#work-title').textContent(),entry:await page.locator('.left-col .log-entry').textContent(),
            strip:await page.locator('.nc-rec-description p').allTextContents(),papers:[]};
          for(const id of ['outpost','clock','service','health']) {
            const check=page.locator('.reading[data-id="'+id+'"]');
            await check.locator(':scope > summary').click();
            await check.locator('table tbody tr').first().waitFor();
            sheet.papers.push(await check.locator('.reading-body').innerText());
          }
          night.push({sort:sums(seed+'|'+i+'|'+sample),sheet});
          await page.locator('.order').first().click();
          await page.locator('#sign').click();
        }
        await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
        for(const [i,row] of night.entries()) {
          await page.locator('.dawn-list [data-review]').nth(i).click();
          const ruling=await page.locator('dialog .compare strong').nth(1).textContent();
          assert.ok(Object.hasOwn(calls,ruling));
          records.push({...row,call:calls[ruling]});
          await page.getByRole('button',{name:'Close',exact:true}).click();
        }
      } finally {await page.close();}
    }
  } finally {await browser.close();await site.close();}
  records.sort((a,b)=>a.sort.localeCompare(b.sort));
  const sheets=records.map((r,i)=>({id:'R'+String(i+1).padStart(2,'0'),...r.sheet}));
  const source=json(sheets);
  await writeFile(file('papers.json'),source);
  await writeFile(file('key.json'),json({digest:sums(source),calls:records.map(r=>r.call)}));
  await writeFile(file('judgments.json'),json(sheets.map(({id})=>({id,call:'',reason:''}))));
  console.log('Issued '+sheets.length+' visitor-visible sheets. Record a call and reason for each in judgments.json before comparing.');
}
async function compare() {
  const paper=await readFile(file('papers.json'),'utf8'),sheets=JSON.parse(paper);
  const key=JSON.parse(await readFile(file('key.json'),'utf8'));
  const sealed=await readFile(file('judgments.json'),'utf8'),answers=JSON.parse(sealed);
  assert.equal(sums(paper),key.digest);
  assert.equal(answers.length,sheets.length);
  const misses=[];
  for(const [i,answer] of answers.entries()) {
    assert.equal(answer.id,sheets[i].id);
    assert.ok(Object.values(calls).includes(answer.call) && answer.reason.trim().length>0);
    if(answer.call!==key.calls[i]) misses.push({id:answer.id,yours:answer.call,crew:key.calls[i]});
  }
  console.log(json({judgmentsSHA256:sums(sealed),sheetsSHA256:key.digest,reviewed:answers.length,disagreements:misses}));
}
if(mode==='blind') await issue();else await compare();
