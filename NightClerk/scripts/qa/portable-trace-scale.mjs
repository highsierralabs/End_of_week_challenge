import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {blankShift} from '../../src/core.js';
import {codeOf} from '../../src/roster/identity.js';
import {drawSlips} from '../../src/roster/dispatch.js';
import {handoverDocument} from '../../src/logbook/report.js';
import {worksheetDocument} from '../../src/second-reader/worksheet.js';

const target=process.argv[2];
if(target) await mkdir(target,{recursive:true});
const shift=blankShift(41207,'changeover');
shift.calls=['file','watch','wake','watch','file'];
const slips=drawSlips(shift);
function contrast(ink,paper) {
  function luminance(css) {
    const [r,g,b]=css.match(/[\d.]+/g).map(Number).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b;
  }
  return (luminance(paper)+.05)/(luminance(ink)+.05);
}
const browser=await chromium.launch();
try {
  const context=await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:320,height:720}});
  for(const [name,document] of [['signed',handoverDocument(shift,slips)],['blank',worksheetDocument(codeOf(shift),slips)]]) {
    const page=await context.newPage();await page.setContent(document);
    const figures=page.locator('.portable-trace');assert.equal(await figures.count(),5);
    for(const [i,slip] of slips.entries()) {
      const figure=figures.nth(i);
      assert.equal(await figure.locator('figcaption').textContent(),slip.traceNote);
      const chart=figure.getByRole('img');
      const label=await chart.getAttribute('aria-label');
      for(const channel of slip.channels) assert.ok(label.includes(channel.label));
      assert.ok(label.includes('0 to '+slip.durationMs+' milliseconds') && label.includes('amplitude from 0 to 1'));
      const numbers=await figure.locator('.time-marks span').allTextContents();
      assert.equal(numbers[0],'0');assert.equal(Number(numbers.at(-1)),slip.durationMs);
      const readable=await figure.evaluate((el,duration)=>{
        const labels=[...el.querySelectorAll('.time-marks span')];
        const strips=[...el.querySelectorAll('svg')];
        return labels.every((label,i)=>{
          const box=label.getBoundingClientRect(),center=(box.left+box.right)/2;
          return box.left>=0 && box.right<=innerWidth && parseFloat(getComputedStyle(label).fontSize)>=12
            && (i===0 || labels[i-1].getBoundingClientRect().right+2<=box.left)
            && strips.every(svg=>{
              const plot=svg.getBoundingClientRect();
              return Math.abs(plot.left+Number(label.textContent)/duration*plot.width-center)<1;
            });
        });
      },slip.durationMs);
      assert.ok(readable,name+' event '+(i+1)+' should align both sample grids with legible tick labels');
      const sampleCounts=await chart.locator('polyline').evaluateAll(lines=>lines.map(line=>line.points.length));
      assert.deepEqual(sampleCounts,slip.channels.map(c=>c.samples.length));
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(target) await figures.first().screenshot({path:join(target,name+'-320.png')});
    for(const media of ['screen','print']) {
      await page.emulateMedia({media});
      const strips=await figures.first().locator('svg').evaluateAll(list=>list.map(svg=>({
        ink:getComputedStyle(svg.querySelector('polyline')).stroke,grid:getComputedStyle(svg.querySelector('path')).stroke,
        paper:getComputedStyle(svg).backgroundColor
      })));
      for(const strip of strips) {
        assert.ok(contrast(strip.ink,strip.paper)>=4.5);
        assert.ok(contrast(strip.grid,strip.paper)>=3);
      }
    }
    for(const format of ['A4','Letter']) {
      const output=await page.pdf({format,printBackground:false});
      assert.ok(output.subarray(0,5).equals(Buffer.from('%PDF-')));
      if(target) await writeFile(join(target,name+'-'+format+'.pdf'),output);
    }
    await page.close();
  }
  console.log('PASS signed and blank paper scales at 320 px, aligned native samples and time labels on ten figures, and A4/Letter output without background printing.');
} finally {await browser.close();}
