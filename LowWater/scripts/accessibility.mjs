import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const tags = ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22a','wcag22aa'];
const require = createRequire(import.meta.url);
const axeFile = require.resolve('axe-core/axe.min.js');
const pages = [], faults = [];
const eligible = new Set(), incomplete = new Set();
let version;
const verbose = process.argv.includes('--details');

async function scan(page, state) {
  const width = page.viewportSize().width;
  const result = await page.evaluate(async tags => {
    const results = await window.axe.run(document,{runOnly:{type:'tag',values:tags}});
    return {
      version:results.testEngine.version,
      passed:results.passes.map(rule=>rule.id),
      inactive:results.inapplicable.map(rule=>rule.id),
      incomplete:results.incomplete.map(rule=>({id:rule.id,targets:rule.nodes.map(node=>node.target)})),
      failed:results.violations.map(rule=>({
        id:rule.id,tags:rule.tags,impact:rule.impact,
        nodes:rule.nodes.map(node=>({target:node.target,reason:node.failureSummary})),
      })),
    };
  },tags);
  version = result.version;
  const label = width+'px / '+state;
  for(const id of [...result.passed,...result.inactive,...result.incomplete.map(r=>r.id),...result.failed.map(r=>r.id)]) eligible.add(id);
  for(const rule of result.incomplete) incomplete.add(rule.id);
  if(result.failed.length) faults.push({screen:label,rules:result.failed});
  pages.push(label);
  console.log(label+' — '+result.failed.length+' violations, '+result.incomplete.length+' incomplete');
  for(const failure of result.failed) console.error(JSON.stringify(failure));
  if(verbose) console.log(JSON.stringify({passed:result.passed,inactive:result.inactive,incomplete:result.incomplete}));
}

