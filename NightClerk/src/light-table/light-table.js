import {mountComparisonExhibit} from '../comparison/comparison.js';
import {ORDERS} from '../core.js';
import {getExhibit, mountExhibit} from '../exhibits/exhibit.js';
import {mountWitness} from '../witness/witness.js';
import {alternateHistories, decidingReading} from './histories.js';

function node(tag,css,text) {
  const element = document.createElement(tag);
  element.className = css;
  if (text !== undefined) element.textContent = text;
  return element;
}

function recordCard(slip,id,label,alternate) {
  const reading = slip.checks.find(check=>check.id===id);
  const card = node('div','lt-card'+(alternate?' lt-alternate':''));
  const receipt = id === 'health' ? getExhibit(slip,id)?.handoff : null;
  const text = receipt && reading.result.endsWith(receipt)
    ? reading.result.slice(0,-receipt.length).trimEnd() : reading.result;
  card.append(node('span','lt-tag',label),node('strong','lt-value',reading.value),node('p','lt-return',text));
  const paper = document.createElement('details');
  paper.className = 'lt-paper';
  const summary = node('summary','',alternate?'Inspect alternate paper':'Inspect signed paper');
  const content = node('div','lt-source');
  paper.append(summary,content);
  if (slip.extraDuty) mountComparisonExhibit(content,slip,id);
  else if (id === 'outpost') mountWitness(content,slip);
  else mountExhibit(content,slip,id);
  if (content.childElementCount) card.append(paper);
  return card;
}

/** @param {HTMLElement} container @param {import('../types.js').Slip} slip */
export function mountLightTable(container, slip) {
  const histories = alternateHistories(slip);
  container.replaceChildren();
  if (histories.length !== 2) return;
  const panel = document.createElement('details');
  panel.className = 'nc-light-table';
  panel.innerHTML = `<summary>Dawn light table</summary><div class="lt-body">
    <p class="lt-intro">Keep the hut trace from this shift. Swap in a hypothetical set of station records and decide what you would sign.</p>
    <div class="lt-selectors">
      <label>Hypothetical records <select class="lt-history"><option value="0">Set A</option><option value="1">Set B</option></select></label>
      <label>Evidence to compare <select class="lt-instrument"></select></label>
    </div>
    <div class="lt-cards"></div>
    <form class="lt-form"><fieldset><legend>Your call for this set</legend><div class="lt-choices"></div></fieldset>
      <button class="lt-check" type="submit" disabled>Check this call</button>
    </form>
    <div class="lt-result" tabindex="-1" hidden></div>
  </div>`;
  container.append(panel);
  const historySelect = /** @type {HTMLSelectElement} */ (panel.querySelector('.lt-history'));
  const instrument = /** @type {HTMLSelectElement} */ (panel.querySelector('.lt-instrument'));
  const cards = panel.querySelector('.lt-cards');
  const form = panel.querySelector('form');
  const choices = form.querySelector('.lt-choices');
  const submit = form.querySelector('button');
  const result = /** @type {HTMLElement} */ (panel.querySelector('.lt-result'));
  const answers = [null,null];
  for (const reading of slip.checks) instrument.append(new Option(reading.label,reading.id));
  for (const order of ORDERS) {
    const label = node('label','lt-choice');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'light-table-call';
    radio.value = order.id;
    label.append(radio,node('span','',order.label));
    choices.append(label);
  }
  function showRecords() {
    const index = Number(historySelect.value);
    cards.replaceChildren(recordCard(slip,instrument.value,'Signed shift',false),
      recordCard(histories[index],instrument.value,'Hypothetical '+(index?'B':'A'),true));
  }
  function showAnswer(focus=false) {
    const index = Number(historySelect.value);
    const answer = answers[index];
    result.hidden = answer === null;
    form.hidden = answer !== null;
    if (answer === null) {result.replaceChildren();return;}
    const alternate = histories[index];
    const signed = ORDERS.find(order=>order.id===answer);
    const expected = ORDERS.find(order=>order.id===alternate.expected);
    const lead = decidingReading(alternate);
    const previous = slip.checks.find(reading=>reading.id===lead.id);
    const agreed = signed.id === expected.id;
    result.replaceChildren(
      node('strong','lt-result-label',agreed?'Your call fits the evidence.':'The standing orders give a different call.'),
      node('div','lt-call-pair','Your call · '+signed.label+' / Standing order · '+expected.label),
      node('div','lt-clue',lead.label+' changed from “'+previous.value+'” to “'+lead.value+'”.'),
      node('p','lt-reason',alternate.decisive));
    const compare = node('button','lt-jump','Inspect the deciding record');
    compare.type = 'button';
    compare.addEventListener('click',()=>{
      instrument.value=lead.id;
      showRecords();
      instrument.focus();
    });
    result.append(compare);
    if (focus) result.focus();
  }
  form.addEventListener('change',()=>{submit.disabled=false;});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const selected = new FormData(form).get('light-table-call');
    if (!ORDERS.some(order=>order.id===selected)) return;
    answers[Number(historySelect.value)] = selected;
    showAnswer(true);
  });
  historySelect.addEventListener('change',()=>{
    form.reset();
    submit.disabled = true;
    instrument.selectedIndex = 0;
    showRecords();
    showAnswer();
  });
  instrument.addEventListener('change',showRecords);
  showRecords();
}
