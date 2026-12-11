import {withPlate,ready} from './browser.mjs';import {gzipSync} from 'node:zlib';import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';
const seen=[];
await withPlate(async(b,url)=>{
 const page=await b.newPage({viewport:{width:1366,height:768}}),res=new Map();page.on('response',r=>{if(r.url().startsWith(url))res.set(r.url(),r)});
 await ready(page,url);await page.waitForLoadState('networkidle');
 async function totals(rows){const result={js:{files:0,bytes:0,gzip:0},css:{files:0,bytes:0,gzip:0},images:{files:0,bytes:0,gzip:0},fonts:{files:0,bytes:0,gzip:0}};for(const [key,r] of rows){const k=key.endsWith('.js')?'js':key.endsWith('.css')?'css':key.endsWith('.webp')?'images':/\.woff2?$/.test(key)?'fonts':null;if(!k)continue;const data=await r.body();result[k].files++;result[k].bytes+=data.length;result[k].gzip+=gzipSync(data,{level:9}).length}return result}
 const first=await totals([...res]);seen.push({page:'Opening spread',...first});if(!process.argv.includes('--baseline')){assert.ok(first.js.gzip<125000,'Opening spread exceeded compressed JavaScript budget');}
 const previous=new Set(res.keys());await page.locator('#show-cabinet').click();await page.getByRole('tab',{name:'Phases'}).waitFor();await page.waitForLoadState('networkidle');seen.push({page:'Cabinet of curiosities, incremental',...await totals([...res].filter(([k])=>!previous.has(k)))});
 assert.ok(![...res.keys()].some(u=>/\/stage-[^/]+\.js/.test(u)),'Early 3D engine fetch');
 await page.close();
});
const data=JSON.stringify(seen,null,2);console.log(data);await mkdir('.cache/performance',{recursive:true});await writeFile('.cache/performance/'+(process.argv.includes('--baseline')?'before':'after')+'.json',data+'\n');
