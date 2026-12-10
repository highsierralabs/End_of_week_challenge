import {families,palettes,preset,generate,home} from './model.js'
import {distance} from './probe.js'
import {createRenderer} from './render.js'
import {createNavigation,eye} from './navigation.js'
import {createVolume} from './volume.js'
import {createScore} from './score.js'
import {tourAt,tourLength,chapterLength} from './tour.js'
import {createCapture} from './capture.js'
import {installSection} from './section.js'
import {decode} from './views.js'
import {icon} from './icons.js'

/** @returns {any} */
const el=id=>document.getElementById(id)
const on=(id,fn)=>el(id).addEventListener('click',fn)
const body=document.body
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const small=matchMedia('(max-width:850px),(max-height:630px)')
const guide=el('guide')
const canvas=el('space')
const view=el('view')
const score=createScore()
const undoStack=[]
const volume=createVolume(el('audio'),score)
let scene=preset(),renderer,nav,toast,drawRequest,settle
let sound=false,spin=false,touring=false,tourTime=0,lastFrame=0,motion=0,stashed=null,customSeed=false
let moving=false,paused=false
function notice(message) {
  clearTimeout(toast)
  el('notice').textContent=message
  toast=setTimeout(()=>el('notice').textContent='',2300)
}
function draw(active=false){
  moving=active
  canvas.dataset.quality=active?'motion':'pending'
  const value=(home(scene.kind).range/scene.cam.range).toFixed(2)+'×'
  if(el('zoom').textContent!==value)el('zoom').textContent=value
  if(!drawRequest)drawRequest=requestAnimationFrame(()=>{
    drawRequest=0
    renderer.draw(scene,moving)
    canvas.dataset.quality=moving?'motion':'still'
  })
}
function setPanel(open){
  body.classList.toggle('closed',!open)
  el('show').setAttribute('aria-expanded',String(open))
  const compact=open&&small.matches
  const obstructed=compact&&matchMedia('(max-width:620px) and (max-height:540px)').matches
  for(const item of document.querySelectorAll('#hud,#tips,#touchTips,header,#view')){
    const blocked=compact&&(item.id!=='view'||obstructed)
    item.toggleAttribute('inert',blocked)
  }
  el('panel').setAttribute('aria-hidden',String(!open))
  if(!open&&el('panel').contains(document.activeElement))el('show').focus({preventScroll:true})
  draw()
}
function clean(flag){
  body.classList.toggle('clean',flag)
  if(flag&&small.matches)setPanel(false)
  if(flag){notice('Press H or use the eye to show controls');view.focus({preventScroll:true})}
  draw()
}
function updateSlider(input,ctrl,val){
  const digits=ctrl.step===1?0:ctrl.step===.001?3:2
  input.value=val
  input.style.setProperty('--fill',(val-ctrl.min)/(ctrl.max-ctrl.min)*100+'%')
  input.parentElement.querySelector('output').textContent=val.toFixed(digits)
}
function colorUI(){
  el('paletteName').textContent=palettes[scene.palette][0]
  Array.from(el('palettes').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===scene.palette)))
}
function sync(){
  const f=families[scene.kind]
  el('name').textContent=f.name
  el('serial').textContent=String(scene.kind+1).padStart(2,'0')
  Array.from(el('families').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===scene.kind)))
  const knobs=el('knobs')
  knobs.replaceChildren()
  f.controls.forEach((ctrl,i)=>{
    const label=document.createElement('label')
    label.innerHTML='<span class="line"><span>'+ctrl.label+'</span><output></output></span>'
    const input=document.createElement('input')
    input.type='range';input.min=String(ctrl.min);input.max=String(ctrl.max);input.step=String(ctrl.step)
    input.setAttribute('aria-label',ctrl.label)
    label.append(input);knobs.append(label)
    updateSlider(input,ctrl,scene.params[i])
    input.addEventListener('input',()=>{
      interrupt();nav.clear()
      const val=Number(input.value)
      scene.params[i]=val
      if(distance(eye(scene.cam),scene.kind,scene.params)<Math.max(.00001,scene.cam.range*.0002)){
        scene.cam=home(scene.kind)
        notice('Moved back to keep the surface in view')
      }
      scene.seed=0;el('seed').value='';customSeed=false
      el('make').innerHTML=icon('dice')+'Generate'
      updateSlider(input,ctrl,val)
      draw(true);clearTimeout(settle);settle=setTimeout(()=>draw(),160)
    })
    input.addEventListener('change',()=>draw())
  })
  colorUI()
  el('seed').value=scene.seed||''
  el('make').innerHTML=icon('dice')+'Generate'
  customSeed=false
}
function replaceScene(next){
  notice('')
  interrupt();nav.clear();scene=next;sync();draw()
  if(small.matches)setPanel(false)
}
function installGallery(){
  families.forEach((f,i)=>{
    const button=document.createElement('button')
    button.textContent=f.name
    button.style.setProperty('--pic','url('+renderer.preview(preset(i,[0,1,2,4][i]))+')')
    button.onclick=()=>replaceScene(preset(i,[0,1,2,4][i]))
    el('families').append(button)
  })
  palettes.forEach(([name,ice,mid,fire],i)=>{
    const button=document.createElement('button')
    button.title=name;button.setAttribute('aria-label',name)
    button.style.setProperty('--swatch','linear-gradient(115deg,'+fire+','+mid+','+ice+')')
    button.onclick=()=>{interrupt();scene.palette=i;colorUI();draw()}
    el('palettes').append(button)
  })
}
function setSpin(on){
  spin=on;el('rotate').setAttribute('aria-pressed',String(on))
}
function tourButton(){
  body.classList.toggle('touring',touring)
  el('transport').hidden=!touring
  el('tour').innerHTML=icon(touring?'stop':'play')+'<span>'+(touring?'End tour':'Start tour')+'</span>'
}
function interrupt(){
  if(touring){
    touring=false
    el('veil').style.opacity='0'
    paused=false
    tourButton()
    stashed=null
  }
  setSpin(false);cancelAnimationFrame(motion);lastFrame=0;draw()
}
const chapters=[
  'Each step raises the radius to the eighth power.',
  'Box reflections and a spherical inversion carve the walls.',
  'Step into a three-dimensional slice of a quaternion Julia set.',
  'At every level, 20 of 27 smaller cubes remain.'
]
function showShot(active,forced=false){
  const shot=tourAt(tourTime,reduced.matches)
  const changed=scene.kind!==shot.scene.kind
  scene=shot.scene
  if(changed||forced){
    sync()
    el('chapterNote').textContent=chapters[shot.index]
  }
  el('veil').style.opacity=active?shot.fade:0
  const seconds=Math.floor(tourTime/1000)
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  if(el('elapsed').textContent!==clock){
    el('elapsed').textContent=clock
    el('seek').setAttribute('aria-valuetext',clock+' of 1:20')
  }
  el('seek').value=Math.floor(tourTime)
  el('seek').style.setProperty('--fill',shot.progress*100+'%')
  if(!reduced.matches||changed||forced)draw(active&&!reduced.matches)
}
function hold(value){
  paused=value
  lastFrame=0
  cancelAnimationFrame(motion)
  el('hold').innerHTML=icon(paused?'play':'pause')
  el('hold').setAttribute('aria-label',paused?'Resume tour':'Pause tour')
  el('hold').title=(paused?'Resume':'Pause')+' tour (Space)'
  showShot(!paused,true)
  if(!paused)motion=requestAnimationFrame(tick)
}
function chapter(step){
  const i=Math.floor(tourTime/chapterLength)
  tourTime=((i+step+4)%4)*chapterLength+850
  showShot(!paused,true)
}
function tick(now){
  if((!spin&&!touring)||paused)return
  const dt=lastFrame?Math.max(0,now-lastFrame):0
  lastFrame=now
  if(touring){
    tourTime=(tourTime+dt)%tourLength
    showShot(true)
  }else{
    const next={...scene.cam,yaw:scene.cam.yaw+Math.min(90,dt)*.00019}
    const c=Math.cos(next.pitch)
    const pos=[Math.sin(next.yaw)*c,Math.sin(next.pitch),Math.cos(next.yaw)*c].map((x,i)=>next.target[i]+x*next.range)
    if(distance(pos,scene.kind,scene.params)<.0001){interrupt();notice('Orbit stopped near the surface');return}
    scene.cam=next
    draw(true)
  }
  motion=requestAnimationFrame(tick)
}
function toggleTour(){
  if(touring){
    const saved=stashed
    interrupt()
    scene=saved.scene;nav.resume(saved.history);setPanel(saved.open);sync();draw()
    return
  }
  interrupt()
  stashed={scene,history:nav.suspend(),open:!body.classList.contains('closed')}
  setPanel(false)
  touring=true;tourTime=0
  tourButton()
  hold(false)
}
async function music(enabled){
  sound=enabled
  volume(enabled)
  el('audio').innerHTML=icon(sound?'audioOn':'audioOff')
  el('audio').setAttribute('aria-pressed',String(sound))
  try{
    await score.setEnabled(sound)
    if(sound&&body.classList.contains('clean'))notice('Now playing · Parallax')
  }catch{
    sound=false;volume(false);el('audio').innerHTML=icon('audioOff');el('audio').setAttribute('aria-pressed','false')
    notice('Audio unavailable in this browser')
  }
}
function fullIcon(){
  const full=!!document.fullscreenElement
  el('full').innerHTML=icon(full?'exit':'full')
  el('full').setAttribute('aria-label',full?'Exit fullscreen':'Fullscreen')
  el('full').title=full?'Exit fullscreen (F)':'Fullscreen (F)'
  draw()
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{clean(true);notice('Fullscreen unavailable · controls hidden')}
}
const notes=[
  ['Raise a radius to a power, then multiply both spherical angles by that same power. Add the original point and repeat. At power eight, look for rings of tiny crowns.','Twist offsets the azimuth at every step. Try power five, then dive into a crease.'],
  ['Reflect each coordinate beyond ±1 back across its face. Invert the middle spherical shell, expand the inner ball, scale the result and add the starting point.','Scale 2 and minimum radius 0.5 give the standard folds. Look for smaller boxes inside the faces.'],
  ['A quaternion has four components. This view starts with the fourth set to zero, then repeats q² + c in four dimensions. Each pixel looks into a three-dimensional slice.','The sliders set the first two components of c. The other two are 0.18 and 0.14. Some constants leave only scattered islands.'],
  ['Split each cube into 27 equal cubes. Remove the middle cube and the six face centres. That leaves 20 copies at one-third scale. The ideal sponge has dimension log(20) / log(3) ≈ 2.727.','Set twist and bevel to zero for the classic construction. Increase Levels to repeat the cuts.']
]
function suspendMotion(){
  nav.cancel(true);cancelAnimationFrame(motion);lastFrame=0
}
function resumeMotion(){
  if(spin||(touring&&!paused))motion=requestAnimationFrame(tick)
}
function showGuide(about){
  suspendMotion()
  guide.classList.toggle('scientific',about)
  el('guideTitle').textContent=about?families[scene.kind].name:'Explorer guide'
  el('guideBody').innerHTML=about?'<p>'+notes[scene.kind].join('</p><p>')+'</p><p><strong>What you see</strong> · Finite iterations and estimated ray steps can miss very fine detail. Colour follows the orbit and the lighting.</p>':
  '<p>Choose the ⓘ beside a name to inspect slices through that fractal.</p><p>Double-click or double-tap a feature to fly closer. Use the back arrow to retrace your dives. Shift-drag or use two fingers to pan.</p><p>Choose a shape and press <strong>Generate</strong> for a variation. Type its seed again with the same family to recreate it.</p><dl>'+[
    ['Orbit','Drag or arrows'],['Zoom','Scroll, pinch or + / −'],['Dive at centre','Enter on the view'],['Back from dive','Backspace'],['Reset camera','R'],['Undo generation','Ctrl / ⌘ + Z'],['Auto orbit','A'],['Generator','G'],['Tour / music','T / M'],['Pause tour','Space'],['Jump to a shot','Drag the timeline'],['Capture and share','S'],['Hide controls','H'],['Fullscreen','F']
  ].map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')+'</dl>'
  if(about)installSection(el('guideBody'),scene,renderer)
  guide.showModal()
  guide.scrollTop=0
}
function start(){
  document.querySelectorAll('i[data-icon]').forEach(i=>i.innerHTML=icon(i.getAttribute('data-icon')))
  renderer=createRenderer(canvas,view)
  nav=createNavigation(view,{
    get:()=>scene,pick:(x,y)=>renderer.pick(scene,x,y),
    clearance:p=>distance(p,scene.kind,scene.params),
    change:(cam,active)=>{scene.cam=cam;draw(active)},interrupt,notice,
    history:available=>el('back').hidden=!available
  })
  installGallery();sync();setPanel(!small.matches)
  small.addEventListener('change',()=>setPanel(!small.matches&&!touring))
  window.addEventListener('resize',()=>setPanel(!body.classList.contains('closed')))
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();interrupt();notice('Restoring graphics…')})
  canvas.addEventListener('webglcontextrestored',()=>{renderer.restore();draw();notice('Graphics restored')})
  on('show',()=>{interrupt();setPanel(true);el('close').focus({preventScroll:true})})
  on('close',()=>{setPanel(false);el('show').focus({preventScroll:true})})
  document.addEventListener('click',e=>{if(e.target===body&&small.matches)setPanel(false)})
  on('tour',toggleTour)
  on('cinema',()=>clean(true))
  on('hold',()=>hold(!paused))
  on('previous',()=>chapter(-1));on('next',()=>chapter(1))
  el('seek').addEventListener('input',()=>{
    tourTime=Number(el('seek').value)
    if(!paused)hold(true)
    else showShot(false,true)
  })
  el('seek').addEventListener('keydown',e=>{
    const delta={ArrowLeft:-1000,ArrowDown:-1000,ArrowRight:1000,ArrowUp:1000}[e.key]
    if(!delta)return
    e.preventDefault()
    el('seek').value=Math.max(0,Math.min(tourLength-1,tourTime+delta))
    el('seek').dispatchEvent(new Event('input'))
  })
  on('audio',()=>music(!sound))
  on('help',()=>showGuide(false));on('about',()=>showGuide(true))
  on('dismiss',()=>guide.close())
  guide.addEventListener('close',resumeMotion)
  guide.addEventListener('click',e=>{
    const r=guide.getBoundingClientRect()
    if(e.target===guide&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))guide.close()
  })
  on('full',fullscreen);document.addEventListener('fullscreenchange',fullIcon)
  const capture=createCapture({
    renderer,get:()=>scene,load:replaceScene,notice,
    pause:suspendMotion,resume:resumeMotion
  })
  function readLink(){
    if(!location.hash)return
    const state=decode(location.hash)
    if(state){replaceScene(state);notice('Shared view loaded')}
    else notice('Unrecognized view · keeping current settings')
  }
  const initial=decode(document.documentElement.dataset.view)
  if(initial)replaceScene(initial)
  readLink()
  window.addEventListener('hashchange',readLink)
  on('snap',capture);on('minus',()=>nav.zoom(.8));on('plus',()=>nav.zoom(1.25))
  on('back',()=>nav.back());on('reset',()=>nav.reset())
  on('rotate',()=>{
    if(spin){interrupt();return}
    interrupt();nav.cancel();setSpin(true);motion=requestAnimationFrame(tick)
  })
  on('defaults',()=>replaceScene(preset(scene.kind,scene.palette)))
  on('hide',()=>clean(true));on('reveal',()=>clean(false))
  let idle
  const wake=()=>{
    body.classList.remove('idle')
    clearTimeout(idle)
    if(body.classList.contains('clean'))idle=setTimeout(()=>body.classList.add('idle'),2200)
  }
  for(const event of ['pointermove','pointerup','click','keydown'])document.addEventListener(event,wake)
  el('seed').addEventListener('input',()=>{
    customSeed=true
    el('make').innerHTML=el('seed').value?icon('play')+'Apply seed':icon('dice')+'Generate'
  })
  on('undo',()=>{
    if(!undoStack.length)return
    replaceScene(undoStack.pop())
    el('undo').hidden=!undoStack.length
    if(!small.matches&&el('undo').hidden)el('make').focus({preventScroll:true})
    notice('Previous view restored')
  })
  el('generate').addEventListener('submit',e=>{
    e.preventDefault()
    const input=el('seed')
    if(!input.checkValidity()){input.setCustomValidity('Use a seed from 1 to 999999, or leave it blank.');input.reportValidity();input.setCustomValidity('');return}
    const seed=customSeed&&+input.value||1+Math.floor(Math.random()*999999)
    const next=generate(scene.kind,seed,scene.palette)
    undoStack.push(structuredClone(scene))
    if(undoStack.length>30)undoStack.shift()
    el('undo').hidden=false
    replaceScene(next)
    notice('Seed '+seed)
  })
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.altKey||document.querySelector('dialog[open]'))return
    const key=e.key.toLowerCase()
    if(e.ctrlKey||e.metaKey){
      if(key==='z'&&!e.shiftKey&&e.target!==el('seed')&&undoStack.length){
        e.preventDefault()
        if(!e.repeat)el('undo').click()
      }
      return
    }
    if(key==='escape'){
      if(body.classList.contains('clean'))clean(false)
      else if(touring)toggleTour()
      else if(spin)interrupt()
      else if(small.matches||e.target===el('seed'))setPanel(false)
      return
    }
    if(key==='g'&&body.classList.contains('clean')){
      e.preventDefault();clean(false);el('show').click();return
    }
    if(e.target===el('seed')||(small.matches&&!body.classList.contains('closed')&&key!=='g'))return
    if(key===' '&&touring&&(!(e.target instanceof HTMLButtonElement)||e.target===el('tour'))){
      e.preventDefault()
      if(!e.repeat)hold(!paused)
      return
    }
    const action={g:body.classList.contains('closed')?'show':'close',h:body.classList.contains('clean')?'reveal':'hide',a:'rotate',r:'reset',m:'audio',t:'tour',s:'snap',f:'full','?':'help','+':'plus','=':'plus','-':'minus',backspace:'back'}[key]
    if(action){e.preventDefault();if(!e.repeat||['plus','minus'].includes(action))el(action).click()}
  })
  document.addEventListener('visibilitychange',()=>{
    lastFrame=0
    if(sound)score.setEnabled(!document.hidden).catch(()=>music(false))
  })
}
try{start()}catch(error){
  body.classList.add('unavailable')
  view.tabIndex=-1
  el('error').hidden=false;el('error').textContent=error.message
  console.error(error)
}
