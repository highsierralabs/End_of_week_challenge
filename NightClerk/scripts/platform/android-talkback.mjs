import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {pagesHost} from '../qa-support/pages-host.mjs';
import {prefix} from '../serve.mjs';

const component='com.google.android.marvin.talkback/.TalkBackService';
const folder=new URL('../../shots/android-talkback/',import.meta.url);

async function tabTo(page,key,selector) {
  for(let attempt=0;attempt<12;attempt++) {
    if(await page.evaluate(s=>document.activeElement.matches(s),selector)) return;
    key('KEYCODE_TAB');
    await wait(160);
  }
  throw Error('Android keyboard focus did not reach '+selector);
}

async function tapElement(locator,tap) {
  await locator.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await wait(300);
  const point=await locator.evaluate(el=>{
    const b=el.getBoundingClientRect(),d=devicePixelRatio;
    // This pinned guest has a 720×1280 display and a 48px system navigation bar.
    return [(b.x+b.width/2)*d,1232+(b.y+b.height/2-visualViewport.height)*d];
  });
  tap(...point);
}

async function nativeFrame(page,adb,shell,filename) {
  shell('screencap','-p','/data/local/tmp/night-clerk-focus.png');
  const data=adb('exec-out','base64','-w','0','/data/local/tmp/night-clerk-focus.png');
  await writeFile(new URL(filename,folder),Buffer.from(data,'base64'));
  // Read the native screenshot, including the service's Android overlay.
  // The browser-only screenshot omits that overlay.
  return page.evaluate(async encoded=>{
    const decoded=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const image=await createImageBitmap(new Blob([decoded],{type:'image/png'}));
    const canvas=new OffscreenCanvas(image.width,image.height);
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,image.width,image.height).data;
    let left=image.width,right=-1,top=image.height,bottom=-1;
    // Exclude Android's green battery icon above Chrome. The green focus
    // stroke varies with its background on this stock TalkBack theme.
    for(let y=160;y<image.height;y++) for(let x=0;x<image.width;x++) {
      const i=4*(y*image.width+x);
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(r>25 && g>120 && g>1.75*r && g>2*b) {
        left=Math.min(left,x);right=Math.max(right,x);
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
    }
    image.close();
    return {left,top,width:right-left+1,height:bottom-top+1};
  },data);
}

