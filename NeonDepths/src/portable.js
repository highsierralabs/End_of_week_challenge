import {decode} from './views.js'

// Capture the one static program at its own startup, never the live document.
// Only the validated number list changes between generations.
const source=document.currentScript?.textContent
export function portable(code){
  if(!source||!decode(code))throw Error('This view cannot be packaged.')
  const html=__PORTABLE_SHELL__
    .replace('data-view=""',()=> 'data-view="'+code+'"')
    .replace('<!--JS-->',()=>'<script>'+source+'<'+ '/script>')
  const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download='Neon-Depths.html'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
