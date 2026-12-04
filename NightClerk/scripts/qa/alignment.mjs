import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {makeNight} from '../../src/cases.js';
import {nightCode} from '../../src/core.js';
import {witnessTicket} from '../../src/witness/tickets.js';
import {timeWindow} from '../../src/recorder.js';

const server=await serve(),browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const desk=page.locator('#recorder'),review=page.locator('#review-recorder');
const source=(parent,id)=>parent.locator('.reading[data-id="'+id+'"]');
const slider=owner=>owner.getByRole('slider',{name:'Inspect recording time'});

async function visit(seed,edition='duty') {
  await page.goto(server.url+'?night='+nightCode(seed,edition));
  const linked=page.getByRole('button',{name:'Open the linked night'});
  if(await linked.isVisible()) {
    await linked.tap();
    await page.getByRole('dialog').waitFor({state:'hidden'});
  }
  await slider(desk).waitFor();
  assert.equal(await page.locator('.nc-paper-offer, .nc-paper-panel').count(),0);
}
async function request(owner,id) {
  const target=source(owner,id);
  await target.locator('summary').first().press('Enter');
  await target.locator('figure').waitFor();
  return target;
}
async function align(owner,id) {
  const issued=await request(owner,id);
  const button=issued.getByRole('button',{name:/^Lay .* on recorder$/});
  assert.ok((await button.boundingBox()).height>=44);
  await button.press('Enter');
  const panel=owner.locator('.nc-paper-panel');
  await panel.waitFor();
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  assert.ok(await panel.locator('strong').evaluate(el=>el===document.activeElement));
  return panel;
}
async function sign() {
  await page.locator('.order').first().tap();
  await page.locator('#sign').tap();
  await page.getByRole('button',{name:'Review event 01'}).waitFor();
}

// Use recorded samples and original divisions for the expected physical
// coordinates. The check measures rendered pixels, including clipped edges.
async function verifyReel(owner,slip,view) {
  const ticket=witnessTicket(slip);
  const lo=view.start*slip.durationMs,hi=view.end*slip.durationMs;
  const expected=ticket.marks.map(m=>ticket.form==='relay'?[m.displayMs,m.displayMs]:
    [m.paperMs-ticket.divisionMs/2,m.paperMs+ticket.divisionMs/2]).filter(([a,b])=>a<=hi && b>=lo);
  const plots=owner.locator('.nc-rec-tracebox');
  for(const plot of await plots.all()) {
    const geometry=await plot.evaluate(node=>{
      const box=node.getBoundingClientRect();
      return {x:box.x,width:node.clientWidth,marks:Array.from(node.querySelectorAll('.nc-paper-layer i'),glyph=>{
        const r=glyph.getBoundingClientRect();
        return {left:r.x-box.x,right:r.right-box.x};
      })};
    });
    assert.equal(geometry.marks.length,expected.length);
    expected.forEach(([a,b],i)=>{
      const px=t=>(Math.max(lo,Math.min(hi,t))-lo)/(hi-lo)*geometry.width;
      const detail=JSON.stringify({kind:ticket.form,index:i,actual:geometry.marks[i],expected:[px(a),px(b)]});
      assert.ok(Math.abs(geometry.marks[i].left-px(a))<=2.1,detail);
      assert.ok(Math.abs(geometry.marks[i].right-px(b))<=2.1,detail);
    });
  }
  assert.match(await owner.locator('.nc-paper-panel summary').innerText(),new RegExp(expected.length+' of '+ticket.marks.length+' in view'));
}

