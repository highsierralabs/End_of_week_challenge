// Build the four-sheet public companion from the actual print studio and star chart.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {withPlate,ready} from './browser.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=join(root,'public/field'),work=join(root,'.cache/field-print');
await Promise.all([mkdir(out,{recursive:true}),mkdir(work,{recursive:true})]);
await withPlate(async(browser,url)=>{
  const p=await browser.newPage({viewport:{width:1280,height:820},reducedMotion:'reduce'});
  await ready(p,url);
  await p.locator('#expandChart').click();
  const chart=p.locator('#chart-wide svg.sky-plate');
  await chart.waitFor();await p.evaluate(()=>document.fonts.ready);
  // Retain ink, weights and placement of the real dated cartography outside its web stylesheet.
  const svg=await chart.evaluate(s=>{
    const clone=s.cloneNode(true);
    const orig=[...s.querySelectorAll('text')],copies=[...clone.querySelectorAll('text')];
    orig.forEach((el,i)=>{const css=getComputedStyle(el),d=copies[i];
      for(const prop of ['font-size','font-weight','font-style','fill','stroke','stroke-width','stroke-linejoin','paint-order','letter-spacing','opacity'])d.style.setProperty(prop,css.getPropertyValue(prop));
      d.style.fontFamily='KitBook, Georgia, serif';
    });
    clone.querySelectorAll('[tabindex]').forEach(n=>n.removeAttribute('tabindex'));
    clone.setAttribute('class','field-chart');return clone.outerHTML;
  });
  assert.ok(svg.includes('30 Oct')&&svg.includes('12 Jan'));
  await p.keyboard.press('Escape');await p.locator('#openPress').click();await p.locator('#openKit').click();
  await p.waitForFunction(()=>document.querySelector('[data-print]')?.disabled===false);
  for(const [format,filename,width,height] of [['A4','a4',210,297],['Letter','letter',215.9,279.4]]){
    await p.getByLabel('Volvelle paper size').selectOption(format);
    await p.waitForFunction(()=>document.querySelector('[data-print]')?.disabled===false);
    const source=await p.locator('.pk-print-frame').getAttribute('srcdoc');
    const proof=await browser.newPage();await proof.setContent(source,{waitUntil:'load'});
    assert.equal(await proof.locator('.pk-leaf').count(),3);
    await proof.evaluate(({svg,width,height})=>{
      document.title='The Observer’s Atlas — The Westward Passage of Mars';
      document.head.insertAdjacentHTML('beforeend','<meta name="author" content="The Observer’s Atlas">');
      const css=document.createElement('style');
      css.textContent='.field-page{position:relative;width:'+width+'mm;height:'+height+'mm;box-sizing:border-box;break-before:page;display:grid;place-items:center;background:white;color:#352e22;-webkit-print-color-adjust:exact;print-color-adjust:exact}.field-mat{width:190mm;height:254mm;box-sizing:border-box;border:.32mm solid #6f5a3a;outline:.15mm solid #b89967;outline-offset:-1.25mm;background:#f9f3e5;padding:7.5mm 8mm;position:relative;font:12.2pt/1.26 KitBook,Georgia,serif}.field-head,.field-foot{display:flex;align-items:center;justify-content:space-between;font:8pt Georgia,serif;letter-spacing:.11em;text-transform:uppercase}.field-head{padding-bottom:3.5mm;border-bottom:.23mm solid #a89069}.field-mat h1{font:27pt/1.1 KitDisplay,Georgia,serif;text-align:center;margin:5mm 0 1mm}.field-sub{text-align:center;font-style:italic;margin:0 0 4.5mm}.field-mat .field-chart{display:block;position:static;width:100%;height:auto;max-height:99mm}.field-key{display:flex;justify-content:center;align-items:center;gap:2.5mm;font:italic 9pt Georgia,serif;margin:2.5mm 0 4mm}.field-key span{width:8mm;border-top:.5mm solid #493e2c}.field-key .dotted{border-top-style:dotted}.field-row{display:grid;grid-template-columns:1fr 1fr;gap:6mm;border-top:.23mm solid #aa9167;padding-top:3mm}.field-mat h2{font:16pt/1.1 KitDisplay,Georgia,serif;margin:0 0 1.4mm}.field-mat p{margin-top:0}.field-q{margin:2.8mm 0 0;padding:2.5mm 3.2mm;border:.2mm solid #ad9369;font-size:11pt;line-height:1.25}.field-notes{margin:5mm 0 0;font:italic 10.5pt KitBook,Georgia,serif;color:#5b4c36}.field-notes b{display:block;font:8pt Georgia,serif;letter-spacing:.11em;text-transform:uppercase;margin-bottom:1.7mm}.field-notes i{display:inline-block;min-width:39mm;border-bottom:.18mm solid #9a896e;margin:0 2mm}.field-credit{position:absolute;bottom:11mm;left:8mm;right:8mm;margin:0;color:#5b4c36;font:8pt KitBook,Georgia,serif}.field-credit a{color:inherit;text-decoration:none}.field-foot{position:absolute;bottom:5mm;left:8mm;right:8mm;border-top:.2mm solid #ad9369;padding-top:2mm;font-size:7pt;letter-spacing:.06em}.field-sub,.field-key,.field-row p,.field-q{orphans:2;widows:2}.field-row p{margin-bottom:0}';
      document.head.append(css);
      const leaf=document.createElement('section');leaf.className='field-page';
      leaf.innerHTML='<article class="field-mat"><header class="field-head"><span>The Observer’s Atlas</span><span>Field sheet IV · Taurus</span></header><h1>The Westward Passage of Mars</h1><div class="field-sub">A facing leaf for the paper volvelle &nbsp; · &nbsp; 8 December 2022, 00:00 UTC</div>'+svg+'<div class="field-key"><span></span>Travelled by 8 December <span class="dotted"></span> Still to come &nbsp; ◇ &nbsp; Station</div><div class="field-row"><section><h2>I. Set the hands</h2><p>Use Sheet III to place Earth and Mars at the same 76° division. Earth sits on the inner track. The paper spaces the orbits for clarity, so a straightedge across these hands cannot give a sky bearing.</p></section><section><h2>II. Read the sky</h2><p>Start at the diamond marked 30 Oct. Follow the solid line to the December bead, then the dotted line to 12 Jan. East is on the left. Which way does Mars travel between the diamonds?</p></section></div><p class="field-q"><strong>A second sight.</strong> On a common distance scale the Earth-to-Mars bearing fell from 85.30° on 30 October to 75.87° on 8 December. That is 9.43° west. Mars continued around the Sun while the faster Earth passed it.</p><div class="field-notes"><b>Observer’s record</b>First turning date <i>&nbsp;</i> &nbsp; Second turning date <i>&nbsp;</i></div><aside class="field-credit">Star positions adapted from <a href="https://github.com/astronexus/HYG-Database">HYG 4.1, David Nash / Astronexus</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Planet positions computed with Astronomy Engine.</aside><footer class="field-foot"><span>Fixed J2000 star field · Geocentric chart</span><span>Vol. I &nbsp; ✦ &nbsp; IV</span></footer></article>';
      document.body.append(leaf);
    },{svg,width,height});
    await proof.evaluate(()=>document.fonts.ready);
    const pdf=join(work,'mars-'+filename+'.pdf');
    await proof.pdf({path:pdf,preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,tagged:true});
    await proof.close();
    const info=execFileSync('pdfinfo',['-f','1','-l','4',pdf],{encoding:'utf8'});
    assert.match(info,/Pages:\s+4\b/);
    const sizes=[...info.matchAll(/Page\s+\d+ size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/g)];
    assert.equal(sizes.length,4);for(const m of sizes){assert.ok(Math.abs(+m[1]-width*72/25.4)<1.5&&Math.abs(+m[2]-height*72/25.4)<1.5)}
    const words=execFileSync('python',['-X','utf8','-c','import sys; from pypdf import PdfReader; sys.stdout.buffer.write(PdfReader(sys.argv[1]).pages[3].extract_text().encode("utf-8"))',pdf],{encoding:'utf8'});for(const s of ['Westward Passage','30 Oct','12 Jan','9.43','85.30','75.87','J2000'])assert.ok(words.includes(s),s);
    execFileSync('pdftoppm',['-scale-to','930','-png',pdf,join(work,filename)],{stdio:'inherit'});
    // Read the printed black calibration bar from a 254 dpi raster at ten pixels per mm.
    const stem=join(work,filename+'-measure');execFileSync('pdftoppm',['-f','1','-l','1','-r','254','-gray','-singlefile',pdf,stem]);
    const raw=await readFile(stem+'.pgm');const hdr=raw.subarray(0,100).toString('ascii').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);assert.ok(hdr);
    const w=+hdr[1],h=+hdr[2],offset=hdr[0].length,sx=w/width,sy=h/height,x=((width-190)/2+11)*sx,y=((height-254)/2+236)*sy;
    const spans=[];for(let yy=Math.round(y)-4;yy<=Math.round(y)+4;yy++){let run=0,max=0;for(let xx=Math.round(x)-8;xx<Math.round(x+50*sx)+9;xx++){run=raw[offset+yy*w+xx]<135?run+1:0;max=Math.max(max,run)}spans.push(max/sx)}
    const length=Math.max(...spans);assert.ok(Math.abs(length-50)<.55,'printed rule '+length);
    const data=await readFile(pdf);await writeFile(join(out,'mars-'+filename+'.pdf'),data);
    console.log(format+' four pages; printable rule '+length.toFixed(2)+' mm; '+data.length+' bytes.');
  }
});
