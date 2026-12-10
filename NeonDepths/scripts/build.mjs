import {build} from 'esbuild'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
const font='node_modules/@fontsource/orbitron/'
const data=readFileSync(font+'files/orbitron-latin-800-normal.woff2').toString('base64')
const css=`@font-face{font-family:Orbitron;font-weight:800;src:url(data:font/woff2;base64,${data}) format('woff2')}\n`+read('src/style.css')
const js=(await build({entryPoints:['src/main.js'],bundle:true,write:false,format:'iife',target:'es2022',loader:{'.glsl':'text'},legalComments:'none'})).outputFiles[0].text
const html=read('src/index.html').replace('<!--CSS-->',()=>'<style>'+css+'</style>').replace('<!--JS-->',()=>'<script>'+js+'</script>')
if(!html.includes('<script>')||!html.includes('<style>')||/<(?:script|img|link|audio|video)\b[^>]*\s(?:src|href)=["'](?!data:)/i.test(html))throw Error('Check inline packaging')
mkdirSync('dist',{recursive:true})
const out=html+'\n<!-- Orbitron font license\n'+read(font+'LICENSE').replaceAll('--','==')+'-->\n'
writeFileSync('dist/index.html',out)
console.log('Neon Depths · one HTML · '+Buffer.byteLength(out)+' bytes')
