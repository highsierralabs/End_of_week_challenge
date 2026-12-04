import {html} from '../desk/format.js';

export const NOTE_LIMIT = 280;
const CHECK_IDS = ['outpost', 'clock', 'service', 'health'];
const SLOTS = 5;
let instance = 0;

/**
 * Older shifts have no margin array. When the caller supplies the reading
 * history, a citation must also have been opened on that particular slip.
 */
export function isValidMargins(value, opened = undefined) {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length !== SLOTS) return false;
  if (opened !== undefined && (!Array.isArray(opened) || opened.length !== SLOTS)) return false;
  for (let index=0; index<SLOTS; index++) {
    const margin = value[index];
    if (!margin || typeof margin.note !== 'string' || margin.note.length>NOTE_LIMIT
        || !Array.isArray(margin.cited) || margin.cited.length>CHECK_IDS.length) return false;
    if (opened !== undefined && !Array.isArray(opened[index])) return false;
    const unique = new Set();
    for (const id of margin.cited) {
      if (!CHECK_IDS.includes(id) || unique.has(id)) return false;
      if (opened !== undefined && !opened[index].includes(id)) return false;
      unique.add(id);
    }
  }
  return true;
}

export function boundedNote(text) {
  if (text.length <= NOTE_LIMIT) return text;
  let end = NOTE_LIMIT;
  const last = text.charCodeAt(end-1);
  const next = text.charCodeAt(end);
  if (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end--;
  return text.slice(0,end);
}

export function appendProbe(note,reading) {
  const separator=note && !note.endsWith('\n')?'\n':'';
  const combined=note+separator+reading;
  return combined.length<=NOTE_LIMIT ? combined : null;
}

/** @typedef {{ note: string, cited: string[] }} Margin */
/** @typedef {import('../types.js').Shift & {margins?: Margin[]}} AnnotatedShift */

function hasSlot(shift,index) {
  return Number.isInteger(index) && index>=0 && index<SLOTS && shift?.opened?.[index] && Array.isArray(shift.calls);
}

/** @param {AnnotatedShift} shift @param {number} index @param {import('../types.js').Slip} slip */
export function marginSummary(shift,index,slip,{review=false}={}) {
  if (!hasSlot(shift,index) || index>=shift.calls.length || !shift.margins) return '';
  if (!isValidMargins(shift.margins,shift.opened)) return '';
  const {note,cited} = shift.margins[index];
  const attached = slip.checks.filter(reading=>cited.includes(reading.id));
  if (!note.trim() && !attached.length) return '';
  const noteMarkup = note.trim() ? '<p class="nc-margin-quote" style="white-space:pre-wrap;overflow-wrap:anywhere">'+html(note)+'</p>' : '';
  const sources = attached.map(r=>review
    ? '<li><button type="button" class="text-button nc-citation" data-paper="'+html(r.id)+'">Open '+html(r.label)+'</button><span>'+html(r.value)+'</span></li>'
    : '<li><strong>'+html(r.label)+'</strong> · '+html(r.value)+'</li>').join('');
  return '<section class="nc-margin-signed" aria-label="Signed clerk’s margin"><h3 class="finding-head">Clerk’s margin</h3>'
    +noteMarkup+(sources?'<ul class="nc-margin-cites" aria-label="Cited readings">'+sources+'</ul>':'')+'</section>';
}

/** Follow a citation inside this signed review. The archived drawers only
 * render original evidence, and never subscribe to the active desk's saves. */
export function bindSignedCitations(dialog) {
  const back=document.createElement('button');
  back.type='button';
  back.className='text-button nc-citation-return';
  back.textContent='Return to citation';
  let origin;
  back.addEventListener('click',()=>origin.focus());
  for(const citation of dialog.querySelectorAll('button.nc-citation')) {
    const paper=dialog.querySelector('.follow details.reading[data-id="'+CSS.escape(citation.dataset.paper)+'"]');
    citation.addEventListener('click',()=>{
      origin=citation;
      paper.open=true;
      paper.append(back);
      const heading=paper.querySelector('summary');
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
    });
  }
}

function node(tag,className,text = '') {
  const el=document.createElement(tag);
  el.className=className;
  el.textContent=text;
  return el;
}

/**
 * Draft edits use the parent desk's normal save callback. Only the currently
 * unsigned slip may write. A review of a signed slip has no editing controls.
 * @param {HTMLElement} container
 * @param {import('../types.js').Slip} slip
 * @param {AnnotatedShift} shift
 * @param {number} index
 * @param {() => void} onChange
 * @param {() => string} [readProbe]
 */
export function mountMargin(container,slip,shift,index,onChange,readProbe) {
  if (!hasSlot(shift,index) || index!==shift.calls.length) {
    container.innerHTML = marginSummary(shift,index,slip);
    return {release() {}, refresh() {}};
  }
  const events = new AbortController();
  const options = {signal:events.signal};
  const current = () => shift.margins?.[index] || {note:'',cited:[]};
  const editable = () => !events.signal.aborted && index===shift.calls.length;
  const detail = node('details','nc-margin');
  const summary = node('summary','nc-margin-title');
  const status = node('small','nc-margin-status');
  summary.append(node('span','','Clerk’s margin'),status);
  const form = node('div','nc-margin-body');
  const label = node('label','nc-margin-label','Reason for this call');
  const textarea = /** @type {HTMLTextAreaElement} */(node('textarea','nc-margin-text'));
  textarea.rows=3;
  textarea.maxLength=NOTE_LIMIT;
  textarea.value=current().note;
  const count = node('span','nc-margin-count');
  count.id='nc-margin-count-'+(++instance);
  textarea.setAttribute('aria-describedby',count.id);
  label.append(textarea);
  const group = node('fieldset','nc-margin-options');
  const legend = node('legend','','Cite an opened reading');
  const list = node('div','nc-margin-options-list');
  group.append(legend,list);
  form.append(label,count);
  const feedback=node('span','nc-margin-feedback');
  if(readProbe) {
    const line=node('div','nc-margin-probe');
    const add=/** @type {HTMLButtonElement} */ (node('button','log-button','Add probe reading'));
    add.type='button';
    feedback.setAttribute('role','status');
    line.append(add,feedback);
    form.append(line);
    add.addEventListener('click',()=>{
      if(!editable()) return;
      const note=appendProbe(textarea.value,readProbe());
      if(note===null) {
        feedback.textContent='The full reading exceeds the character limit. Shorten the note to add it.';
        return;
      }
      textarea.value=note;
      update(note,current().cited);
      feedback.textContent='Probe reading added.';
    },options);
  }
  form.append(group,node('p','nc-margin-footer','Your call seals this note and its citations.'));
  detail.append(summary,form);
  container.replaceChildren(detail);
  detail.open=Boolean(current().note || current().cited.length);

  function refreshStatus() {
    const {note,cited} = current();
    count.textContent=(NOTE_LIMIT-note.length)+' characters left';
    status.textContent = !note && !cited.length ? 'Optional' : cited.length ? 'Draft · '+cited.length+' cited' : 'Draft';
  }
  function update(note,cited) {
    if (!editable()) return;
    const previous=current();
    if (note===previous.note && previous.cited.length===cited.length
        && previous.cited.every((id,i)=>id===cited[i])) return;
    shift.margins ??= Array.from({length:SLOTS},()=>({note:'',cited:[]}));
    shift.margins[index]={note,cited};
    refreshStatus();
    onChange();
  }
  textarea.addEventListener('input',()=>{
    if (!editable()) return;
    // A rotation can leave an active WebKit editor outside the visible area.
    // Allow free scrolling and recover only when the clerk actually types.
    if (document.activeElement===textarea) {
      const box=textarea.getBoundingClientRect(),view=window.visualViewport;
      const top=view?.offsetTop??0, bottom=top+(view?.height??window.innerHeight);
      if (box.bottom<=top || box.top>=bottom) textarea.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    feedback.textContent='';
    const text=boundedNote(textarea.value);
    if (text!==textarea.value) textarea.value=text;
    update(text,current().cited);
  },options);

  // Append only newly eligible controls, so a reading notification preserves
  // a clerk's typing cursor and keyboard focus on any other citation.
  const issued = new Set();
  function refreshReadings() {
    if (!editable()) return;
    const eligible=slip.checks.filter(r=>CHECK_IDS.includes(r.id) && shift.opened[index].includes(r.id));
    if (!eligible.length) {
      if (!list.firstChild) list.append(node('p','nc-margin-empty','Open a follow-up check to attach its result.'));
      return;
    }
    list.querySelector('.nc-margin-empty')?.remove();
    for (const reading of eligible) {
      if (issued.has(reading.id)) continue;
      issued.add(reading.id);
      const wrap=node('label','nc-margin-choice');
      const box=/** @type {HTMLInputElement} */(node('input',''));
      box.type='checkbox';
      box.value=reading.id;
      box.checked=current().cited.includes(reading.id);
      const name=node('span','',reading.label);
      name.append(node('small','',reading.value));
      wrap.append(box,name);
      list.append(wrap);
      box.addEventListener('change',()=>{
        if (!editable() || !shift.opened[index].includes(reading.id)) return;
        const selected = new Set(current().cited);
        if (box.checked) selected.add(reading.id);
        else selected.delete(reading.id);
        const cited=slip.checks.filter(r=>selected.has(r.id) && shift.opened[index].includes(r.id)).map(r=>r.id);
        update(current().note,cited);
      },options);
    }
  }

  refreshStatus();
  refreshReadings();
  document.addEventListener('nc:reading',refreshReadings,options);
  function refresh() {
    const {note,cited}=current();
    if(textarea.value!==note) textarea.value=note;
    refreshStatus();
    refreshReadings();
    for(const box of list.querySelectorAll('input')) box.checked=cited.includes(box.value);
  }
  return {release:()=>events.abort(),refresh};
}
