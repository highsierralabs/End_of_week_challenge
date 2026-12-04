import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

const calls=['watch','file','wake','wake','watch'];
const receipt='J-0000020 / WATCH FILE WAKE WAKE WATCH';
const nativeOrder=['file','watch','wake'];

async function focusedFrame(page,selector,frame,name) {
  // Android's accessibility overlay can move several frames after HTML focus.
  // The tall event article is allowed to extend beyond the display.
  const viewportTop=160,viewportBottom=1232;
  const endsVisit=selector==='#receipt textarea';
  const deadline=Date.now()+(endsVisit?45000:6500);
  let lastBox,lastRing;
  while(Date.now()<deadline) {
    await wait(500);
    const box=await page.locator(selector).evaluate(el=>{
      const r=el.getBoundingClientRect(),d=devicePixelRatio;
      return {x:r.x*d,y:1232+(r.y-visualViewport.height)*d,w:r.width*d,h:r.height*d};
    });
    lastBox=box;
    if(box.y+box.h<viewportTop || box.y>viewportBottom) continue;
    const green=await frame(name);
    lastRing=green;
    const top=Math.max(viewportTop,box.y);
    const bottom=Math.min(viewportBottom,box.y+box.h);
    if(Math.abs(green.left-box.x)<16 && Math.abs(green.width-box.w)<20 &&
      Math.abs(green.height-(bottom-top))<22 && (endsVisit || Math.abs(green.top-top)<20)) return true;
  }
  await frame(name);
  if(endsVisit) console.log('Final receipt bounds '+JSON.stringify(lastBox)+'; last native ring '+JSON.stringify(lastRing)+'.');
  return false;
}

async function waitOnScreen(page,selector) {
  try {
    await page.waitForFunction(s=>{
      const box=document.querySelector(s)?.getBoundingClientRect();
      return box && box.bottom>0 && box.top<visualViewport.height;
    },selector,{timeout:8000});
  } catch(error) {
    if(error.name!=='TimeoutError') throw error;
  }
}

async function visibleRecord(page,key,shell) {
  const reading=page.locator('#event-01 .paper').first().getByText('J-28 · retained roll',{exact:true});
  const visible=()=>reading.evaluate(el=>{
    const box=el.getBoundingClientRect();
    return box.top>=0 && box.bottom+45<visualViewport.height;
  });
  for(let i=0;i<6 && !await visible();i++) {
    const below=await reading.evaluate(el=>el.getBoundingClientRect().top>visualViewport.height);
    if(below) key('KEYCODE_PAGE_DOWN');
    else shell('input','swipe','360','480','360','840','300');
    await wait(340);
  }
  if(!await visible()) {
    // Use Chrome's native Find in page when a full-page key skipped the short heading.
    shell('input','keycombination','KEYCODE_CTRL_LEFT','KEYCODE_F');
    await wait(350);shell('input','text','retained%sroll');await wait(450);
    key('KEYCODE_ESCAPE');await wait(350);
  }
  assert.ok(await visible(),'The named Outpost return was not visible on the Android screen');
  return reading;
}

export async function visitWorksheet(page,{key,shell,tabTo,frame}) {
  const status=page.locator('#receipt [role=status]');
  const field=page.locator('#receipt textarea');
  const storage=()=>page.evaluate(()=>[localStorage.length,sessionStorage.length]);
  assert.deepEqual(await storage(),[0,0]);
  assert.deepEqual([...new URL(page.url()).searchParams],[['night','J-0000020']]);
  assert.equal(await page.locator('fieldset').count(),5);
  assert.equal(await page.locator('input:checked').count(),0);
  assert.equal(await field.inputValue(),'');
  assert.equal(await field.isVisible(),false);
  assert.equal(await page.getByRole('heading',{name:/^(Dawn handover|Crew response|Clerk’s margin)$/}).count(),0);
  assert.equal(await status.textContent(),'0 of 5 calls entered.');

  const focused=selector=>page.waitForFunction(s=>document.activeElement.matches(s),selector);
  for(const [i,call] of calls.entries()) {
    const id='event-'+String(i+1).padStart(2,'0');
    const link='#event-index a[href="#'+id+'"]';
    await tabTo(page,key,link);
    if(i===0) console.log('Native index focus rectangle matched the link: '+await focusedFrame(page,link,frame,'01-index')+'.');
    key('KEYCODE_ENTER');
    await focused('#'+id);
    await waitOnScreen(page,'#'+id+' h2');
    if(i===0) {
      console.log('Native event focus rectangle matched the article: '+await focusedFrame(page,'#'+id,frame,'02-event')+'.');
      const reading=await visibleRecord(page,key,shell);
      await frame('03-source');
      console.log('Native event index opened Taking the keys; '+await reading.innerText()+' is visible in the Outpost return.');
      // Long-press a word on the printed record using the guest touchscreen.
      // Use the DOM only to locate the glyph and inspect Android's selection.
      const [x,y]=await reading.evaluate(el=>{
        const word='retained',node=el.firstChild;
        const start=node.textContent.indexOf(word),range=document.createRange();
        range.setStart(node,start);range.setEnd(node,start+word.length);
        const r=range.getBoundingClientRect(),d=devicePixelRatio;
        return [Math.round((r.x+r.width/2)*d),Math.round(1232+(r.y+r.height/2-visualViewport.height)*d)];
      });
      shell('input','swipe',String(x),String(y),String(x),String(y),'750');
      await wait(350);
      const selected=await page.evaluate(()=>String(getSelection()).trim());
      if(selected==='retained') {
        await frame('03-source-selection');
        console.log('Android text selection marked “retained” in the Outpost record.');
      }
      if(selected) shell('input','tap',String(x),String(y));
    }
    await tabTo(page,key,'#'+id+' input[type=radio]');
    for(let step=0;step<nativeOrder.indexOf(call);step++) {
      key('KEYCODE_DPAD_RIGHT');await wait(120);
    }
    key('KEYCODE_SPACE');
    const checked='#'+id+' input[value='+call+']:checked';
    await page.locator(checked).waitFor();
    assert.equal(await page.locator('input:checked').count(),i+1);
    if(i===0) {
      await waitOnScreen(page,checked);
      console.log('Native order focus rectangle matched the selected control: '+await focusedFrame(page,checked,frame,'04-order')+'.');
    }
    await tabTo(page,key,'#'+id+' .back');
    key('KEYCODE_ENTER');
    await focused('#event-index');
    await waitOnScreen(page,'#event-index h2');
  }
  await tabTo(page,key,'#event-index a[href="#receipt"]');
  key('KEYCODE_ENTER');
  await focused('#receipt');
  await tabTo(page,key,'#receipt textarea');
  assert.equal(await field.inputValue(),receipt);
  assert.deepEqual(await storage(),[0,0]);
  assert.deepEqual(await page.locator('input:checked').evaluateAll(inputs=>inputs.map(el=>el.value)),calls);
  const nativeReceipt=await focusedFrame(page,'#receipt textarea',frame,'05-receipt');
  console.log('Native receipt focus rectangle matched the field: '+nativeReceipt+'.');
  console.log('Android keyboard entered all five calls and focused the completed receipt: '+receipt+'.');
}
