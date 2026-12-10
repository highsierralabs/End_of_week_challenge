import {paintThumbnails,presetList} from './ui/presets.ts'
import {arrange} from './ui/arrange.ts'
import {formatSizes,type Framing} from './stage/camera.ts'
import {tour} from './ui/tour.ts'
import {type Show,type Clip,type Analysis,type Recording,laneNames,wrap} from './contracts.ts'
import {createStage} from './stage/index.ts'
import {mountAlignment} from './audio/alignment.ts'
import {createEngine} from './audio/index.ts'
import {Library,storage,shelf} from './ui/library.ts'
import {encode,decode,record,canRecord,download,parse,serialize} from './io/index.ts'
import {History,add,empty,presets,remove,replace,resize} from './editor/model.ts'
import {button,decorate,escape,field,get,icon} from './ui/icons.ts'
import {paint} from './ui/paint.ts'
import {timeline} from './ui/grid.ts'
import {inspector,updateFields,type Panel} from './ui/fields.ts'

decorate()
const canvas=get<HTMLCanvasElement>('scene')
const stage=createStage(canvas), audio=createEngine()
const modal=get<HTMLDialogElement>('modal')
let panel:Panel='clip',beat=0,playing=false,loop=true,volume=0.7,muted=false
let local:Analysis|null=null,fileName='',capture:Recording|null=null,busy=false
let noticeTimer=0,inspecting=false
function notice(message:unknown){
  const toast=get('toast')
  toast.textContent=message instanceof Error?message.message:String(message)
  toast.hidden=false
  clearTimeout(noticeTimer)
  noticeTimer=window.setTimeout(()=>toast.hidden=true,4200)
}
const library=new Library(storage())
function boot(){
  if(location.hash.length>1){
    try{return decode(location.hash.slice(1))}
    catch{notice('This share link is invalid. Opening your studio instead.')}
  }
  return library.open()??presets[0]
}
let history=new History(boot())
const show=()=>history.current.show
const clip=()=>show().clips.find(c=>c.id===history.current.selection)
const length=()=>show().bars*4
const seconds=(b:number)=>b*60/show().bpm
function format(t:number){
  const d=Math.floor(t*10)
  return Math.floor(d/600)+':'+String(Math.floor(d/10)%60).padStart(2,'0')+'.'+d%10
}
const grid=timeline({
  select(c){select(c)},move(c){changeClip(c,true)},
  seek,insert:(beat,lane)=>insert(undefined,beat,lane,true),
  preview(c){get('tip').textContent=c?`Beat ${c.start+1} • ${c.length} beats`:'Select a clip to edit • Drag to move • Tap a gap to add'}
})
function draw(s=show()){
  stage.draw(s,beat,playing?audio.energy():0.6)
  grid.tick(beat,playing)
  get('time').textContent=format(seconds(beat))
}
function seek(b:number){
  beat=wrap(b,show().bars)
  if(playing)audio.play(show(),beat)
  draw()
}
function playState(){
  const p=button('play')
  p.innerHTML=icon(playing?'pause':'play')
  p.title=playing?'Pause (Space)':'Play (Space)'
  p.setAttribute('aria-label',playing?'Pause':'Play')
  button('fullPlay').textContent=playing?'Pause':'Play'
}
function pause(){
  if(playing){beat=audio.beat();audio.pause();playing=false}
  playState()
  draw()
}
async function toggle(){
  if(busy||capture)return
  if(playing){pause();return}
  busy=true
  try{
    await audio.enable()
    audio.play(show(),beat)
    playing=true
    playState()
  }catch(err){notice(err)}
  finally{busy=false}
}
function frame(){
  if(playing){
    const next=audio.beat()
    if(next+0.001<beat&&(!loop||capture)){
      pause();seek(0)
      if(capture)void endRecording(true)
    }else{
      beat=next
      draw()
      if(capture)get('elapsed').textContent=format(seconds(beat))
    }
  }
  requestAnimationFrame(frame)
}
function inspect(on:boolean){
  inspecting=on
  stage.inspect(on)
  if(on)for(const b of document.querySelectorAll<HTMLElement>('[data-view]'))b.setAttribute('aria-pressed','false')
  syncInspection()
}
function syncInspection(){
  if(!get('inspect'))return
  button('inspect').setAttribute('aria-pressed',String(inspecting))
  button('inspect').textContent=inspecting?'Return to keyboard':'Inspect switch'
  if(inspecting)get('fields').querySelector('p')!.textContent='Press the diagram to compress the switch under K. Drag to rotate. The travel shown is illustrative.'
}
function setPanel(to:Panel){
  if(inspecting&&to!=='keys')view('Hero')
  panel=to
  for(const b of document.querySelectorAll<HTMLElement>('[data-panel]'))b.setAttribute('aria-pressed',String(b.dataset.panel===to))
  const flat=stage.backend==='flat'
  updateFields(get('fields'),inspector(show(),clip(),panel,local,fileName,flat))
  syncInspection()
  if(flat&&to==='keys')field('switches').disabled=true
  field('mobileVolume').parentElement!.hidden=to!=='audio'||typeof AudioContext==='undefined'
}
function render(){
  const s=show()
  const focused=(document.activeElement as HTMLElement)?.id
  get('title').textContent=s.title
  field('bpm').value=String(s.bpm)
  field('bars').value=String(s.bars)
  get('duration').textContent=' / '+format(seconds(length()))
  button('undo').disabled=!history.past.length
  button('redo').disabled=!history.future.length
  button('song').querySelector('span')!.textContent=local?fileName:s.track
  grid.draw(s,history.current.selection)
  setPanel(panel)
  if(focused&&document.activeElement===document.body)get(focused)?.focus({preventScroll:true})
  draw()
}
function after(old:Show){
  const s=show()
  beat=wrap(beat,s.bars)
  if(playing&&(s.bars!==old.bars||s.bpm!==old.bpm||s.track!==old.track))audio.play(s,beat)
  const state=library.write(s)
  get('save').textContent=state==='session'||state==='full'?'Session only':'Saved locally'
  if(state==='full')notice('Library full. Export a project or remove an old show to save edits.')
  if(state==='fork')notice('Another tab changed this show. Saved your edit as a separate copy.')
  if(location.hash)try{window.history.replaceState(null,'',location.pathname+location.search)}catch{ /* File preview. */ }
  render()
}
function commit(s:Show,id=history.current.selection){
  const old=show()
  if(history.commit(s,id))after(old)
  else render()
}
function travel(redo:boolean){
  const old=show()
  if(redo?history.redo():history.undo())after(old)
}
function select(c:Clip){
  history.select(c.id)
  panel='clip'
  if(!playing)beat=c.start
  render()
  document.querySelector<HTMLElement>(`.clip[data-id="${c.id}"]`)?.focus({preventScroll:true})
}
function changeClip(c:Clip,jump=false){
  const s=replace(show(),c)
  if(s===show()){notice('Clips on the same lane need separate beats.');render();return}
  if(!playing&&(jump||beat<c.start||beat>=c.start+c.length))beat=c.start
  commit(s,c.id)
  grid.scrollToBeat()
}
function insert(copy?:Clip,from=beat,lane:Clip['lane']=clip()?.lane??0,exact=false){
  const s=add(show(),from,lane,copy,exact)
  if(s===show()){notice('No space for that clip. Try a longer show or a shorter clip.');return}
  const c=s.clips.at(-1)!
  panel='clip'
  if(!playing)beat=c.start
  commit(s,c.id)
  grid.scrollToBeat()
}
function drop(){
  const c=clip()
  if(c){
    commit(remove(show(),c.id),null)
    button('newClip').focus({preventScroll:true})
  }
}
function alignAudio(){
  const wave=audio.waveform(),source=local
  if(!wave||!source||busy)return
  pause()
  dialog('Align the beat','')
  const root=get('body')
  const dispose=mountAlignment(root,wave,show().bpm,source.offset,(bpm,offset)=>{
    if(source!==local)return
    source.offset=offset
    audio.offset(offset)
    beat=0
    commit({...show(),bpm})
    modal.close()
    grid.scrollToBeat()
  },async(bpm,offset)=>{
    await audio.enable()
    if(!modal.open||local!==source||!root.querySelector('.kl-align'))return ()=>{}
    audio.offset(offset)
    audio.play({...show(),bpm},0)
    return ()=>{
      if(source===local){audio.pause();audio.offset(source.offset)}
    }
  },audio.beat)
  modal.addEventListener('close',dispose,{once:true})
}
function openShow(s:Show,source:'new'|'saved'|'link'|'demo'='new'){
  pause();audio.original();local=null;fileName='';panel='clip';beat=0
  if(source!=='saved')library.preview()
  history=new History(s)
  modal.close()
  if(source==='new')after(s)
  else{
    if(source!=='link'&&location.hash)window.history.replaceState(null,'',location.pathname+location.search)
    get('save').textContent=source==='link'?'Shared preview':source==='demo'?'Preset preview':''
    render()
  }
  grid.scrollToBeat()
}
function incoming(){
  if(capture||starting||busy){
    notice('Finish the current action before opening a shared show.')
    window.history.replaceState(null,'',location.pathname+location.search)
    return
  }
  if(!location.hash)return
  try{openShow(decode(location.hash.slice(1)),'link')}
  catch{notice('This link is invalid. Your current show is unchanged.')}
}
window.addEventListener('hashchange',incoming)
button('play').onclick=button('fullPlay').onclick=toggle
button('back').onclick=()=>{seek(0);grid.scrollToBeat()}
button('loop').onclick=()=>{loop=!loop;button('loop').setAttribute('aria-pressed',String(loop))}
button('undo').onclick=()=>travel(false)
button('redo').onclick=()=>travel(true)
button('add').onclick=()=>insert()
button('arrange').onclick=()=>{
  pause()
  dialog('Arrange clips','')
  arrange(show(),clip(),beat,edit=>{
    beat=edit.clip.start
    panel='clip'
    commit(edit.show,edit.clip.id)
    modal.close()
    grid.scrollToBeat()
    notice(edit.count===1?'Added one clip.':'Added '+edit.count+' clips.')
  })
}
button('song').onclick=()=>{setPanel('audio');get('inspector').scrollIntoView({block:'nearest'})}
for(const b of document.querySelectorAll<HTMLButtonElement>('[data-panel]'))b.onclick=()=>setPanel(b.dataset.panel as Panel)
function gain(){
  audio.volume(muted?0:volume)
  field('volume').value=String(muted?0:Math.round(volume*100))
  field('mobileVolume').value=field('volume').value
  field('mobileVolume').nextElementSibling!.textContent=field('volume').value+'%'
  button('mute').innerHTML=icon(muted?'mute':'volume')
  button('mute').setAttribute('aria-label',muted?'Unmute':'Mute')
  button('mute').title=muted?'Unmute':'Mute'
}
field('mobileVolume').oninput=field('volume').oninput=e=>{
  const v=Number((e.target as HTMLInputElement).value)/100
  muted=!v
  if(v)volume=v
  gain()
}
button('mute').onclick=()=>{muted=!muted;gain()}
field('bpm').onchange=()=>{
  const bpm=Number(field('bpm').value)
  if(bpm>=60&&bpm<=180&&Number.isInteger(bpm))commit({...show(),bpm})
  else{notice('Choose a whole tempo from 60 to 180 BPM.');render()}
}
field('bars').onchange=()=>{
  const bars=Number(field('bars').value) as Show['bars']
  if(bars<show().bars&&show().clips.some(c=>c.start+c.length>bars*4))notice('Clips beyond the new end were trimmed. Undo restores them.')
  commit(resize(show(),bars))
}
get('fields').onclick=e=>{
  const b=(e.target as HTMLElement).closest('button')
  if(!b)return
  const c=clip()
  if(c&&b.dataset.a)changeClip({...c,color:b.dataset.a,endColor:b.dataset.b!})
  if(b.id==='inspect'){
    if(inspecting)view('Hero')
    else inspect(true)
    get('stage').scrollIntoView({block:'nearest'})
  }
  if(b.id==='align')alignAudio()
  if(b.id==='advanced'&&c){
    pause()
    dialog('Paint keys & fades','')
    const dispose=paint(show(),c,changeClip,()=>modal.close())
    modal.addEventListener('close',dispose,{once:true})
  }
  if(b.id==='duplicate'&&c)insert(c,c.start+c.length,c.lane)
  if(b.id==='delete')drop()
  if(b.id==='newClip')insert()
  if(b.id==='choose')field('file').click()
  if(b.id==='original'){pause();audio.original();local=null;fileName='';seek(0);render()}
}
get('fields').oninput=e=>{
  const t=e.target as HTMLInputElement
  if(t.type==='range'){
    t.nextElementSibling!.textContent=t.value+'%'
    const c=clip()
    if(t.id==='glow')draw({...show(),hardware:{...show().hardware,glow:+t.value/100}})
    else if(c)draw(replace(show(),{...c,intensity:+t.value/100}))
  }
}
get('fields').onchange=e=>{
  const t=e.target as HTMLInputElement,id=t.id,v=t.value
  if(!t.checkValidity()||!v){notice('Value outside the available range.');render();return}
  if(panel==='keys')commit({...show(),hardware:{...show().hardware,[id]:id==='glow'?+v/100:v}})
  if(panel==='audio'){
    if(id==='track')commit({...show(),track:v as Show['track']})
    if(id==='offset'&&local){pause();local.offset=+v;audio.offset(+v);seek(0)}
  }
  const c=clip()
  if(panel==='clip'&&c){
    const value=id==='intensity'?+v/100:id==='lane'?laneNames.indexOf(v as typeof laneNames[number]):id==='start'?+v-1:['length','speed'].includes(id)?+v:v
    const next={...c,[id]:value}
    if(id==='zone')delete next.mask
    changeClip(next,id==='start')
  }
}
field('file').onchange=async()=>{
  const input=field('file'),file=input.files?.[0];input.value=''
  if(!file||busy||capture)return
  pause();busy=true
  notice('Finding the beat…')
  try{
    local=await audio.load(file)
    fileName=file.name;beat=0;panel='audio'
    commit({...show(),bpm:local.bpm})
    notice(local.confidence<0.45?'Weak beat estimate. Check the tempo and start.':`Synced at ${local.bpm} BPM`)
  }catch(err){notice(err)}
  finally{busy=false}
}
function view(mode:'Hero'|'Top'|'Detail'){
  const wasInspecting=inspecting
  inspecting=false
  stage.view(mode)
  if(wasInspecting&&panel==='keys')setPanel('keys')
  for(const b of document.querySelectorAll<HTMLElement>('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===mode))
  draw()
}
for(const b of document.querySelectorAll<HTMLButtonElement>('[data-view]'))b.onclick=()=>view(b.dataset.view as 'Hero'|'Top'|'Detail')
button('reset').onclick=()=>view('Hero')
function full(force?:boolean){
  const on=get('stage').classList.toggle('expanded',force)
  button('fullPlay').hidden=!on
  button('full').setAttribute('aria-label',on?'Exit full screen':'Full screen')
  button('full').title=on?'Exit full screen':'Full screen'
  document.body.classList.toggle('presenting',on)
  for(const el of document.querySelectorAll<HTMLElement>('header,.workbench,.transport'))el.inert=on
  requestAnimationFrame(()=>draw())
}
button('full').onclick=()=>full()

function dialog(title:string,html:string){
  get('heading').textContent=title
  get('body').innerHTML=html
  if(!modal.open)modal.showModal()
}
button('close').onclick=()=>modal.close()
button('projects').onclick=()=>{
  if(busy||capture){notice('Finish the current action before switching shows.');return}
  pause()
  dialog('Your show',`<div class="collection"><div class="projectSide"><form id="rename"><label>Show name<input id="name" maxlength="96" required value="${escape(show().title)}"></label><button>Rename</button></form>
    <div class="pair"><button id="new">${icon('plus')}Blank show</button><button id="load">${icon('folder')}Open file</button></div>
    <button id="copyShow">${icon('copy')}Save as a new copy</button>
    ${library.list().length?shelf(library):''}
    <p>Edits save in this browser. Export a project to keep a separate copy. Switching shows unloads your local music.</p></div>
    <div class="examples"><h3>Studio presets</h3><div class="sampleList">${presetList()}</div></div></div>`)
  paintThumbnails(s=>openShow(s,'demo'))
  button('copyShow').onclick=()=>openShow({...show(),title:[...show().title].slice(0,41).join('')+' copy'})
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-open]'))b.onclick=()=>{
    const s=library.open(b.dataset.open)
    if(s)openShow(s,'saved')
    else{modal.close();notice('This show is no longer available.')}
  }
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-remove]'))b.onclick=()=>{
    if(!b.classList.contains('confirm')){
      b.classList.add('confirm');b.textContent='Remove?';b.setAttribute('aria-label','Confirm removal')
      return
    }
    const active=b.dataset.remove===library.active
    const ok=library.remove(b.dataset.remove!,Number(b.dataset.time))
    if(ok&&active)get('save').textContent='Unsaved'
    button('projects').click()
    if(!ok)get('body').insertAdjacentHTML('afterbegin','<p class="broken">The saved copy changed or cannot be removed. Check it before trying again.</p>')
  }
  get('rename').onsubmit=e=>{
    e.preventDefault()
    try{
      const next=parse(JSON.stringify({...show(),title:field('name').value.trim()}))
      commit(next);modal.close()
    }catch{field('name').setCustomValidity('Choose a name up to 48 characters, without control marks.');field('name').reportValidity()}
  }
  field('name').oninput=()=>field('name').setCustomValidity('')
  button('new').onclick=()=>openShow(empty())
  button('load').onclick=()=>{modal.close();field('projectFile').click()}
}
field('projectFile').onchange=async()=>{
  const t=field('projectFile'),file=t.files?.[0];t.value=''
  if(!file||busy||capture)return
  busy=true
  try{
    if(file.size>512*1024)throw Error('Choose a Keylight JSON project.')
    openShow(parse(await file.text()))
  }catch(err){notice(err)}
  finally{busy=false}
}
button('share').onclick=()=>{
  const url=location.origin+location.pathname+'#'+encode(show())
  dialog('Share your show',`<p>This link includes the timeline, keyboard and synth track. Your local audio stays private.</p>
    <label>Show link<input readonly id="link"></label><button class="primary" id="copy">Copy link</button>`)
  field('link').value=url
  field('link').select()
  button('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(url);modal.close();notice('Show link copied.')}
    catch{field('link').select();button('copy').textContent='Select and copy the link above'}
  }
}
const stem=()=>show().title.replace(/[^A-Za-z0-9_-]+/g,'-').slice(0,48)||'Keylight'
let size:Framing='wide',glide=false
button('export').onclick=()=>{
  if(busy||capture)return
  pause()
  const possible=typeof AudioContext!=='undefined'&&canRecord(canvas)
  dialog('Export show',`<canvas id="poster" aria-label="Export preview"></canvas>
    <label>Frame<select id="format"><option value="wide">Landscape · 1280 × 720</option><option value="square">Square · 1080 × 1080</option><option value="portrait">Portrait · 720 × 1280</option></select></label>
    <label class="flip" ${stage.backend==='flat'||!possible?'hidden':''}><input type="checkbox" id="glide">Glide the camera during video</label>
    <p>Record one loop at the current volume. Keep this tab visible.${local?' The video includes your local audio.':''}${muted?' Sound is muted.':''}</p>
    <button id="movie" class="primary" ${possible?'':'disabled'}>${icon('video')}Record video · ${format(seconds(length()))}</button>
    ${possible?'':'<p>This browser cannot record the canvas. Try a recent Chromium browser.</p>'}
    <button id="still">${icon('download')}Save still image</button>
    <button id="projectDownload">${icon('download')}Save project file</button><p>Project files contain the lighting and keyboard settings, without local music.</p>`)
  const poster=get<HTMLCanvasElement>('poster')
  const preview=()=>{
    const [w,h]=formatSizes[size]
    poster.width=w;poster.height=h
    try{
      stage.frameOutput([w,h],glide)
      poster.getContext('2d')!.drawImage(canvas,0,0)
    }finally{stage.frameOutput(null,false)}
  }
  field('format').value=size
  field('format').onchange=()=>{size=field('format').value as Framing;preview()}
  field('glide').checked=glide
  field('glide').onchange=()=>{glide=field('glide').checked;preview()}
  preview()
  button('still').onclick=()=>{
    const name=stem()
    poster.toBlob(blob=>{
      if(blob)download(blob,name+'.png')
      else notice('The browser could not encode this image.')
    })
    modal.close()
  }
  button('projectDownload').onclick=()=>{download(new Blob([serialize(show())],{type:'application/json'}),stem()+'.json');modal.close()}
  button('movie').onclick=startRecording
}
function lock(on:boolean){
  get('recording').hidden=!on
  get('stage').classList.toggle('capturing',on)
  stage.frameOutput(on?formatSizes[size]:null,on&&glide)
  for(const el of document.querySelectorAll<HTMLElement>('header,.transport,.workbench,.camera,.viewtools'))el.inert=on
  if(on)button('cancel').focus()
  else button('export').focus({preventScroll:true})
}
let recordingAttempt=0,starting=false
async function startRecording(){
  if(busy||capture)return
  const attempt=++recordingAttempt
  busy=true;starting=true;modal.close();pause();seek(0);lock(true)
  get('elapsed').textContent='Starting…'
  try{
    await audio.enable()
    if(attempt!==recordingAttempt)return
    audio.play(show(),0)
    playing=true;playState()
    capture=record(canvas,audio.stream(true),muted)
    draw()
  }catch(err){
    if(attempt===recordingAttempt){pause();notice(err);lock(false)}
  }finally{
    if(attempt===recordingAttempt){busy=false;starting=false}
  }
}
async function endRecording(keep:boolean){
  if(starting){
    recordingAttempt++;starting=false;busy=false;lock(false)
    notice('Recording cancelled.')
    return
  }
  if(!capture)return
  const r=capture;capture=null;busy=true;pause()
  try{
    if(keep){
      const video=await r.stop()
      download(video,stem()+(video.type.includes('mp4')?'.mp4':'.webm'))
      notice('Recording complete.')
    }else{r.cancel();notice('Recording cancelled.')}
  }catch(err){notice(err)}
  finally{busy=false;lock(false);seek(0)}
}
button('cancel').onclick=()=>endRecording(false)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(capture||starting)void endRecording(false);else if(playing)pause()}
})
button('guide').onclick=()=>{
  if(busy||capture)return
  pause()
  dialog('Quick tour','')
  const dispose=tour(get('body'),openShow,()=>modal.close(),muted?0:volume)
  modal.addEventListener('close',dispose,{once:true})
}
document.addEventListener('keydown',e=>{
  if(capture||starting){if(e.key==='Escape')void endRecording(false);return}
  if(modal.open||e.altKey||busy)return
  if(e.key==='Escape'&&document.body.classList.contains('presenting')){full(false);return}
  if((e.target as HTMLElement).matches('input,select,textarea'))return
  if(e.code==='Space'&&!(e.target as HTMLElement).closest('button')){e.preventDefault();if(!e.repeat)void toggle();return}
  if(document.body.classList.contains('presenting'))return
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(e.shiftKey)}
  if(e.key==='Home'&&!e.defaultPrevented){e.preventDefault();seek(0);grid.scrollToBeat()}
  if(e.key==='Delete'&&panel==='clip')drop()
})
gain();render();playState();requestAnimationFrame(frame)
if(location.hash&&library.active===null)get('save').textContent='Shared preview'
if(stage.backend==='flat'){
  document.querySelector<HTMLButtonElement>('[data-view=Top]')!.hidden=true
  canvas.setAttribute('aria-label','Two-dimensional keyboard preview. Choose Detail for a closer look.')
  canvas.style.cursor='default'
  canvas.style.touchAction='auto'
}
if(typeof AudioContext==='undefined'){
  button('mute').disabled=field('volume').disabled=true
  notice('Silent preview. This browser has no Web Audio.')
}else if(stage.backend==='flat')notice('Using the 2D preview because WebGL is unavailable.')
