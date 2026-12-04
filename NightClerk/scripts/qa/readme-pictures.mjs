import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {basename,extname} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';

const project=new URL('../../',import.meta.url);
const markdown=await readFile(new URL('README.md',project),'utf8');
const pictures=markdown.match(/<picture>[\s\S]*?<\/picture>/g)??[];
assert.equal(pictures.length,2,'Expected the lead and handheld gallery pictures');
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Gallery images</title></head><body>'+pictures.join('\n')+'</body></html>';
const mime={'.jpg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
const requested=[];
const server=createServer(async(req,res)=>{
  if(req.url==='/') {res.writeHead(200,{'content-type':'text/html'}).end(html);return;}
  if(!/^\/docs\/screenshots\/[\w.-]+$/.test(req.url)) {res.writeHead(404).end();return;}
  try {
    const name=basename(req.url);
    requested.push(name);
    const body=await readFile(new URL(req.url.slice(1),project));
    res.writeHead(200,{'content-type':mime[extname(name)],'cache-control':'no-store'}).end(body);
  } catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/';
try {
  for(const engine of [chromium,firefox,webkit]) {
    const browser=await engine.launch();
    try {
      for(const width of [320,640,641,1280]) {
        for(const motion of ['reduce','no-preference']) {
          const context=await browser.newContext({viewport:{width,height:800},reducedMotion:motion});
          try {
            requested.length=0;
            const page=await context.newPage();
            await page.goto(url);
            const sources=await page.locator('picture img').evaluateAll(async images=>Promise.all(images.map(async img=>{
              await img.decode();
              if(!img.alt || !img.naturalWidth) throw Error('A gallery picture needs a readable image and alternative text.');
              return new URL(img.currentSrc).pathname.split('/').at(-1);
            })));
            const wanted=[motion==='reduce'?'card.jpg':'night-clerk.gif',width<=640?'phone-event.webp':'phone.jpg'];
            assert.deepEqual(sources,wanted);
            assert.deepEqual(requested.toSorted(),wanted.toSorted());
          } finally {await context.close();}
        }
      }
      console.log('PASS '+engine.name()+' read the README pictures at four widths and two motion settings; only the selected sources were requested.');
    } finally {await browser.close();}
  }
} finally {await new Promise(resolve=>server.close(resolve));}
