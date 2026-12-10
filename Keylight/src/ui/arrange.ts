import {laneNames,type Show,type Clip} from '../contracts.ts'
import {phrase,repeat,split,type Edit} from '../editor/phrases.ts'
import {button,field,get} from './icons.ts'
export function arrange(s:Show,c:Clip|undefined,beat:number,apply:(edit:Extract<Edit,{ok:true}>)=>void){
  const marker=Math.floor(beat)
  const from=c?Math.floor(c.start/4):0
  const count=c?Math.ceil((c.start+c.length)/4)-from:1
  const to=from+count*2<=s.bars?from+count:Math.max(0,from-count)
  const repeatEdit=repeat(s,c?.id??-1)
  const part=(n:number)=>n===1?'1 clip':n+' clips'
  const bars=Array.from({length:s.bars},(_,i)=>'<option>'+(i+1)+'</option>').join('')
  get('body').innerHTML=`
    ${c?`<h3>${laneNames[c.lane]} · ${c.pattern} · Beats ${c.start+1}–${c.start+c.length}</h3>
      <div class="cutRow">
        <label>Split before beat<input type="number" id="cut" min="${c.start+2}" max="${c.start+c.length}" step="1" value="${c.length===1?'':Math.min(c.start+c.length,Math.max(c.start+2,marker+1))}" ${c.length===1?'disabled':''}></label>
        <button id="split" ${c.length===1?'disabled':''}>Split clip</button>
      </div>
      <button id="fill" ${repeatEdit.ok?'':'disabled'}>${repeatEdit.ok?'Repeat into gap · add '+part(repeatEdit.count):'No room to repeat this clip'}</button>
      <p class="small">Each new clip restarts its pattern and fades. Repeat stops at the next clip or the end of the show.</p>`:''}
    <h3>Copy a phrase</h3>
    <div class="phraseRow">
      <label>First bar<select id="fromBar">${bars}</select></label>
      <label>Bars to copy<select id="howMany">${bars}</select></label>
      <label>Paste at bar<select id="toBar">${bars}</select></label>
    </div>
    <label>Lanes<select id="copyLane"><option value="-1">All lanes</option>${laneNames.map((v,i)=>`<option value="${i}">${v}</option>`).join('')}</select></label>
    <div class="overview" aria-hidden="true"></div>
    <p id="verdict" role="status"></p>
    <button class="primary" id="copyBars">Copy phrase</button>`
  if(c){
    const cut=field('cut')
    cut.oninput=()=>button('split').disabled=!cut.value||!cut.validity.valid
    button('split').onclick=()=>{
      const result=split(s,c.id,Number(cut.value)-1)
      if(result.ok)apply(result)
    }
    button('fill').onclick=()=>{if(repeatEdit.ok)apply(repeatEdit)}
  }
  field('fromBar').value=String(from+1)
  field('howMany').value=String(count)
  field('toBar').value=String(to+1)
  field('copyLane').value=String(c?.lane??-1)
  const result=()=>phrase(s,Number(field('fromBar').value)-1,Number(field('howMany').value),Number(field('toBar').value)-1,Number(field('copyLane').value))
  function preview(){
    const edit=result()
    get('verdict').textContent=edit.ok?'Adds '+part(edit.count)+' without replacing anything.':edit.reason
    button('copyBars').disabled=!edit.ok
    const target=get('body').querySelector<HTMLElement>('.overview')!
    target.style.backgroundSize=100/s.bars+'% 100%'
    target.innerHTML=(edit.ok?edit.show.clips:s.clips).map((v,i)=>`<span class="${i>=s.clips.length?'proposed':''}" style="left:${v.start*25/s.bars}%;top:${v.lane*18+3}px;width:${v.length*25/s.bars}%;background:linear-gradient(115deg,${v.color},${v.endColor})"></span>`).join('')
  }
  for(const id of ['fromBar','howMany','toBar','copyLane'])field(id).onchange=preview
  button('copyBars').onclick=()=>{const edit=result();if(edit.ok)apply(edit)}
  preview()
}
