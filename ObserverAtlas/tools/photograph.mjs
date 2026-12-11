// Record a repeatable sequence of actual settled browser frames of the production site.
import {withPlate,ready} from './browser.mjs';import {mkdir,mkdtemp,rm} from 'node:fs/promises';import {resolve,join,sep} from 'node:path';import{spawnSync}from'node:child_process';
const dest='docs/screenshots';await mkdir(dest,{recursive:true});await mkdir('.cache',{recursive:true});const temp=await mkdtemp(resolve('.cache','folio-'));
function ff(args){const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args]);if(r.status!==0)throw Error(String(r.stderr))}
try{await withPlate(async(browser,url)=>{
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});await ready(page,url);await page.screenshot({path:join(temp,'cover.png'),fullPage:true});
 ff(['-i',join(temp,'cover.png'),'-vf','scale=1200:675:force_original_aspect_ratio=decrease,pad=1200:675:(ow-iw)/2:(oh-ih)/2:color=0x44392d','-frames:v','1','-q:v','3',dest+'/card.jpg']);
 let day=Date.UTC(2022,9,1),step=86400000;
 for(let i=0;i<72;i++){let date=new Date(day+step*(i*2)).toISOString().slice(0,10);await page.locator('#date').fill(date);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await page.screenshot({path:join(temp,'plate-'+String(i).padStart(3,'0')+'.png'),fullPage:true})}
 ff(['-framerate','12','-i',join(temp,'plate-%03d.png'),'-filter_complex','scale=850:478:force_original_aspect_ratio=decrease,pad=850:478:(ow-iw)/2:(oh-ih)/2:color=0x44392d,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle','-loop','0',dest+'/atlas.gif']);
 await page.close();console.log('photographs: captured 72 dated instrument frames and the cover plate')})
}finally{if(resolve(temp).startsWith(resolve('.cache')+sep))await rm(temp,{recursive:true,force:true})}
