import {mountWitnessHistory} from '../history/witnesses.js';
import {mountHistory} from '../history/history.js';
import {ORDERS} from '../core.js';
import {icon} from '../desk/icons.js';
import {mountArchive} from './archive/archive.js';
import {routes, routeDiagram} from './routes.js';
import {exercises, leadingEdge, plotRange, rightsSource, signedMs, technicalSource, timingFeedback, timingSource, wavePath, xAt} from './timing.js';

const chapters = [
  {id:'orders', name:'Orders'},
  {id:'paths', name:'Signal paths'},
  {id:'clock', name:'Clock practice'}
];

function standingOrders() {
  return `<h3>Standing orders</h3>
    <p>Your job is to decide who needs to know before dawn. Open any follow-up check before signing the slip.</p>
    <dl class="fg-orders">${ORDERS.map(order=>`<div><dt>${icon(order.id,20)} ${order.label}</dt><dd>${order.rule}</dd></div>`).join('')}</dl>
    <p class="fg-footnote">The night docket keeps signed slips. At dawn the day crew opens all five findings.</p>
    <p><a href="./commission/index.html">Open the commissioning bench</a> to test the instruments with a known input.</p>`;
}

function signalPaths(panel) {
  panel.innerHTML = `<h3>Follow the signal</h3><p>Select a path to see where the record comes from.</p>
    <div class="fg-switches" role="group" aria-label="Signal path">${routes.map(r=>'<button type="button" data-path="'+r.id+'">'+r.label+'</button>').join('')}</div>
    <div class="fg-route-view"></div><p class="fg-route-note" role="status"></p>`;
  const buttons = panel.querySelectorAll('[data-path]');
  function select(path) {
    const route = routes.find(r => r.id === path);
    buttons.forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.path === path)));
    panel.querySelector('.fg-route-view').innerHTML = routeDiagram(path);
    panel.querySelector('.fg-route-note').textContent = route.note;
  }
  buttons.forEach(b=>b.addEventListener('click',()=>select(b.dataset.path)));
  select(routes[0].id);
  mountWitnessHistory(panel);
  mountHistory(panel);
}

function clockDiagram() {
  const grid = [];
  for(let t=Number(plotRange.min);t<=plotRange.max;t+=4) {
    const x = xAt(t).toFixed(2);
    grid.push('<path class="'+(t===0?'fg-zero':'fg-guide-grid')+'" d="M'+x+' 24v96"/>');
    if(t % 8 === 0 && t > plotRange.min && t < plotRange.max) {
      grid.push('<text class="fg-axis" x="'+x+'" y="133">'+(t>0?'+':'')+t+'</text>');
    }
  }
  return `<svg viewBox="0 0 560 144" aria-hidden="true" class="fg-scope">
    ${grid.join('')}
    <text x="12" y="20" class="fg-trace-caption">REFERENCE</text>
    <text x="12" y="80" class="fg-trace-caption">COMPARISON</text>
    <path class="fg-a" d="${wavePath(44,0)}"/>
    <path class="fg-b"/>
    <text x="548" y="133" class="fg-unit">ms</text>
    </svg>`;
}