export async function runTalkback({adb,shell,key,tap,openChrome,attach,openAddress},mode='talkback') {
  const services=shell('cmd','package','query-services','--components','--user','0','-a','android.accessibilityservice.AccessibilityService');
  if(!services.split(/\r?\n/).includes(component)) {
    console.log('The Android image did not list TalkBack. Native reader visit skipped.');
    return;
  }
  const version=shell('dumpsys','package','com.google.android.marvin.talkback').match(/versionName=([^\s]+)/)?.[1];
  const host=await pagesHost();
  const port=adb('reverse','tcp:0','tcp:'+new URL(host.url).port);
  let browser;
  try {
    await mkdir(folder,{recursive:true});
    const reader=mode==='reader';
    await openChrome(reader);
    browser=await attach();
    const root='http://127.0.0.1:'+port+prefix;
    const page=await openAddress(browser,reader?root+'reader.html?night=J-0000020':root,reader?'#event-index':'#work-title');
    page.setDefaultTimeout(12000);
    await page.getByRole('heading',{name:reader?'Second-reader worksheet':'Three knocks'}).waitFor();
    // Suppress only the new guest's optional TalkBack notification prompt.
    shell('pm','set-permission-flags','com.google.android.marvin.talkback','android.permission.POST_NOTIFICATIONS','user-set','user-fixed');
    shell('settings','put','secure','enabled_accessibility_services',component);
    shell('settings','put','secure','accessibility_enabled','1');
    let binding='';
    for(let i=0;i<25;i++) {
      binding=shell('dumpsys','accessibility');
      if(binding.includes('touchExplorationEnabled=true') && binding.includes('Service[label=TalkBack, feedbackType[FEEDBACK_SPOKEN')) break;
      await wait(300);
    }
    assert.match(binding,/touchExplorationEnabled=true/);
    assert.match(binding,/Service\[label=TalkBack, feedbackType\[FEEDBACK_SPOKEN/);
    console.log('Android '+shell('getprop','ro.build.version.release')+', Chrome '+browser.version()+', bound TalkBack '+version);
    await wait(700);
    if(reader) {
      const {visitWorksheet}=await import('./android-worksheet.mjs');
      await visitWorksheet(page,{key,shell,tabTo,frame:name=>nativeFrame(page,adb,shell,'reader-'+name+'.png')});
      return;
    }
    await tapElement(page.getByRole('link',{name:'Checks',exact:true}),tap);
    await tabTo(page,key,'.reading[data-id=service] > summary');
    key('KEYCODE_ENTER');
    await page.locator('.reading[data-id=service][open]').getByText('No injection',{exact:true}).waitFor();
    await wait(300);
    await nativeFrame(page,adb,shell,'01-service.png');
    console.log('Service log opened through Android keyboard input.');
    await tabTo(page,key,'.nc-margin-title');
    key('KEYCODE_ENTER');
    const citation=page.getByRole('checkbox',{name:/Service log/});
    await citation.waitFor();
    await tapElement(citation,tap);
    await page.waitForFunction(()=>document.querySelector('.nc-margin input[value=service]')?.checked);
    await wait(300);
    await nativeFrame(page,adb,shell,'02-citation.png');
    console.log('The visible Service log citation is checked.');
    await tapElement(page.getByRole('link',{name:'Decision',exact:true}),tap);
    await tabTo(page,key,'.order input');
    const radio=page.getByRole('radio',{name:/Dawn watchlist/});
    key('KEYCODE_DPAD_DOWN');
    assert.equal(await radio.isChecked(),true);
    const row=await radio.evaluate(el=>{
      const b=el.closest('label').getBoundingClientRect(),r=el.getBoundingClientRect(),d=devicePixelRatio;
      // Both ends of the paper order select the same native radio.
      const onRow=x=>document.elementFromPoint(x,b.y+b.height/2)?.closest('label')===el.closest('label');
      return {width:b.width*d,height:b.height*d,left:b.x*d,radioWidth:r.width*d,
        hitBothEnds:onRow(b.x+4)&&onRow(b.right-4),focus:el.matches(':focus-visible')};
    });
    assert.ok(row.hitBothEnds && row.focus);
    assert.ok(Math.abs(row.radioWidth-row.width)<7);
    await wait(400);
    const ring=await nativeFrame(page,adb,shell,'03-order.png');
    assert.ok(Math.abs(row.left-ring.left)<12 && Math.abs(row.width-ring.width)<14 && Math.abs(row.height-ring.height)<14,
      'TalkBack rectangle '+JSON.stringify(ring)+' did not cover the order '+JSON.stringify(row));
    await tabTo(page,key,'#sign');
    await nativeFrame(page,adb,shell,'04-sign.png');
    key('KEYCODE_ENTER');
    await page.locator('.count').filter({hasText:'1 / 5 signed'}).waitFor();
    await page.getByRole('heading',{name:'The missing ink'}).waitFor();
    const record=await page.evaluate(()=>JSON.parse(localStorage.getItem('sable-ridge.night-clerk.v1')));
    assert.deepEqual(record.calls,['watch']);
    assert.deepEqual(record.margins[0].cited,['service']);
    await wait(400);
    await nativeFrame(page,adb,shell,'05-next.png');
    console.log('Signed WATCH citing Service log. Native focus '+ring.width+'×'+ring.height+
      ' pixels; visible order '+Math.round(row.width)+'×'+Math.round(row.height)+' pixels.');
  } finally {
    if(browser?.isConnected()) await browser.close();
    adb('reverse','--remove','tcp:'+port);
    await host.close();
  }
}
