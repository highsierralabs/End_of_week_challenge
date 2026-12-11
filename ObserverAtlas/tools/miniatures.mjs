// Derive screen-size copies from the original full plate images kept in public/art.
import {spawnSync} from 'node:child_process';import {mkdir} from 'node:fs/promises';
await mkdir('public/miniatures',{recursive:true});
for(const [name,width] of Object.entries({mercury:144,venus:144,earth:144,mars:144,jupiter:144,saturn:144,uranus:144,neptune:144,sun:224,zephyr:320,pegasus:320,telescope:320,armillary:320})){
 const p=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i','public/art/'+name+'.webp','-vf','scale='+width+':-1:flags=lanczos','-c:v','libwebp','-quality','90','-compression_level','6','public/miniatures/'+name+'.webp']);
 if(p.status!==0)throw Error(p.stderr.toString());
}
