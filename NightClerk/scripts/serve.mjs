import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
export const prefix='/End_of_week_challenge/night-clerk/';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
export async function serve(port=0) {
  const root=new URL('../dist/',import.meta.url);
  const server=createServer(async (req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const relative=pathname.slice(prefix.length) || 'index.html';
    if (!pathname.startsWith(prefix) || !/^[a-z0-9_./-]+$/i.test(relative) || relative.includes('..')) {
      res.writeHead(404).end(); return;
    }
    try {
      const data=await readFile(new URL(relative,root));
      res.writeHead(200,{'Content-Type':mime[extname(relative)] || 'application/octet-stream'}).end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {url:'http://127.0.0.1:'+server.address().port+prefix,close:()=>new Promise(resolve=>server.close(resolve))};
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) console.log((await serve(Number(process.argv[2])||0)).url);
