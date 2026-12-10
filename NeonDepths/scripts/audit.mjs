import {launch,ready,file,paint} from './browser.mjs'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const browser=await launch()
const findings=[]
let screens=0
try{
  const p=await browser.newPage({reducedMotion:'reduce'})
  p.on('pageerror',e=>findings.push(e.message))
  await ready(p,file)
  await p.addScriptTag({path:require.resolve('axe-core/axe.min.js')})
  async function scan(state,axe){
    screens++
    const layout=await p.evaluate(()=>{
      const issues=[]
      const rects=[]
      const modal=document.querySelector('dialog:modal')
      for(const item of document.querySelectorAll('button,input,#caption,h1,#tips,#touchTips,#toolbar,#panel')){
        if(modal&&!modal.contains(item))continue
        const r=item.getBoundingClientRect()
        if(!r.width||item.closest('[inert]')||item.closest('#panel')&&item.id!=='panel')continue
        const name=item.id||item.getAttribute('aria-label')||item.textContent
        if(r.x<-.5||r.right>innerWidth+.5||(!modal&&(r.y<-.5||r.bottom>innerHeight+.5)))issues.push('off-screen '+name)
        for(const {rect,element,label} of rects){
          if(item.contains(element)||element.contains(item))continue
          const w=Math.min(r.right,rect.right)-Math.max(r.x,rect.x)
          const h=Math.min(r.bottom,rect.bottom)-Math.max(r.y,rect.y)
          if(w>2&&h>2)issues.push('overlap '+label+' / '+name)
        }
        rects.push({rect:r,element:item,label:name})
      }
      return issues
    })
    if(layout.length)findings.push({state,layout})
    if(axe){
      const violations=await p.evaluate(async()=>{
        const out=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})
        return out.violations.map(({id,nodes})=>({id,targets:nodes.slice(0,4).map(n=>n.target),why:nodes[0].failureSummary}))
      })
      if(violations.length)findings.push({state,violations})
    }
  }
  for(const [width,height] of [[1440,900],[1280,720],[1024,768],[900,680],[740,700],[620,800],[390,844],[360,640],[320,568],[844,390],[600,360],[568,320]]){
    await p.setViewportSize({width,height});await paint(p)
    const compact=width<=850||height<=630
    if(compact&&await p.isVisible('#panel'))await p.click('#close')
    if(!compact&&!await p.isVisible('#panel'))await p.click('#show')
    await scan(width+' home',width===1440||width===390)
    if(compact){
      await p.click('#show');await scan(width+' panel',width===390)
      await p.keyboard.press('Escape')
      assert.equal(await p.isVisible('#panel'),false)
    }
    await p.locator('#view').focus()
    await p.keyboard.press('Enter')
    await paint(p)
    assert.ok(await p.isVisible('#back'))
    await scan(width+' dive',false)
    await p.keyboard.press('Backspace')
    await paint(p)
    assert.equal(await p.isVisible('#back'),false)
    await p.click('#help');assert.ok(await p.isVisible('#guide'))
    if(width===390)await scan('guide',true)
    await p.keyboard.press('Escape')
    if(width===390||width===1440){
      await p.click('#about');await scan(width+' slice',true);await p.keyboard.press('Escape')
      await p.click('#snap');await scan(width+' capture',true);await p.keyboard.press('Escape')
    }
    await p.keyboard.press('h')
    assert.ok(await p.isVisible('#reveal'))
    await p.keyboard.press('h')
  }
  console.log(screens+' states, '+findings.length+' with findings')
  if(findings.length)console.log(JSON.stringify(findings,null,2))
  assert.equal(findings.length,0)
}finally{await browser.close()}