function clockPractice(panel) {
  panel.innerHTML = `<h3>Align the clocks</h3>
    <p>Move the comparison strip until the two bursts begin together. The first rising edge marks the second. Each practice strip carries a fictional timing offset.</p>
    <div class="fg-clock-plate">${clockDiagram()}</div>
    <p class="fg-edges"></p>
    <div class="fg-adjust"><label for="fg-shift">Shift comparison strip</label><output for="fg-shift"></output>
      <input id="fg-shift" type="range" min="-12" max="12" step="1" value="0" aria-describedby="fg-adjust-help"/>
    </div>
    <p id="fg-adjust-help" class="fg-help">Slide left for earlier, right for later. Arrow keys move 1 ms.</p>
    <div class="fg-test-actions"><button type="button" class="fg-check">Compare edges</button>
    <button type="button" class="fg-next" hidden>Next practice trace</button></div>
    <p class="fg-answer" role="status"></p>
    <details class="fg-sources"><summary>About the time mark</summary>
      <p>At the WWV transmitter an ordinary seconds mark is a 1,000 Hz tone lasting 5 ms. Ten milliseconds of silence precede it and 25 ms follow it. Its five cycles give you a repeatable edge to line up. This exercise draws the burst locally.</p>
      <p><a href="${timingSource}" target="_blank" rel="noopener noreferrer">NIST broadcast specification</a> · <a href="${technicalSource}" target="_blank" rel="noopener noreferrer">NIST SP 250-67, figure 2.6</a></p>
      <p>Original diagram using timing values from the U.S. National Institute of Standards and Technology. <a href="${rightsSource}" target="_blank" rel="noopener noreferrer">NIST reuse policy</a></p>
      <div class="fg-archive-slot"></div>
    </details>`;
  mountArchive(panel.querySelector('.fg-archive-slot'));
  const shift = /** @type {HTMLInputElement} */ (panel.querySelector('#fg-shift'));
  const check = panel.querySelector('.fg-check');
  const next = panel.querySelector('.fg-next');
  const answer = panel.querySelector('.fg-answer');
  let exercise = 0;
  function draw() {
    const edge = leadingEdge(exercises[exercise], shift.valueAsNumber);
    panel.querySelector('.fg-b').setAttribute('d', wavePath(100,edge));
    panel.querySelector('output').textContent = signedMs(shift.valueAsNumber);
    shift.setAttribute('aria-valuetext', signedMs(shift.valueAsNumber) + ' of correction');
    panel.querySelector('.fg-edges').textContent = 'Reference edge 0 ms · Comparison edge '+signedMs(edge);
    next.hidden = true;
    answer.textContent = '';
  }
  shift.addEventListener('input',draw);
  check.addEventListener('click',()=>{
    answer.textContent = timingFeedback(exercises[exercise],shift.valueAsNumber);
    next.hidden = leadingEdge(exercises[exercise],shift.valueAsNumber)!==0;
  });
  next.addEventListener('click',()=>{
    exercise=(exercise+1)%exercises.length;
    shift.value='0';
    draw();
    shift.focus();
    answer.textContent='Fresh practice trace. Compare its leading edge with the reference.';
  });
  draw();
}

/** Mount a pocket handbook without reading an active shift or its slips.
 * @param {HTMLElement} container
 */
export function mountFieldGuide(container) {
  container.innerHTML = `<div class="fg-book">
    <h2 id="book-title">Field manual</h2>
    <div class="fg-tabs" role="tablist" aria-label="Manual chapters">${chapters.map(c=>
      '<button type="button" id="fg-tab-'+c.id+'" role="tab" aria-controls="fg-panel-'+c.id+'">'+c.name+'</button>').join('')}</div>
    ${chapters.map(c=>'<section role="tabpanel" tabindex="0" class="fg-panel" id="fg-panel-'+c.id+'" aria-labelledby="fg-tab-'+c.id+'"></section>').join('')}
  </div>`;
  const buttons = /** @type {NodeListOf<HTMLButtonElement>} */ (container.querySelectorAll('[role=tab]'));
  const sections = /** @type {NodeListOf<HTMLElement>} */ (container.querySelectorAll('[role=tabpanel]'));
  sections[0].innerHTML = standingOrders();
  signalPaths(sections[1]);
  clockPractice(sections[2]);
  function select(index, focus) {
    buttons.forEach((button,i)=>{
      button.setAttribute('aria-selected', String(i===index));
      button.tabIndex = i===index ? 0 : -1;
      sections[i].hidden = i!==index;
    });
    if(focus) buttons[index].focus();
  }
  buttons.forEach((button,i)=>{
    button.addEventListener('click',()=>select(i,false));
    button.addEventListener('keydown',event=>{
      const keys={'ArrowRight':(i+1)%buttons.length,'ArrowLeft':(i+buttons.length-1)%buttons.length,'Home':0,'End':buttons.length-1};
      if(!Object.hasOwn(keys,event.key)) return;
      event.preventDefault();
      select(keys[event.key],true);
    });
  });
  select(0,false);
}
