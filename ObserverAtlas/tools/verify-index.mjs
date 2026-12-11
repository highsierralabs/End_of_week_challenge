// Check exactly the ObserverAtlas content staged for one delivery, while
// neighbouring plans may still have uncommitted, incomplete source files.
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {dirname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),repo=dirname(resolve(root));
const cache=join(root,'.cache');await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'unit-'));
try{
 const index=execFileSync('git',['ls-files','--stage','-z','--','ObserverAtlas/'],{cwd:repo}).toString().split('\0').filter(Boolean).map(l=>{const m=l.match(/^100(?:644|755) ([a-f0-9]+) 0\tObserverAtlas\/(.+)$/);if(!m)throw Error('Unresolved or unsupported index entry');return {hash:m[1],name:m[2]}});
 const stream=execFileSync('git',['cat-file','--batch'],{cwd:repo,input:index.map(v=>v.hash).join('\n')+'\n',maxBuffer:128e6});
 let at=0;
 for(const file of index){const end=stream.indexOf(10,at),head=stream.toString('ascii',at,end),[hash,kind,number]=head.split(' ');if(hash!==file.hash||kind!=='blob')throw Error('Unexpected Git object');const size=Number(number),target=resolve(scratch,file.name);if(!target.startsWith(scratch+sep))throw Error('Path outside private copy');await mkdir(dirname(target),{recursive:true});await writeFile(target,stream.subarray(end+1,end+1+size));at=end+size+2}
 for(const args of [['ci','--prefer-offline','--no-audit','--no-fund'],['run','check'],['run','build'],['run','smoke']]){const r=spawnSync('npm',args,{cwd:scratch,stdio:'inherit',shell:process.platform==='win32'});if(r.status!==0)throw Error('Unit check failed at npm '+args.join(' '))}
 console.log('unit: PASS (isolated index snapshot, install/check/build/smoke)');
}finally{if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true,maxRetries:3,retryDelay:150})}
