import {mkdirSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {launch,serve,ready,paint,pixels} from './browser.mjs'
import assert from 'node:assert/strict'
const server=await serve()
const browser=await launch()
mkdirSync('shots/portable',{recursive:true})
const errors=[]
try{
  const ctx=await browser.newContext({viewport:{width:1200,height:720},reducedMotion:'reduce'})
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  await ready(page,server.url)
  await page.locator('#families button').nth(1).click()
  await page.fill('#seed','774109')
  await page.click('#make')
  await page.focus('#view')
  await page.keyboard.press('Enter')
  await paint(page)
  const first=await pixels(page)
  const magnification=await page.textContent('#zoom')
  assert.ok(parseFloat(magnification)>1)
  await page.evaluate(()=>{
    const m='PRIVATE_STATUS_MARKER'
    document.body.setAttribute('data-test-note',m)
    const element=document.createElement('p')
    element.textContent=m
    document.body.append(element)
    localStorage.setItem('external-test',m)
  })
  const base=readFileSync('dist/index.html','utf8')
  let prior
  for(let i=0;i<2;i++){
    await page.click('#snap')
    const next=page.waitForEvent('download')
    await page.click('#portable')
    const download=await next
    const path='shots/portable/copy'+i+'.html'
    await download.saveAs(path)
    const out=readFileSync(path,'utf8')
    assert.ok(!out.includes('PRIVATE_STATUS_MARKER')&&!out.includes(server.url)&&!out.includes('file:///'))
    assert.equal(out.replace(/data-view="#nd1=[^"]+"/,'data-view=""'),base)
    if(prior)assert.equal(out,prior)
    prior=out
    await ctx.setOffline(true)
    await ready(page,pathToFileURL(path).href)
    assert.equal(await page.inputValue('#seed'),'774109')
    assert.equal(await page.textContent('#zoom'),magnification)
    assert.equal(await page.getAttribute('#audio','aria-pressed'),'false')
    const actual=await pixels(page)
    const mae=actual.samples.reduce((s,x,k)=>s+Math.abs(x-first.samples[k]),0)/actual.samples.length
    assert.ok(mae<.33)
    console.log('copy',i+1,'mean difference',mae,'bytes',Buffer.byteLength(out))
  }
  await page.click('#reset')
  assert.equal(await page.textContent('#zoom'),'1.00×')
  await page.locator('#families button').nth(3).click()
  assert.equal(await page.textContent('#name'),'Menger sponge')
  assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
