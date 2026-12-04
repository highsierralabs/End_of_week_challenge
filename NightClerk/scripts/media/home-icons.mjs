import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const icon=new URL('../../src/desk/station-mark.svg',import.meta.url);
const output=new URL('../../src/desk/home/',import.meta.url);
const source=await readFile(icon,'utf8');
const jobs=[
  {name:'station-192',size:192,scale:1,opaque:false},
  {name:'station-512',size:512,scale:1,opaque:false},
  {name:'station-maskable-512',size:512,scale:.74,opaque:true},
  {name:'apple-touch-icon',size:180,scale:1,opaque:true}
];
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  for(const job of jobs) {
    const png=await page.evaluate(async({source,size,scale,opaque})=>{
      const artwork=new DOMParser().parseFromString(source,'image/svg+xml').documentElement;
      // Supply native raster dimensions before decoding the original vector.
      const side=Math.round(size*scale);
      artwork.setAttribute('width',String(side));
      artwork.setAttribute('height',String(side));
      const image=new Image();
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(artwork));
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=size;canvas.height=size;
      const ctx=canvas.getContext('2d');
      if(opaque) {
        ctx.fillStyle=artwork.querySelector('rect').getAttribute('fill');
        ctx.fillRect(0,0,size,size);
      }
      const inset=Math.floor((size-side)/2);
      ctx.drawImage(image,inset,inset);
      return canvas.toDataURL('image/png').split(',')[1];
    },{source,...job});
    await writeFile(new URL(job.name+'.png',output),Buffer.from(png,'base64'));
  }
} finally {await browser.close();}
