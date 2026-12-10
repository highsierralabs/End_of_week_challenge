import {type Clip,type Show,wrap} from '../contracts.ts'
import {createEngine} from '../audio/index.ts'
import {layout,field as lights} from '../stage/field.ts'
import {palettes,presets} from '../editor/model.ts'
import {button,field,get,icon} from './icons.ts'

const steps=[
  ['Find the beat','Play this four-bar loop or drag the marker. Each bar holds four beats. The light changes as the marker enters the next clip.'],
  ['Change a clip','Choose an effect for the first two bars. In the studio, select a clip and use Effect to make the same change.'],
  ['Choose your keys','Add an accent over the main colour. Try the number row or space bar. In the studio, Paint keys lets you choose individual switches.'],
  ['Set the colours','Choose a pair for the opening effect. Switches outside the accent keep these colours. The studio also has two custom colour pickers.'],
  ['Take the controls','Open this practice show to keep editing it, or return to your original. In the studio, tap an empty lane to add a clip and drag its right edge to resize.']
]
function practice():Show{
  const s=presets[0],base=s.clips[0]
  return {...s,title:'First light',bars:4,clips:[
    {...base,id:1,start:0,length:8},
    {...base,id:2,start:8,length:8,pattern:'Ripple',color:'#ff296b',endColor:'#ffae36'},
    {...base,id:3,start:0,length:16,lane:2,zone:'Space',pattern:'Pulse',color:'#ffb23d',endColor:'#ff488f',speed:1}
  ]}
}
export function tour(root:HTMLElement,adopt:(show:Show)=>void,close:()=>void,volume:number){
  const show=practice(),board=layout('Compact'),music=createEngine()
  const [opening,,accent]=show.clips
  let beat=0,index=0,playing=false,pending=false,frame=0,done=false
  music.volume(volume)
  root.innerHTML=`<div class="lesson">
    <div class="progress">${steps.map(()=>'<span></span>').join('')}</div>
    <div class="mini" aria-hidden="true"></div>
    <div class="practiceTime">
      <button id="tryPlay" aria-label="Play practice show">${icon('play')}</button>
      <div class="strips"><span id="opening"></span><span>Ripple</span><input type="range" min="0" max="15.99" step="0.01" id="scrub" aria-label="Practice playhead"></div>
      <output id="tryBar"></output>
    </div>
    <p id="speech"></p>
    <div id="exercise"></div>
    <div class="lessonNav"><button id="prev">Back</button><button id="next" class="primary">Next</button></div>
  </div>`
  const mini=root.querySelector<HTMLElement>('.mini')!
  const keys=board.keys.map(k=>{
    const tile=document.createElement('span')
    tile.textContent=k.label===' '?'///':k.label
    tile.style.cssText=`left:${(k.x-k.w/2+board.width/2)/board.width*100}%;top:${(k.z-k.h/2+board.depth/2)/board.depth*100}%;width:${k.w/board.width*100}%;height:${k.h/board.depth*100}%`
    if(k.label.length>1)tile.className='long'
    mini.append(tile)
    return tile
  })
  function draw(){
    const colors=lights(show,board,beat,playing?music.energy():.7)
    colors.forEach((rgb,i)=>keys[i].style.setProperty('--lit','rgb('+rgb.map(n=>Math.round(n*255)).join(',')+')'))
    field('scrub').value=String(beat)
    const bar='Bar '+(Math.floor(beat/4)+1)
    if(bar!==get('tryBar').textContent)get('tryBar').textContent=bar
    get('opening').textContent=opening.pattern
    get('opening').style.backgroundImage='linear-gradient(115deg,'+opening.color+'80,'+opening.endColor+'90)'
  }
  function animate(){
    beat=music.beat();draw()
    frame=requestAnimationFrame(animate)
  }
  function pause(){
    music.pause();playing=false;cancelAnimationFrame(frame)
    button('tryPlay').innerHTML=icon('play')
    button('tryPlay').setAttribute('aria-label','Play practice show')
  }
  function seek(t:number){
    beat=wrap(t,4)
    if(playing)music.play(show,beat)
    draw()
  }
  button('tryPlay').onclick=async()=>{
    if(playing){pause();return}
    if(pending)return
    pending=true
    try{
      await music.enable()
      if(done||document.hidden)return
      music.play(show,beat)
      playing=true
      button('tryPlay').innerHTML=icon('pause')
      button('tryPlay').setAttribute('aria-label','Pause practice show')
      animate()
    }catch{if(!done)get('speech').textContent='Audio could not start. Drag the marker to preview the lights.'}
    finally{pending=false}
  }
  field('scrub').oninput=()=>seek(Number(field('scrub').value))
  function options(values:readonly string[],active:string,select:(name:string)=>void){
    for(const name of values){
      const b=document.createElement('button')
      b.textContent=name
      b.setAttribute('aria-pressed',String(active===name))
      b.onclick=()=>{
        for(const other of get('exercise').querySelectorAll('button'))other.setAttribute('aria-pressed',String(other===b))
        select(name)
        seek(index===2?0:1)
      }
      get('exercise').append(b)
    }
  }
  function step(i:number){
    index=i
    get('heading').textContent=(i+1)+' / 5   '+steps[i][0]
    get('speech').textContent=steps[i][1]
    get('exercise').replaceChildren()
    button('prev').disabled=i===0
    button('next').textContent=i===4?'Return to studio':'Next'
    root.querySelectorAll('.progress span').forEach((span,j)=>span.classList.toggle('lit',j<=i))
    if(i===0)get('exercise').textContent='Try it here. Your current show stays untouched.'
    if(i===1)options(['Wave','Chase','Rain','Spectrum'],opening.pattern,n=>opening.pattern=n as Clip['pattern'])
    if(i===2)options(['Space','Edges','Numbers','Letters'],accent.zone,n=>accent.zone=n as Clip['zone'])
    if(i===3){
      const choices=palettes.slice(0,4)
      options(choices.map(p=>p[0]),choices.find(p=>p[1]===opening.color)?.[0]??'',name=>{
        const pair=choices.find(p=>p[0]===name)!
        opening.color=pair[1];opening.endColor=pair[2]
      })
      get('exercise').querySelectorAll('button').forEach((b,j)=>b.style.borderBottom='3px solid '+choices[j][1])
    }
    if(i===4){
      get('exercise').innerHTML='<button id="adopt">Open my practice show</button>'
      button('adopt').onclick=()=>{pause();adopt(show)}
    }
    if(i>0&&i<4)seek(i===2?0:1)
    else draw()
    button('next').focus({preventScroll:true})
  }
  button('prev').onclick=()=>step(index-1)
  button('next').onclick=()=>index===4?close():step(index+1)
  const hide=()=>{if(document.hidden)pause()}
  document.addEventListener('visibilitychange',hide)
  step(0)
  return ()=>{done=true;document.removeEventListener('visibilitychange',hide);pause();music.dispose()}
}
