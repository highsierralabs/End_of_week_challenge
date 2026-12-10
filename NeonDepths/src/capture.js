import {families,palettes} from './model.js'
import {decode,encode,key,linkFor,limit,readViews,updateViews} from './views.js'
import {portable} from './portable.js'
import {icon} from './icons.js'

export function createCapture({renderer,get,load,notice,pause,resume}){
  const dialog=document.createElement('dialog')
  dialog.id='studio'
  dialog.setAttribute('aria-labelledby','studioTitle')
  dialog.innerHTML=`<div class="line"><h2 id="studioTitle">Capture view</h2><button id="exitStudio" aria-label="Close capture">${icon('close')}</button></div>
    <div class="proof"><img alt="Centred preview" id="proofImage"><span id="proofName"></span></div>
    <div class="printRow"><label>Image size<select id="size" aria-label="Image size"><option value="1920">1920 × 1080</option><option value="3840">3840 × 2160</option><option value="2048">2048 × 2048</option><option value="1080">1080 × 1920</option></select></label>
    <button id="download">Save PNG</button></div>
    <div class="shareRow"><button id="copy">Copy view link</button><button id="keep">Bookmark</button></div>
    <button id="portable">${icon('download')}Save offline viewer with this view</button>
    <input id="manual" readonly hidden aria-label="View link">
    <div id="feedback" role="status"></div>
    <div id="saved"><div class="line"><h3>Saved on this device</h3><span id="count"></span></div><div id="marks"></div></div>`
  document.body.append(dialog)
  /** @returns {any} */
  const find=id=>dialog.querySelector('#'+id)
  let current,code,url,previewURL,revision=0,storage
  try{storage=localStorage}catch{ /* Bookmarks can stay in memory. */ }
  let marks=readViews(storage)
  const message=text=>find('feedback').textContent=text
  function list(){
    const container=find('marks')
    container.replaceChildren()
    find('saved').hidden=!marks.length
    find('count').textContent=marks.length+' / '+limit
    find('keep').textContent=marks.includes(code)?'Bookmarked ✓':'Bookmark'
    find('keep').disabled=marks.includes(code)
    for(const [i,mark] of marks.entries()){
      const snapshot=decode(mark)
      const name=families[snapshot.kind].name
      const row=document.createElement('div')
      const swatch=palettes[snapshot.palette]
      const magnification=(families[snapshot.kind].view[2]/snapshot.cam.range).toFixed(1)
      row.innerHTML='<button class="recall"><span></span>'+name+'<small>'+magnification+'× · '+(snapshot.seed?'#'+snapshot.seed:swatch[0])+'</small></button><button class="remove" aria-label="Remove '+name+' bookmark '+(i+1)+'">'+icon('close')+'</button>'
      row.querySelector('span').style.background='linear-gradient(120deg,'+swatch.slice(1).join(',')+')'
      row.querySelector('.recall').addEventListener('click',()=>{
        dialog.close()
        load(snapshot)
        notice('Bookmark restored')
      })
      row.querySelector('.remove').addEventListener('click',()=>{
        marks.splice(i,1)
        const stored=updateViews(storage,marks)
        list()
        message(stored?'Bookmark removed':'Removed for this session only')
        const buttons=container.querySelectorAll('.remove')
        ;(buttons[Math.min(i,buttons.length-1)]||find('keep')).focus()
      })
      container.append(row)
    }
  }
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return
    marks=readViews(storage)
    if(dialog.open)list()
  })
  function size(){
    const w=Number(find('size').value)
    return [w,({1920:1080,3840:2160,2048:2048,1080:1920})[w]]
  }
  async function proof(){
    const ticket=++revision
    const [w,h]=size()
    const ratio=640/Math.max(w,h)
    find('proofImage').style.aspectRatio=w+' / '+h
    try{
      const blob=await renderer.capture(current,Math.round(w*ratio),Math.round(h*ratio),get())
      if(ticket!==revision||!dialog.open)return
      if(previewURL)URL.revokeObjectURL(previewURL)
      previewURL=URL.createObjectURL(blob)
      find('proofImage').src=previewURL
    }catch{message('Preview unavailable. Try a smaller size.')}
  }
  find('exitStudio').onclick=()=>dialog.close()
  find('size').onchange=proof
  find('portable').onclick=()=>{
    try{portable(code);message('HTML ready. Open the file to explore offline.')}
    catch{message('Unable to package this view. Try resetting the camera.')}
  }
  find('copy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(url)
      message('Link copied with the camera and settings.')
    }catch{
      const field=find('manual')
      field.hidden=false;field.value=url;field.focus();field.select()
      message('Copy the selected link to share this view.')
    }
  }
  find('keep').onclick=()=>{
    if(marks.includes(code))return
    if(marks.length>=limit){message('Remove a bookmark to make room.');return}
    marks.unshift(code)
    message(updateViews(storage,marks)?'View saved on this device.':'Storage unavailable. Saved for this session.')
    list()
  }
  find('download').onclick=async()=>{
    const [width,height]=size()
    const title='Neon-Depths-'+families[current.kind].name.replace(' ','-')+'-'+width+'x'+height+'.png'
    const btn=find('download')
    btn.disabled=true;message('Rendering image…')
    try{
      const blob=await renderer.capture(current,width,height,get())
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob);link.download=title
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      message('PNG ready · '+width+' × '+height)
    }catch{message('Could not render. Try a smaller size.')}
    finally{btn.disabled=false}
  }
  dialog.addEventListener('close',()=>{
    revision++
    find('proofImage').removeAttribute('src')
    if(previewURL)URL.revokeObjectURL(previewURL)
    previewURL=null
    resume()
  })
  dialog.addEventListener('click',e=>{
    const r=dialog.getBoundingClientRect()
    if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close()
  })
  return ()=>{
    pause()
    current=structuredClone(get())
    code=encode(current)
    url=linkFor(location.href,code)
    find('manual').hidden=true
    message('')
    list()
    const invalid=!decode(code)
    find('portable').disabled=find('copy').disabled=invalid
    find('keep').disabled=invalid||marks.includes(code)
    if(invalid)message('Recenter the camera before sharing or bookmarking.')
    find('proofName').textContent=families[current.kind].name+' · '+palettes[current.palette][0]
    dialog.showModal()
    dialog.scrollTop=0
    proof()
  }
}