try {
  const [original]=makeNight(54);
  await visit(54);
  let panel=await align(page,'outpost');
  assert.match(await panel.innerText(),/Separate local paper.*20 ms.*±10 ms/);
  await panel.locator('summary').tap();
  assert.equal(await panel.locator('li').count(),witnessTicket(original).marks.length);
  await verifyReel(desk,original,{start:0,end:1});
  const cursor=slider(desk);
  await desk.getByText('Compare traces',{exact:true}).tap();
  await desk.getByText('Measure threshold spans',{exact:true}).tap();
  await desk.getByRole('button',{name:'Pin cursor'}).tap();
  const centered=+(await cursor.getAttribute('aria-valuenow'))/+(await cursor.getAttribute('aria-valuemax'));
  await desk.getByRole('button',{name:'Zoom 4 times'}).tap();
  await verifyReel(desk,original,timeWindow(4,centered));
  await cursor.press('End');
  await verifyReel(desk,original,{start:.75,end:1});
  assert.match(await desk.locator('.nc-rec-ref-time').innerText(),/before window/);
  assert.equal(await desk.locator('.nt-rule').count(),1);
  await desk.getByRole('button',{name:'Restart capture'}).tap();
  await desk.getByText('Capture complete.',{exact:true}).waitFor();
  await verifyReel(desk,original,{start:.75,end:1});
  await desk.getByRole('button',{name:'Overlay traces'}).tap();
  assert.equal(await desk.locator('.nc-paper-layer:visible').count(),1);
  assert.equal(await desk.locator('.nc-rec-ink:visible').count(),2);
  assert.ok(!((await page.locator('body').textContent()).includes(original.finding)));
  await panel.getByRole('button',{name:'Clear paper'}).press('Enter');
  assert.equal(await desk.locator('.nc-paper-layer, .nc-paper-panel').count(),0);
  assert.ok(await cursor.evaluate(el=>el===document.activeElement));
  assert.equal(await desk.locator('.nt-rule').count(),1);
  assert.ok(await desk.locator('.nc-rec-ref-time').isVisible());

  // Sign an untouched relay. Inspect its original return after the next
  // local reel is on the live desk to check both selections simultaneously.
  await visit(127);
  await sign();
  panel=await align(page,'outpost');
  await page.getByRole('button',{name:'Review event 01'}).tap();
  const dialog=page.getByRole('dialog');
  const frozen=await dialog.locator('.count').innerText();
  assert.match(frozen,/0 \/ 4/i);
  const sealed=await align(dialog,'outpost');
  assert.match(await sealed.innerText(),/screen repeats the hut feed/);
  await verifyReel(review,makeNight(127)[0],{start:0,end:1});
  await sealed.getByRole('button',{name:'Clear paper'}).tap();
  assert.equal(await dialog.locator('.count').innerText(),frozen);
  await dialog.getByRole('button',{name:'Close',exact:true}).tap();
  assert.match(await panel.innerText(),/Juniper original reel/);
  await sign();
  await page.getByRole('button',{name:'Review event 02'}).waitFor();
  assert.equal(await desk.locator('.nc-paper-panel').count(),0);

  await visit(8,'comparison');
  assert.equal(await (await request(page,'outpost')).locator('.nc-paper-offer').count(),0);
  panel=await align(page,'clock');
  assert.match(await panel.innerText(),/corrected to hut time/);
  await align(page,'service');
  assert.match(await panel.innerText(),/Key punch ticket/);
  await panel.locator('summary').tap();
  assert.match(await panel.locator('ul').innerText(),/before window/);
  assert.equal(await source(page,'clock').getByRole('button').getAttribute('aria-pressed'),'false');
  await visit(4,'comparison');
  panel=await align(page,'clock');
  assert.match(await panel.innerText(),/Solid upper bars.*Dashed lower bars/);
  assert.equal(await desk.locator('.nc-paper-layer').first().locator('.nc-paper-window').count(),2);
  assert.equal(await desk.locator('.nc-paper-layer').first().locator('.nc-paper-required').count(),2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await visit(3,'extended');
  const absent=await request(page,'outpost');
  assert.equal(await absent.locator('.nc-paper-offer').count(),0);
  await visit(2,'extended');
  assert.match(await (await align(page,'outpost')).innerText(),/Juniper relay copy/);
  await visit(0,'relief');
  assert.match(await (await align(page,'outpost')).innerText(),/Juniper field shelf/);
  assert.deepEqual(errors,[]);
  console.log('PASS all four editions at the nested route, 320px touch and keyboard, sampled reel and copy pixels before/after zoom/pan, threshold/replay/pin coexistence, frozen review, absent paper and quantitative marks/windows.');
} finally {await browser.close();await server.close();}
