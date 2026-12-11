import {withPlate,ready} from './browser.mjs';import {createRequire} from 'node:module';import {writeFile,mkdir} from 'node:fs/promises';import assert from 'node:assert/strict';
const req=createRequire(import.meta.url),axe=req.resolve('axe-core/axe.min.js'),reports=[];
const destinations=[['opening','', '#wheel'],['glass','#openLoupe','#loupe-reading'],['sighting-rule','#openRule','#oa-rule'],['guide','#guide','.rd-list'],['chart','#expandChart','.sky-wide'],['sights','#openSights','.sl-map'],['register','#openRegister','.rg-field'],['globe','#openRegister #openGlobe','.cg'],['returns','#expandChart #openReturns','.rc'],['saturn','#show-cabinet #openSaturn','.sa'],['notebook','#openPress #openNotebook','.nb'],['relief','#openRelief','.relief-planet'],['phases','#show-cabinet','[data-study=phase]'],['planes','#show-cabinet [data-study=inclination]','.ca-plate'],['proportions','#show-cabinet [data-study=scale]','.ca-plate'],['eyepiece','#show-cabinet #openEyepiece','.ey-bench'],['transit','#show-cabinet #openTransit','[data-tr=sky]'],['scale','#show-cabinet #openScaleWalk','.sw-settings'],['almanac','#openAlmanac','.alm'],['JPL','#openAlmanac [data-sheet=reckon]','[data-sheet=reckon]'],['press','#openPress','.print-form'],['paper','#openPress #openKit','#kit button']];
const args=process.argv.slice(2),narrow=args.includes('--narrow'),engine=args.find(s=>['chromium','webkit','firefox'].includes(s))??'chromium',subset=args.find(s=>s.startsWith('--only='))?.slice(7).split(',');
await withPlate(async(b,url)=>{
 const p=await b.newPage({viewport:narrow?{width:320,height:720}:{width:1366,height:860},reducedMotion:'reduce'});
 await ready(p,url);await p.addScriptTag({path:axe});
 for(const [name,chain,visible] of destinations){
  if(subset&&!subset.includes(name))continue;
  while(await p.locator('dialog[open]').count())await p.keyboard.press('Escape');if(await p.locator('#closeLoupe').isVisible())await p.locator('#closeLoupe').click();if(await p.locator('#openRule').getAttribute('aria-pressed')==='true')await p.locator('#all').click();
  for(const step of chain.split(' ').filter(Boolean))await p.locator(step).first().click();
  await p.locator(visible).first().waitFor();await p.evaluate(()=>document.fonts.ready);
  const result=await p.evaluate(async()=>{
   const r=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']});
   return r.violations.map(v=>({id:v.id,impact:v.impact,total:v.nodes.length,examples:v.nodes.slice(0,10).map(n=>({target:n.target,detail:n.failureSummary}))}));});
  const overflow=await p.evaluate(()=>{const d=document.activeElement?.closest('dialog[open]')??document.documentElement;return Math.max(0,d.scrollWidth-d.clientWidth)});
  reports.push({plate:name,overflow,violations:result});console.log(name+' overflow='+overflow+' '+result.map(v=>v.id+'('+v.total+')').join(' '));
 }
 await p.close()
},engine);
await mkdir('.cache/access',{recursive:true});await writeFile('.cache/access/'+engine+'-'+(narrow?'narrow':'desktop')+'.json',JSON.stringify(reports,null,2));
if(!args.includes('--audit'))assert.ok(reports.every(s=>s.overflow<=1&&!s.violations.length),'One or more accessibility checks need review');
