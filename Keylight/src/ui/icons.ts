const paths:Record<string,string>={
  arrange:'M4 4h6v6H4zM14 14h6v6h-6zM14 7h6v3M4 14v3h6',
  chevron:'m6 9 6 6 6-6', help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
  share:'M8 11l8-5M8 13l8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  reset:'M3 4v6h6M3 10a9 9 0 1 1 2 8', full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  play:'M7 4 20 12 7 20Z',pause:'M6 5h4v14H6zM14 5h4v14h-4z',back:'M5 5v14M19 5 8 12l11 7Z',
  loop:'M17 2l4 4-4 4M21 6H7a4 4 0 0 0-4 4v2m4 10-4-4 4-4m-4 4h14a4 4 0 0 0 4-4v-2',
  music:'M9 17V5l12-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
  volume:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',mute:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6',
  undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8',redo:'M15 5l6 6-6 6m6-6H10q-7 0-7 8',
  plus:'M12 5v14M5 12h14',minus:'M5 12h14',close:'M5 5l14 14M5 19 19 5',
  sliders:'M4 7h4m4 0h8M4 17h8m4 0h4M8 5h4v4H8zM12 15h4v4h-4z',
  keyboard:'M2 5h20v14H2zM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8',
  copy:'M8 8h12v13H8zM15 5V3H3v13h2',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  base:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  motion:'M2 8q5-6 10 0t10 0M2 13q5-6 10 0t10 0M2 18q5-6 10 0t10 0',
  accent:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  check:'M4 12l5 5L20 6',folder:'M2 5h8l2 3h10v12H2z',video:'M2 6h13v12H2zM15 10l7-4v12l-7-4'
}
export function icon(name:string){
  return `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="${['play','pause','back'].includes(name)?'currentColor':'none'}"><path d="${paths[name]}"/></svg>`
}
export function decorate(){
  for(const i of document.querySelectorAll<HTMLElement>('[data-icon]'))i.outerHTML=icon(i.dataset.icon!)
}
export function get<T extends HTMLElement=HTMLElement>(id:string){return document.getElementById(id) as T}
export const button=(id:string)=>get<HTMLButtonElement>(id)
export const field=(id:string)=>get<HTMLInputElement>(id)
export function escape(text:string){
  const span=document.createElement('span')
  span.textContent=text
  return span.innerHTML.replaceAll('"','&quot;')
}
