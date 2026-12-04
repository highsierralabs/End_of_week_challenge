import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,join,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {prefix} from '../serve.mjs';

const directory=fileURLToPath(new URL('../../dist/',import.meta.url));
const types={'.css':'text/css','.html':'text/html','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};

function representation(bytes) {
  return {bytes,tag:'"'+createHash('sha256').update(bytes).digest('hex')+'"'};
}

function pickEncoding(header,compressed) {
  const weights=new Map();
  for(const item of (header??'').toLowerCase().split(',')) {
    const [coding,...params]=item.trim().split(';');
    const quality=params.map(s=>s.trim()).find(s=>s.startsWith('q='));
    weights.set(coding,quality?Number(quality.slice(2)):1);
  }
  const gzip=compressed?(weights.get('gzip')??weights.get('*')??0):0;
  const identity=weights.get('identity')??(weights.get('*')===0?0:1);
  return gzip>0 && gzip>=identity?'gzip':identity>0?'identity':null;
}

export async function pagesHost(mounts=[prefix]) {
  const files=new Map(),dirs=new Set(),visits=[];
  for(const entry of await readdir(directory,{recursive:true,withFileTypes:true})) {
    if(!entry.isFile()) continue;
    const absolute=join(entry.parentPath,entry.name);
    const key=relative(directory,absolute).split(sep).join('/');
    const bytes=await readFile(absolute);
    const mime=types[extname(key)]??'application/octet-stream';
    const compressible=mime.startsWith('text/') || mime==='image/svg+xml' || mime==='application/json';
    const file={mime,identity:representation(bytes),gzip:compressible?representation(gzipSync(bytes)):null};
    for(const mount of mounts) {
      files.set(mount+key,file);
      if(entry.name==='index.html') dirs.add((mount+key).slice(0,-'index.html'.length));
    }
  }
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const path=url.pathname;
    const send=(status,headers={},data=undefined)=>{
      visits.push({path,status,encoding:headers['Content-Encoding']});
      res.writeHead(status,headers).end(req.method==='HEAD'?undefined:data);
    };
    if(!['GET','HEAD'].includes(req.method)) return send(405,{Allow:'GET, HEAD'});
    if(dirs.has(path+'/')) return send(301,{Location:path+'/'+url.search});
    const file=files.get(dirs.has(path)?path+'index.html':path);
    if(!file) return send(404,{'Content-Type':'text/plain','Cache-Control':'no-store'},'Missing page');
    const coding=pickEncoding(req.headers['accept-encoding'],file.gzip);
    if(!coding) return send(406,{Vary:'Accept-Encoding'});
    const {tag,bytes}=file[coding];
    const headers={'Content-Type':file.mime,'Cache-Control':'public, max-age=0, must-revalidate',Vary:'Accept-Encoding',ETag:tag};
    if(coding==='gzip') headers['Content-Encoding']='gzip';
    const conditions=(req.headers['if-none-match']??'').split(',').map(t=>t.trim().replace(/^W\//,''));
    if(conditions.includes('*') || conditions.includes(tag)) return send(304,headers);
    return send(200,{...headers,'Content-Length':bytes.length},bytes);
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  return {origin,url:origin+mounts[0],visits,close:()=>new Promise(resolve=>server.close(resolve))};
}
