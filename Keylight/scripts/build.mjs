import {build} from 'esbuild'
import {cp, mkdir, rm} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
await rm('dist',{recursive:true,force:true})
await mkdir('dist')
await build({entryPoints:['src/main.ts','src/studio.css'],bundle:true,format:'esm',target:'es2022',minify:true,
  outdir:'dist',legalComments:'eof',loader:{'.woff2':'file','.woff':'file'},logLevel:'info'})
await cp('index.html','dist/index.html')