async function tabTo(page, target) {
  await target.waitFor({state:'visible'});
  for(let i=0;i<42;i++) {
    if(await target.evaluate(el=>el===document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('Could not reach '+await target.evaluate(el=>el.outerHTML.slice(0,150))+' with Tab.');
}

async function activate(page, name) {
  await tabTo(page,page.getByRole('button',{name,exact:true}));
  await page.keyboard.press('Enter');
}

async function focused(target, description) {
  assert.ok(await target.evaluate(el=>el===document.activeElement),'Expected focus on '+description);
}

async function auditAt(browser,url,width,height,route) {
  const page=await browser.newPage({
    viewport:{width,height}, deviceScaleFactor:1,
    hasTouch:width<500,isMobile:width<500,reducedMotion:'reduce',
  });
  const network=[],errors=[];
  page.on('request',request=>{if(!request.url().startsWith(url) && !request.url().startsWith('data:'))network.push(request.url());});
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(url);
  await page.addScriptTag({path:axeFile});
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.keyboard.press('Tab');
  await focused(page.getByRole('link',{name:'Skip to the story'}),'skip link');
  await page.keyboard.press('Enter');
  await focused(page.locator('#story'),'story landmark');
  await scan(page,'cover');
  await activate(page,'Sound off');
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true');
  await scan(page,'cover with sound enabled');
  await activate(page,'Sound on');

  const book=page.locator('#book');
  await tabTo(page,book);await page.keyboard.press('Enter');
  await scan(page,'empty fieldbook');
  await page.keyboard.press('Escape');await focused(book,'notebook opener');
  await activate(page,'Walk in silence');
  await focused(page.locator('#title'),'arrival heading');
  await scan(page,'lower quay');

  async function note(index = 0) {
    const opener = page.locator('.pin').nth(index);
    const target = await opener.boundingBox();
    assert.ok(target.width >= 44 && target.height >= 44,'Field-note pins retain their 44-pixel targets.');
    await tabTo(page,opener);await page.keyboard.press('Enter');
    await scan(page,'field note / '+await page.locator('#note-title').textContent());
    await page.keyboard.press('Escape');await focused(opener,'field-note pin');
  }
  await note(0);
  const readPin = page.locator('.pin').first();
  assert.equal(await readPin.getAttribute('aria-description'),'Already in your fieldbook');
  assert.equal(await readPin.getAttribute('data-read'),'true');
  assert.equal(await page.locator('.pin').nth(1).getAttribute('aria-description'),null);
  const readTitle = await page.locator('#note-title').textContent();
  const readText = await page.locator('#note-text').textContent();
  await tabTo(page,book);await page.keyboard.press('Enter');
  const savedNote = page.locator('.observations');
  const fold = savedNote.locator('summary');
  assert.equal(await fold.textContent(),'One field note');
  assert.equal(await savedNote.evaluate(el=>el.open),false);
  await tabTo(page,fold);await page.keyboard.press('Enter');
  const article = savedNote.getByRole('article');
  await article.waitFor();
  await focused(fold,'expanded note disclosure');
  assert.equal(await article.getByRole('heading').textContent(),readTitle);
  assert.equal(await article.locator('p').textContent(),readText);
  assert.equal(await article.locator('canvas').getAttribute('aria-hidden'),'true');
  const overflows = await page.locator('#book-dialog').evaluate(el=>el.scrollWidth>el.clientWidth);
  assert.equal(overflows,false,'Expanded field note must fit the notebook.');
  await scan(page,'expanded saved field note');
  if(process.argv.includes('--capture')) {
    await mkdir('shots/accessibility',{recursive:true});
    await article.screenshot({path:'shots/accessibility/saved-note-'+width+'.png'});
  }
  await page.keyboard.press('Escape');await focused(book,'saved note fieldbook opener');
  await note(1);

  await activate(page,'Take a rubbing');
  await page.keyboard.press('Escape');await focused(button('Take a rubbing'),'rubbing opener after cancellation');
  await activate(page,'Take a rubbing');
  const box = await page.locator('#wax').boundingBox();
  await page.mouse.move(box.x+box.width*.20,box.y+box.height*.5);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.75,box.y+box.height*.5,{steps:6});
  await page.mouse.up();
  const fraction=await page.locator('.wax-meter progress').evaluate(el=>el.value);
  assert.ok(fraction>0 && fraction<1,'A manual stroke should leave a partial sheet.');
  await scan(page,'partial manual rubbing');
  await activate(page,'Rub automatically');
  await scan(page,'completed automatic rubbing');
  await activate(page,'Lift the paper');await focused(page.locator('#title'),'found impression heading');
  await scan(page,'collected impression');
  await activate(page,'Follow the road');
  await scan(page,'fork');

  async function takeSheet() {
    await activate(page,'Take a rubbing');await activate(page,'Rub automatically');await activate(page,'Lift the paper');
  }
  await activate(page,route==='orchard'?'Orchard stair':'Old slipway');
  await scan(page,route+' approach');await note(0);await note(1);
  await takeSheet();await activate(page,'Walk to the school');await note(0);await note(1);
  await takeSheet();await activate(page,'Return to the village');
  await scan(page,route+' return shore');

  const opener=button('Hold up the rubbing');
  await activate(page,'Hold up the rubbing');
  await scan(page,'unmatched tracing');
  await page.keyboard.press('Escape');await focused(opener,'tracing opener');
  await activate(page,'Hold up the rubbing');
  const range=page.getByRole('slider',{name:'Slide the rubbing over the carving'});
  await tabTo(page,range);
  await page.keyboard.press('End');
  await scan(page,'aligned tracing');
  await activate(page,'Lower the sheet');await focused(page.locator('#title'),'ending heading');
  await scan(page,route+' ending');
  await activate(page,'View your fieldbook');await scan(page,'finished fieldbook');
  const download = page.waitForEvent('download');
  await activate(page,'Save fieldbook');
  assert.equal((await download).suggestedFilename(),'low-water-'+route+'-fieldbook.png');
  await page.getByRole('status').filter({hasText:'ready to save'}).waitFor();
  await scan(page,'fieldbook download status');
  await page.keyboard.press('Escape');await focused(button('View your fieldbook'),'ending fieldbook opener');
  await activate(page,'Revisit the fork');
  await tabTo(page,book);await page.keyboard.press('Enter');
  const disclosure=page.locator('.earlier-sheets summary');
  await tabTo(page,disclosure);await page.keyboard.press('Enter');
  await page.locator('.crossing-print canvas').waitFor();
  await scan(page,'earlier field sheet preview');
  await page.keyboard.press('Escape');await focused(book,'archive opener');
  assert.deepEqual(network,[],'No external requests may supply the app or its audit.');
  assert.deepEqual(errors,[]);
  await page.close();
}

const local=await serve();
let browser;
try {
  browser=await chromium.launch();
  await auditAt(browser,local.url,1200,820,'orchard');
  await auditAt(browser,local.url,320,568,'slipway');
  console.log('axe-core '+version+' ran '+[...eligible].length+' eligible rules across '+pages.length+' screen/viewport combinations.');
  console.log('WCAG tags: '+tags.join(', '));
  console.log('Rule IDs: '+[...eligible].sort().join(', '));
  console.log('Incomplete rule IDs requiring manual judgment: '+([...incomplete].sort().join(', ') || 'none'));
  assert.equal(faults.length,0,'Screens with axe-detected violations: '+faults.map(item=>item.screen).join(', '));
} finally {
  await browser?.close();
  await local.close();
}
