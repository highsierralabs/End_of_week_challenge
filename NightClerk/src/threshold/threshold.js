import {thresholdSpans} from './spans.js';

function milliseconds(n) {
  return (n>0 && n<.001 ? '<0.001' : String(Number(n.toFixed(3))))+' ms';
}

function populate(panel,compare,slip,plots,jump) {
  const body=document.createElement('div');
  body.className='nt-body';
  body.innerHTML=`<p>Count connected spans at or above a level across the whole strip. Between samples, the crossing follows the straight trace. A plateau on the level counts once. A single touch has zero duration.</p>
    <div class="nt-settings"><label>Measured channel <select></select></label>
      <label>Level (0–1) <input class="nt-level" type="number" min="0" max="1" step="any" inputmode="decimal" value="0.5"></label></div>
    <label class="nt-show"><input type="checkbox" checked> Show level on the plot</label>
    <div class="nt-result" role="status" aria-atomic="true"><strong></strong>
      <dl><div><dt>Entry</dt><dd></dd></div><div><dt>Exit</dt><dd></dd></div><div><dt>Duration</dt><dd></dd></div></dl></div>
    <div class="nt-navigation"><label>Choose span <input class="nt-span" type="range" min="1" max="1" value="1" step="1"></label>
      <button type="button">Inspect midpoint</button></div>
    <p class="nt-note"></p>`;
  panel.append(body);
  const channel=body.querySelector('select');
  slip.channels.forEach((ch,i)=>channel.append(new Option(String.fromCharCode(65+i)+' · '+ch.label,String(i))));
  const level=/** @type {HTMLInputElement} */ (body.querySelector('.nt-level'));
  const show=/** @type {HTMLInputElement} */ (body.querySelector('[type=checkbox]'));
  const select=/** @type {HTMLInputElement} */ (body.querySelector('.nt-span'));
  const inspect=body.querySelector('button');
  const result=body.querySelector('.nt-result');
  const fields=result.querySelectorAll('dd');
  const line=document.createElementNS('http://www.w3.org/2000/svg','line');
  line.setAttribute('class','nt-rule');
  line.setAttribute('x1','0');
  line.setAttribute('x2','1000');
  let spans=[];
  let valid=true;
  function visibleLevel() {
    return valid && compare.open && panel.open && show.checked ? {channel:channel.selectedIndex,level:level.valueAsNumber} : null;
  }
  function drawRule() {
    if (!visibleLevel()) {line.remove();return;}
    const y=String((1-level.valueAsNumber)*100);
    line.setAttribute('y1',y);
    line.setAttribute('y2',y);
    plots[channel.selectedIndex].querySelector('svg').append(line);
  }
  function selected() {return spans[select.valueAsNumber-1];}
  function read() {
    const span=selected();
    const count=spans.length;
    const title=!valid ? 'Enter a level from 0 to 1.' : count ?
      'Span '+select.value+' of '+count : slip.channels[channel.selectedIndex].samples.length ?
        'No spans at or above this level.' : 'No recorded samples on this channel.';
    result.querySelector('strong').textContent=title;
    select.setAttribute('aria-valuetext',title);
    result.querySelector('dl').hidden=!span;
    inspect.disabled=!span;
    if (span) {
      [span.entry,span.exit,span.exit-span.entry].forEach((ms,i)=>fields[i].textContent=milliseconds(ms));
    }
    const lone=slip.channels[channel.selectedIndex].samples.length===1;
    body.querySelector('.nt-note').textContent=(lone?'A lone sample supplies one measured instant at 0 ms. ':'')+
      'Times are rounded to 0.001 ms. Inspect midpoint moves the cursor to its nearest step. '+
      'The level uses unrounded samples. Cursor readings marked ≈ are rounded to 0.001. Read traces as text includes the original samples (CSV).';
  }
  function measure() {
    const v=level.valueAsNumber;
    valid=Number.isFinite(v) && v>=0 && v<=1;
    level.setAttribute('aria-invalid',String(!valid));
    spans=valid ? thresholdSpans(slip.channels[channel.selectedIndex].samples,slip.durationMs,v) : [];
    select.max=String(Math.max(1,spans.length));
    select.value='1';
    select.disabled=spans.length<2;
    read();
    drawRule();
  }
  channel.addEventListener('change',measure);
  level.addEventListener('input',measure);
  select.addEventListener('input',read);
  show.addEventListener('change',drawRule);
  inspect.addEventListener('click',()=>{
    const span=selected();
    if (span) jump(span.entry+(span.exit-span.entry)/2);
  });
  compare.addEventListener('toggle',drawRule);
  panel.addEventListener('toggle',drawRule);
  measure();
  return visibleLevel;
}

/** Adds only the native disclosure until a visitor asks for a level measurement. */
export function mountThreshold(compare,slip,plots,jump) {
  const panel=document.createElement('details');
  panel.className='nc-threshold';
  const summary=document.createElement('summary');
  summary.textContent='Measure threshold spans';
  panel.append(summary);
  compare.append(panel);
  let visibleLevel=()=>null;
  function open() {
    if (!panel.open || !compare.open) return;
    panel.removeEventListener('toggle',open);
    compare.removeEventListener('toggle',open);
    visibleLevel=populate(panel,compare,slip,plots,jump);
  }
  panel.addEventListener('toggle',open);
  compare.addEventListener('toggle',open);
  return ()=>visibleLevel();
}
