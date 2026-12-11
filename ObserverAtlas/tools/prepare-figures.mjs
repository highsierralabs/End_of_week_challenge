// Cut sixteen original constellation emblems from two four-by-two print sheets.
import {spawnSync} from 'node:child_process';import {mkdirSync} from 'node:fs';
const sources=process.argv.slice(2);if(sources.length!==2)throw Error('Supply two four-by-two sheets.');
mkdirSync('public/figures',{recursive:true});
for(const [j,keys]of [['Ari','Tau','Gem','Cnc','Leo','Vir','Lib','Sco'],['Sgr','Cap','Aqr','Psc','Oph','Cet','Ori','Aur']].entries()){
 const src=sources[j],dims=spawnSync('ffprobe',['-v','quiet','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',src],{encoding:'utf8'}).stdout.trim().split(',').map(Number);
 if(dims.length!==2||!dims.every(Number.isFinite))throw Error('Cannot decode source dimensions.');
 keys.forEach((key,i)=>{let l=Math.round(i%4*dims[0]/4),r=Math.round((i%4+1)*dims[0]/4),t=Math.round(Math.floor(i/4)*dims[1]/2),b=Math.round((Math.floor(i/4)+1)*dims[1]/2);const ff=spawnSync('ffmpeg',['-y','-loglevel','error','-i',src,'-vf',`crop=${r-l}:${b-t}:${l}:${t},scale=400:400:force_original_aspect_ratio=decrease,pad=400:400:(ow-iw)/2:(oh-ih)/2:color=white`,'-c:v','libwebp','-q:v','85','-frames:v','1','public/figures/'+key+'.webp']);if(ff.status!==0)throw Error(ff.stderr.toString())});
}
