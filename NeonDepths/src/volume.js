// The sound toggle is always one action. Moving focus onto it also reveals
// the level, directly after it in keyboard order.
export function createVolume(button,score){
  const panel=document.createElement('div')
  panel.id='volume'
  panel.hidden=true
  panel.innerHTML='<div class="line"><span>Parallax</span><span class="level">72%</span></div><input aria-label="Music volume" type="range" min="1" max="100" value="72">'
  button.after(panel)
  const slider=panel.querySelector('input')
  let enabled=false,timer
  function set(){
    const n=Number(slider.value)
    score.setLevel(n/100)
    panel.querySelector('.level').textContent=n+'%'
    slider.style.setProperty('--fill',n+'%')
  }
  function schedule(){
    clearTimeout(timer)
    timer=setTimeout(()=>{
      if(!panel.contains(document.activeElement)&&!panel.matches(':hover'))panel.hidden=true
    },3000)
  }
  function show(){
    panel.hidden=!enabled
    if(enabled)schedule()
  }
  slider.oninput=set
  panel.onpointerleave=schedule
  panel.addEventListener('focusout',schedule)
  button.addEventListener('pointerenter',show)
  button.addEventListener('focus',show)
  window.addEventListener('pointerdown',e=>{
    if(e.target instanceof Node&&!button.contains(e.target)&&!panel.contains(e.target))panel.hidden=true
  })
  slider.onkeydown=e=>{
    if(e.key==='Escape'){
      e.preventDefault();button.focus();panel.hidden=true
    }
  }
  set()
  return value=>{enabled=value;show()}
}
