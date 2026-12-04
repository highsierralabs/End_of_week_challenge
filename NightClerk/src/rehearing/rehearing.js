import {mountComparisonExhibit} from '../comparison/comparison.js';
import {ORDERS} from '../core.js';
import {rehearingsFor} from './records.js';

function text(tag,css,value) {
  const el=document.createElement(tag);
  el.className=css;
  el.textContent=value;
  return el;
}

function card(slip,id,label,alternate) {
  const reading=slip.checks.find(check=>check.id===id);
  const panel=document.createElement('div');
  panel.className='lt-card'+(alternate?' lt-alternate':'');
  const exhibit=document.createElement('div');
  mountComparisonExhibit(exhibit,slip,id);
  panel.append(text('span','lt-tag',label),text('strong','lt-value',reading.value),
    text('p','lt-return',reading.result),exhibit);
  return panel;
}

function fill(body,slip,experiment) {
  body.innerHTML=`<p class="lt-intro">Keep the hut strip you signed. Compare two hypothetical sets of instrument returns and decide what you would call on each.</p>
    <p class="rh-setup"></p>
    <div class="lt-selectors"><label>Hypothetical set<select class="rh-set">
      <option value="0">Set A</option><option value="1">Set B</option></select></label>
      <label>Evidence to compare<select class="rh-paper"></select></label></div>
    <p class="rh-changes"></p>
    <div class="lt-cards"></div>
    <form class="lt-form"><fieldset><legend>Your call for this set</legend><div class="lt-choices"></div></fieldset>
      <button type="submit" class="lt-check" disabled>Check this call</button></form>
    <div class="lt-result" tabindex="-1" hidden></div>`;
  body.querySelector('.rh-setup').textContent=experiment.setup;
  const select=body.querySelector('.rh-set');
  const paper=body.querySelector('.rh-paper');
  const cards=body.querySelector('.lt-cards');
  const form=body.querySelector('form');
  const submit=form.querySelector('button');
  const response=body.querySelector('.lt-result');
  const answers=[null,null];
  for (const check of slip.checks) paper.append(new Option(check.label,check.id));
  paper.value=experiment.paper;
  for (const order of ORDERS) {
    const label=text('label','lt-choice','');
    const radio=document.createElement('input');
    radio.type='radio'; radio.name='rehearing-call'; radio.value=order.id;
    label.append(radio,text('span','',order.label));
    form.querySelector('.lt-choices').append(label);
  }
  const alternate=()=>experiment.sets[Number(select.value)];
  function showPaper() {
    const hypo=alternate();
    const signed=card(slip,paper.value,'Signed record',false);
    const other=card(hypo,paper.value,'Hypothetical '+(select.value==='0'?'A':'B'),true);
    const cells=signed.querySelectorAll('tbody :is(th,td)');
    other.querySelectorAll('tbody :is(th,td)').forEach((cell,i)=>{
      if (cell.textContent!==cells[i]?.textContent) cell.classList.add('rh-difference');
    });
    cards.replaceChildren(signed,other);
    body.querySelector('.rh-changes').textContent='Receipts changed from your shift: '+
      slip.checks.filter(check=>hypo.changed.includes(check.id)).map(check=>check.label).join(', ')+'.';
  }
  function showAnswer(focus) {
    const chosen=answers[Number(select.value)];
    response.hidden=!chosen;
    form.hidden=Boolean(chosen);
    if (!chosen) { form.reset(); submit.disabled=true; response.replaceChildren(); return; }
    const hypo=alternate();
    const order=ORDERS.find(item=>item.id===hypo.expected);
    const signed=ORDERS.find(item=>item.id===chosen);
    response.replaceChildren(text('strong','lt-result-label',chosen===hypo.expected?'Your call fits this set.':'The standing orders give a different call.'),
      text('p','lt-call-pair','Your call · '+signed.label+' / Standing order · '+order.label),
      text('p','lt-reason',hypo.decisive));
    if (focus) response.focus();
  }
  select.addEventListener('change',()=>{paper.value=experiment.paper;showPaper();showAnswer(false);});
  paper.addEventListener('change',showPaper);
  form.addEventListener('change',()=>{submit.disabled=false;});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const radio=form.querySelector('input:checked');
    if (!radio) return;
    answers[Number(select.value)]=radio.value;
    showAnswer(true);
  });
  showPaper();
}

/** The caller mounts this only on a completed measurement shift's full slip. */
export function mountRehearing(container,slip) {
  container.replaceChildren();
  if (!slip?.comparison) return;
  const panel=document.createElement('details');
  panel.className='nc-light-table nc-rehearing';
  const body=document.createElement('div');
  body.className='lt-body';
  panel.append(text('summary','','Dawn light table'),body);
  container.append(panel);
  function open() {
    if (!panel.open) return;
    panel.removeEventListener('toggle',open);
    const experiment=rehearingsFor(slip);
    if (experiment) fill(body,slip,experiment);
  }
  panel.addEventListener('toggle',open);
}
