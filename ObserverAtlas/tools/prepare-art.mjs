// Convert the two original print sheets into portable, transparent WebP pieces.
// Usage: node tools/prepare-art.mjs <corner sheet> <world sheet>
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const [corners,worlds]=process.argv.slice(2);
if(!corners||!worlds)throw Error('Supply both original 1254 px square print sheets.');
mkdirSync('public/art',{recursive:true});
function run(args,input){const p=spawnSync('ffmpeg',['-loglevel','error','-y',...args],{input,maxBuffer:24e6});if(p.status!==0)throw Error(p.stderr?.toString());return p.stdout}
function cut(raw,rect,name,ornament=false){
 const [l,t,r,b]=rect,w=r-l,h=b-t,mask=new Uint8Array(w*h),queue=new Int32Array(w*h);let start=0,stop=0;
 const pos=(i)=>((t+Math.floor(i/w))*1254+l+i%w)*3;
 function push(i){if(mask[i])return;const k=pos(i),min=Math.min(raw[k],raw[k+1],raw[k+2]);if(min>=224){mask[i]=1;queue[stop++]=i}}
 for(let x=0;x<w;x++){push(x);push((h-1)*w+x)}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1)}
 while(start<stop){const i=queue[start++],x=i%w;if(x)push(i-1);if(x<w-1)push(i+1);if(i>=w)push(i-w);if(i<(h-1)*w)push(i+w)}
 const pixels=Buffer.alloc(w*h*4);let x0=w,y0=h,x1=0,y1=0;
 for(let i=0;i<w*h;i++){let k=pos(i),j=i*4;for(let c=0;c<3;c++)pixels[j+c]=raw[k+c];pixels[j+3]=mask[i]?0:255;if(!mask[i]){const x=i%w,y=Math.floor(i/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}}
 let crop=ornament?'':`crop=${x1-x0+1}:${y1-y0+1}:${x0}:${y0},`;
 run(['-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-i','pipe:0','-vf',crop+'format=yuva420p','-c:v','libwebp','-q:v','86','-frames:v','1','public/art/'+name+'.webp'],pixels);
}
const decode=f=>run(['-i',f,'-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
const a=decode(corners),b=decode(worlds);
['zephyr','pegasus','telescope','armillary'].forEach((v,i)=>{let x=i%2*627,y=Math.floor(i/2)*627;cut(a,[x,y,x+627,y+627],v,true)});
const rects=[[0,0,412,420],[415,0,829,420],[835,0,1254,422],[0,426,404,825],[420,427,810,823],[811,427,1254,819],[0,834,412,1254],[422,834,814,1254],[818,820,1254,1254]];
['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune','sun'].forEach((v,i)=>cut(b,rects[i],v));
