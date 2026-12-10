import {build} from 'esbuild'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8').replaceAll('\r\n','\n')
const font='node_modules/@fontsource/orbitron/'
const data=readFileSync(font+'files/orbitron-latin-800-normal.woff2').toString('base64')
const css=`@font-face{font-family:Orbitron;font-weight:800;src:url(data:font/woff2;base64,${data}) format('woff2')}\n`+read('src/style.css')
const license='\n<!-- Orbitron font license\n'+read(font+'LICENSE').replaceAll('--','==')+'-->\n'
const shell=read('src/index.html').replace('<!--CSS-->',()=>'<style>'+css+'</style>')+license
const js=(await build({
  entryPoints:['src/main.js'],bundle:true,write:false,format:'iife',target:'es2022',
  loader:{'.glsl':'text'},legalComments:'none',
  define:{__PORTABLE_SHELL__:JSON.stringify(shell)}
})).outputFiles[0].text
if(/<\/script/i.test(js))throw Error('Unsafe script ending')
const out=shell.replace('<!--JS-->',()=>'<script>'+js+'</script>')
if(!out.includes('<script>')||!out.includes('<style>')||/<(?:script|img|link|audio|video)\b[^>]*\s(?:src|href)=["'](?!data:)/i.test(out))throw Error('Check inline packaging')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.html',out)
console.log('Neon Depths · one HTML · '+Buffer.byteLength(out)+' bytes')
