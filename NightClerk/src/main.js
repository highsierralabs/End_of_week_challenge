import {newerDeskUrl,showNewDesk} from './desk/revision.js';
import {selectArchived,selectedShift} from './logbook/selection.js';
import { blankShift, newSeed, ORDERS, readShift } from './core.js';
import {routeBook} from './switchboard/book.js';
import {drawSlips,replyFor} from './roster/dispatch.js';
import {mountComparisonExhibit} from './comparison/comparison.js';
import {bindCodeEntry} from './roster/code-entry.js';
import {pickFreshDuty} from './roster/fresh.js';
import {identify,codeOf,sameNight} from './roster/identity.js';
import {practiceFor,practiceFragment,readPractice,signedPracticeIndex} from './desk/practice.js';
import { mountRecorder } from './recorder.js';
import {mountListening} from './listen/listen.js';
import {bindSignedCitations,mountMargin,marginSummary} from './margins/margin.js';
import {createCoordinator} from './coordination/coordinator.js';
import {openRecovery} from './desk/recovery.js';
import { mountStation } from './station.js';
import { mountWitness } from './witness/witness.js';
import {registerPaper,witnessPaper} from './alignment/papers.js';
import {getExhibit,mountExhibit} from './exhibits/exhibit.js';
import { html, number } from './desk/format.js';
import { icon } from './desk/icons.js';
import { choices, decisionSummary, docket, evidence, slipHead, deskJumps } from './desk/desk-view.js';

import { openShelf } from './logbook/shelf.js';
import { prepareShelf, shelfMarkup, showShare, switchMarkup } from './logbook/view.js';

const app = document.querySelector('#app');
let modal = /** @type {HTMLDialogElement} */ (document.querySelector('#book'));
const announce = document.querySelector('#announcer');
let deskTools, toolsRequest, toolsAttempts=0;

function loadDeskTools() {
  if (!toolsRequest) {
    // A failed ES module URL can be memoized by the browser. A new fragment
    // identifies a fresh module load while retaining the same offline asset.
    const retryPath=document.querySelector('script[data-tools]')?.getAttribute('data-tools') || './desk/optional.js';
    const request=toolsAttempts++===0 ? import('./desk/optional.js') :
      import(new URL(retryPath,document.baseURI).href+'#retry-'+toolsAttempts);
    toolsRequest=request.then(module=>{deskTools=module;return module;},error=>{toolsRequest=null;throw error;});
  }
  return toolsRequest;
}

function withDeskTools(slot,mount) {
  if(deskTools) {mount(deskTools);return;}
  const status=document.createElement('p');
  status.setAttribute('role','status');
  slot.append(status);
  function current() {
    const owner=status.closest('dialog');
    return status.isConnected && (!owner || owner.open);
  }
  function load(retrying=false) {
    status.textContent='Loading desk tools…';
    loadDeskTools().then(tools=>{
      if(!current()) return;
      status.remove();
      mount(tools);
    },async()=>{
      if(!current()) return;
      const newer=retrying?await newerDeskUrl(state):null;
      if(!current()) return;
      if(newer) {showNewDesk(status,newer,()=>state);return;}
      status.textContent='Desk tools could not be loaded. ';
      const retry=document.createElement('button');
      retry.type='button';
      retry.className='log-button';
      retry.textContent='Retry desk tools';
      retry.addEventListener('click',()=>load(true),{once:true});
      status.append(retry);
    });
  }
  load();
}
let storage = null;
try {
  storage = window.localStorage;
} catch {
  /* The desk can operate in memory. */
}
let session=null;
try {session=window.sessionStorage;} catch { /* Durable writes still run when the tab journal is unavailable. */ }
const recovery=openRecovery(session);
let evictedActive=null;
const shelf = openShelf(storage,retireFromShelf);
function retireFromShelf(shift) {
  coordinator.forget(shift,()=>{
    if(shelf.find(shift.seed,shift.edition)) return false;
    if(sameNight(shift,state)) {evictedActive=shift;return false;}
    recovery.forget(shift);
    return true;
  });
}
const practiceRequest=readPractice(location.hash);
const requestedCode = new URL(location.href).searchParams.get('night') ?? practiceRequest?.code ?? null;
const requested = identify(requestedCode);
const saved = selectedShift(storage,shelf);
let selectionMiss=null;
const hasProgress = (shift) =>
  shift && (shift.calls.length > 0 || shift.opened.some((ids) => ids.length) || shift.margins?.some(m=>m.note || m.cited.length));
const askBeforeSwitch =
  requested && saved && !sameNight(saved,requested) &&
  (hasProgress(saved) || recovery.read(saved)) &&
  saved.calls.length < 5;
let state =
  requested && !askBeforeSwitch
    ? shelf.find(requested.seed,requested.edition) || (sameNight(saved,requested) && saved) || blankShift(requested.seed,requested.edition)
    : saved || blankShift(41207);
const coordinator=createCoordinator({
  readLatest:(seed,edition)=>{
    const archived=shelf.stored(seed,edition);
    if(archived) return archived;
    const active=readShift(storage);
    return sameNight(active,{seed,edition})?active:null;
  },
  write:(shift,activate)=>{
    const archived=shelf.keep(shift);
    const selected=readShift(storage);
    // A pending write from another posting may update its shelf entry, but
    // changing the active identity belongs to the explicit desk switch.
    const saveActive=activate || !selected || sameNight(shift,selected);
    if(archived && saveActive) {
      const marked=selectArchived(storage,shift,selected);
      selectionMiss=marked?null:codeOf(shift);
    }
    return archived;
  }
});
const initialSelection=!saved || (requested && !askBeforeSwitch && !sameNight(saved,state))
  ? await coordinator.activate(state) : null;
state=initialSelection?.shift ?? coordinator.peek(state);
// The shared revision this desk actually saw. A sibling may have written a
// different margin by the time an input, download or reload is handled.
let deskBase=JSON.parse(coordinator.recoveryBase(state));
// The tab journal belongs to a night. Reconcile it on every entry, including
// an archived night opened after the browser reloaded onto a different desk.
async function recoverDesk(local,pending=recovery.read(local)) {
  if(!pending) return null;
  function finish(result) {
    if(result.durable) recovery.acknowledge(result.shift,pending.stamp);
    else shelf.keep(result.shift,{memoryOnly:true});
    return result;
  }
  if(pending.shift.calls.length>local.calls.length ||
      (pending.marginEdited && pending.base && pending.base!==JSON.stringify(local))) {
    const restored=await coordinator.restorePrefix(local,pending.shift,pending.base);
    if(restored.status==='adopted') return finish(restored);
    local=restored.shift;
  }
  const slot=local.calls.length;
  if(slot<5) {
    local.opened[slot]=[...new Set([...local.opened[slot],...pending.shift.opened[slot]])];
    if(pending.marginEdited && pending.shift.margins?.[slot]) {
      local.margins??=Array.from({length:5},()=>({note:'',cited:[]}));
      local.margins[slot]=pending.shift.margins[slot];
    }
  }
  let result=await coordinator.draft(local,slot,{marginEdited:Boolean(pending.marginEdited)});
  if(result.status!=='adopted' && slot===pending.shift.calls.length && slot<5 && ORDERS.some(o=>o.id===pending.call)) {
    result=await coordinator.sign(result.shift,slot,pending.call);
  }
  return finish(result);
}
let slips = drawSlips(state);
let activeRecorder = null;
let marginEditor = null;

function saveStatus(durable) {
  const status=document.querySelector('#save-state');
  if(status) {
    const missing=selectionMiss===codeOf(state) && !sameNight(state,readShift(storage));
    status.textContent=durable?(missing?'Saved in logbook · reopen this night there':'Saved on this device'):'This visit only';
  }
}
let lastDraft=0;
async function store(marginEdited=false,userEdit=false) {
  const local=state;
  const index=local.calls.length;
  const request=++lastDraft;
  const stamp=userEdit?recovery.preserve(local,marginEdited,null,JSON.stringify(deskBase)):null;
  if(userEdit && document.querySelector('#save-state')) document.querySelector('#save-state').textContent='Saving…';
  const result=await coordinator.draft(local,index,{marginEdited,
    onSaved:stamp?(saved,submitted)=>recovery.acknowledge(saved,stamp,submitted):null});
  if(!result.durable) shelf.keep(result.shift,{memoryOnly:true});
  if(stamp && result.durable && result.status==='adopted') recovery.acknowledge(local,stamp);
  if(state!==local) return;
  if(result.durable && (result.status==='adopted' || request===lastDraft)) deskBase=structuredClone(result.shift);
  if(result.status==='adopted') {
    state=result.shift;
    if(modal.open) modal.close();
    render(true);
    announce.textContent='Another desk updated this shift. The latest version is open.';
  } else if(request===lastDraft) {
    if(index<5) {
      const before=local.opened[index].length;
      local.opened[index]=result.shift.opened[index];
      if(result.shift.margins) local.margins=result.shift.margins;
      coordinator.rememberDraft(local);
      marginEditor?.refresh();
      if(local.opened[index].length!==before) {
        const root=document.querySelector('.left-col .follow');
        for(const el of root?.querySelectorAll('details.reading')??[]) {
          if(!local.opened[index].includes(el.getAttribute('data-id'))) continue;
          el.setAttribute('data-seen','true');el.querySelector('.reading-state').textContent='Read';
        }
        if(root) root.querySelector('.count').textContent=local.opened[index].length+' / '+slips[index].checks.length+' read';
        document.dispatchEvent(new CustomEvent('nc:reading'));
      }
    }
    saveStatus(result.durable);
  }
  return result.durable;
}
function render(focus = false, save=true) {
  activeRecorder?.release();
  activeRecorder = null;
  marginEditor?.release();
  marginEditor=null;
  const i = state.calls.length;
  const dawn = i === slips.length;
  const time = dawn ? '06:10' : slips[i].time;
  const deskName=state.edition==='changeover'?'Juniper changeover':
    ['comparison','relief'].includes(state.edition)?'Comparison desk':'Duty station';
  app.innerHTML =
    '<header><div class="mast"><div class="frame mast-inner"><div class="brand"><span class="brand-mark">' +
    icon('ridge', 28) +
    '</span><span>Sable Ridge <b>Observatory</b></span></div><nav class="mast-actions" aria-label="Station"><button id="shelf" class="manual">' +
    icon('list', 17) +
    'Logbook</button><button id="manual" class="manual">' +
    icon('book', 17) +
    'Field manual</button></nav></div></div>' +
    '<div class="banner ' +
    (dawn ? 'dawn' : '') +
    '"><div class="landscape" id="landscape"></div><div class="frame banner-inner"><div class="hero-copy"><div class="hero-kicker"><i></i>' +
    (dawn ? 'Day crew · Handover' : 'Night operations · '+deskName) +
    '</div><h1>Night Clerk</h1><p>' +
    (dawn
      ? 'First light at Sable Ridge. The day crew has your log.'
      : 'Read the traces. Make the call. Keep the night log.') +
    '</p></div></div></div>' +
    '<div class="status-bar"><div class="frame status-inner"><span class="status-live"><i></i>' +
    (dawn ? 'Shift complete' : 'Shift in progress') +
    '</span><span class="status-id">Night ' +
    codeOf(state) +
    '</span><span class="status-clock">' +
    icon('clock', 15) +
    html(time) +
    ' <b>local</b></span></div></div></header>' +
    '<main id="work" class="frame work" tabindex="-1">' +
    (dawn
      ? dawnView()
      : deskJumps() + '<div class="left-col">' +
        slipHead(slips[i], i) +
        '<div id="recorder"></div>' +
        evidence(slips[i], state.opened[i]) +
        '<div id="margin"></div></div><aside class="right-col">' +
        choices() +
        docket(slips, state) +
        '</aside>') +
    '</main>' +
    '<footer><div class="frame foot-inner"><span>' +
    icon('ridge', 16) +
    ' Sable Ridge · Fictional station</span><span id="save-state"></span></div></footer>';
  mountStation(document.querySelector('#landscape'), { dawn, time, seed: state.seed });
  document.querySelector('#manual').addEventListener('click', showManual);
  document.querySelector('#shelf').addEventListener('click', showShelf);
  if (!dawn) {
    activeRecorder = mountStrip(document.querySelector('#recorder'), slips[i]);
    mountEvidence(document.querySelector('.follow'), slips[i], activeRecorder);
    listenChecks(document.querySelector('.follow'), i);
    marginEditor=mountMargin(document.querySelector('#margin'),slips[i],state,i,()=>store(true,true),activeRecorder.readProbe);
    document.querySelectorAll('input[name="call"]').forEach((r) =>
      r.addEventListener('change', () => {
        document.querySelector('#sign').removeAttribute('disabled');
      }),
    );
    document.querySelector('#sign').addEventListener('click', async () => {
      const selected = /** @type {HTMLInputElement} */ (
        document.querySelector('input[name="call"]:checked')
      );
      if (!selected || !ORDERS.some((o) => o.id === selected.value)) return;
      await signCall(i,selected.value);
    });
    document
      .querySelectorAll('[data-review]')
      .forEach((el) =>
        el.addEventListener('click', () => review(Number(el.getAttribute('data-review')))),
      );
  } else {
    document.querySelector('#roster').addEventListener('click',showShelf);
    const reader=document.querySelector('#second-reader');
    const save=/** @type {HTMLButtonElement} */ (document.querySelector('#export'));
    save.disabled=true;
    withDeskTools(reader,tools=>{
      tools.mountSecondReader(reader,state,slips);
      save.disabled=false;
      save.addEventListener('click',()=>tools.downloadHandover(state,slips));
    });
    document.querySelector('#share').addEventListener('click', () => {
      showModal('<h2 id="book-title">Share this night</h2><div id="share-field"></div>');
      showShare(modal.querySelector('#share-field'), state);
    });
    document.querySelector('#next').addEventListener('click', () => {
      freshNight(state.edition || 'duty');
    });
    document
      .querySelectorAll('[data-review]')
      .forEach((el) =>
        el.addEventListener('click', () => review(Number(el.getAttribute('data-review')))),
      );
  }
  if(save) store();
  if (focus) /** @type {HTMLElement} */ (document.querySelector('#work-title'))?.focus();
}

async function signCall(index,call) {
  const local=state;
  document.querySelector('#sign')?.setAttribute('disabled','');
  const stamp=recovery.preserve(local,false,call,JSON.stringify(deskBase));
  const result=await coordinator.sign(local,index,call);
  if(!result.durable) shelf.keep(result.shift,{memoryOnly:true});
  if(result.durable) recovery.acknowledge(local,stamp);
  if(state!==local) return;
  state=result.shift;
  if(result.durable) deskBase=structuredClone(state);
  render(true,false);
  saveStatus(result.durable);
  announce.textContent = result.status==='adopted'?'Another desk already signed this slip. The latest shift is open.':
    'Event '+number(index)+' signed. '+(state.calls.length===5?'Dawn handover ready.':'Next event on desk.');
  return result.durable;
}
function mountStrip(container,slip) {
  const recorder=mountRecorder(container,slip,codeOf(state),(view,current)=>loadDeskTools().then(tools=>tools.saveFigure(view,current)));
  return {readProbe:recorder.readProbe,offerPaper:recorder.offerPaper,release:mountListening(recorder.transportSlot,slip,recorder)};
}
function mountEvidence(root, slip, recorder) {
  for (const item of root.querySelectorAll('details.reading')) {
    item.addEventListener('toggle', () => {
      if (!item.open || item.querySelector('.exhibit-slot')) return;
      const slot = document.createElement('div');
      slot.className = 'exhibit-slot';
      const body = item.querySelector('.reading-body');
      body.append(slot);
      if (slip.comparison || slip.extraDuty || slip.changeover) {
        mountComparisonExhibit(slot,slip,item.dataset.id);
        recorder.offerPaper(slot,registerPaper(slip.checks.find(reading=>reading.id===item.dataset.id)));
      } else if (item.dataset.id === 'outpost') {
        recorder.offerPaper(slot,witnessPaper(mountWitness(slot,slip)));
      } else {
        const exhibit = getExhibit(slip,item.dataset.id);
        const copy = body.querySelector(':scope > p');
        if (exhibit?.handoff && copy.textContent.endsWith(exhibit.handoff)) {
          copy.textContent = copy.textContent.slice(0,-exhibit.handoff.length).trimEnd();
        }
        mountExhibit(slot,slip,item.dataset.id);
      }
    });
  }
}
function listenChecks(root, index) {
  root.querySelectorAll('details.reading').forEach((el) =>
    el.addEventListener('toggle', () => {
      if (!root.isConnected || !el.open || state.opened[index].includes(el.dataset.id)) return;
      state.opened[index].push(el.dataset.id);
      document.dispatchEvent(new CustomEvent('nc:reading'));
      el.dataset.seen = 'true';
      el.querySelector('.reading-state').textContent = 'Read';
      root.querySelector('.count').textContent =
        state.opened[index].length + ' / ' + slips[index].checks.length + ' read';
      store(false,true);
    }),
  );
}
function dawnView() {
  const matches = slips.filter((s, i) => s.expected === state.calls[i]).length;
  return (
    '<section class="handover"><div class="event-kicker"><span class="tab">Daybreak</span><span class="event-time">' +
    icon('sun', 17) +
    '06:10 local</span></div><div class="dawn-head"><div><h2 id="work-title" tabindex="-1">Dawn handover</h2><p class="log-entry">Five events signed. ' +
    matches +
    ' of your calls matched the standing orders. Open a slip to compare the evidence with the day crew’s finding.</p></div><button id="next" class="sign">Start another night ' +
    icon('arrow') +
    '</button></div><div class="handover-tools"><button class="log-button" id="roster">Choose a posting</button><button class="log-button" id="export">Save handover</button><button class="log-button" id="share">Share this night</button></div><div id="second-reader"></div>' + routeBook(slips) + '<div class="dawn-list">' +
    slips
      .map((s, i) => {
        const agreed = s.expected === state.calls[i];
        const reply=replyFor(s,state.calls[i]);
        return (
          '<article><div class="paper-id">' +
          number(i) +
          '</div><div class="case-name"><span class="topline">' +
          html(s.time) +
          ' local</span><h3>' +
          html(s.title) +
          '</h3><p>' +
          html(reply.note) +
          '</p><span class="crew-byline">— ' + html(reply.author) + '</span></div><div class="review-action"><span class="verdict ' +
          (agreed ? 'agree' : 'differ') +
          '">' +
          (agreed ? 'Calls agree' : 'Review call') +
          '</span><button class="text-button" data-review="' +
          i +
          '" aria-label="Open slip ' +
          number(i) +
          ' · ' +
          html(s.title) +
          '">Open slip ' +
          icon('arrow', 15) +
          '</button></div></article>'
        );
      })
      .join('') +
    '</div></section>'
  );
}
function showModal(markup,release=()=>{}) {
  // A native close event can arrive after the next sheet has opened.
  // Give each sheet its own dialog, cleanup and keyboard return target.
  const prior=modal;
  if(prior.open) prior.close();
  const priorPractice=prior.querySelector('a[data-practice]');
  if(priorPractice && new URL(priorPractice.getAttribute('href'),document.baseURI).hash===location.hash) clearPractice();
  const opener=/** @type {HTMLElement} */ (document.activeElement);
  const sheet=/** @type {HTMLDialogElement} */ (prior.cloneNode(false));
  prior.replaceWith(sheet);
  modal=sheet;
  sheet.innerHTML='<div class="dialog-inner"><button class="close" aria-label="Close">'+
    icon('close')+'</button>'+markup+'</div>';
  sheet.querySelector('.close').addEventListener('click',()=>sheet.close());
  sheet.addEventListener('click',event=>{
    if(event.target!==sheet) return;
    const r=sheet.getBoundingClientRect();
    if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) sheet.close();
  });
  sheet.addEventListener('close',()=>{
    release();
    sheet.replaceChildren();
    if(modal===sheet && opener?.isConnected) opener.focus();
  },{once:true});
  sheet.showModal();
  sheet.scrollTop=0;
}
function afterCurrentClose(action) {
  const sheet=modal;
  sheet.addEventListener('close',()=>{if(modal===sheet) action();},{once:true});
}
function replaceNightUrl() {
  const address = new URL(location.href);
  address.searchParams.set('night', codeOf(state));
  history.replaceState(null, '', address);
}
function freshNight(edition) {
  if(edition==='duty') edition='extended';
  let next=edition==='extended'?pickFreshDuty(shelf.list(),newSeed,'extended'):newSeed();
  while(shelf.find(next,edition)) next=(next+1)>>>0;
  switchNight(next,edition);
}
function displayActive(result) {
  if(!result.durable) shelf.keep(result.shift,{memoryOnly:true});
  state=result.shift;
  deskBase=result.durable?structuredClone(state):JSON.parse(coordinator.recoveryBase(state));
  if(evictedActive && !sameNight(evictedActive,state)) {
    retireFromShelf(evictedActive);
    evictedActive=null;
  }
  if(modal.open) modal.close();
  slips = drawSlips(state);
  render(true,false);
  saveStatus(result.durable);
  replaceNightUrl();
}
async function preserveDesk(prior) {
  const saved=await coordinator.draft(prior,prior.calls.length);
  if(!saved.durable) shelf.keep(saved.shift,{memoryOnly:true});
}
async function switchNight(seed,edition='duty') {
  await preserveDesk(state);
  const target=shelf.find(seed,edition) || blankShift(seed,edition);
  const selected=await coordinator.activate(target);
  displayActive(await recoverDesk(selected.shift) || selected);
}
function showShelf() {
  const records=shelf.list();
  showModal(shelfMarkup(records,state));
  prepareShelf(modal,records,drawSlips);
  bindCodeEntry(modal,switchNight);
  const transfer=modal.querySelector('.transfer-slot');
  withDeskTools(transfer,tools=>tools.mountTransfer(transfer,state,openTransfer,shelf.list,
    ()=>({base:deskBase,shared:shelf.stored(state.seed,state.edition),pendingFor:recovery.read})));
  modal.querySelectorAll('[data-posting]').forEach(button=>button.addEventListener('click',()=>{
    const posting=button.getAttribute('data-posting');
    if(posting==='daily' || posting==='dated') {
      const code=posting==='daily'?button.getAttribute('data-code'):/** @type {HTMLSelectElement} */ (modal.querySelector('#dated-posting')).value;
      const date=identify(code);
      if(date) switchNight(date.seed,date.edition);
    } else freshNight(posting==='comparison'?'relief':posting);
  }));
  modal
    .querySelector('#share-night')
    .addEventListener('click', () => showShare(modal.querySelector('#share-field'), state));
  modal.querySelectorAll('[data-night]').forEach((button) =>
    button.addEventListener('click', () => {
      const id = identify(button.getAttribute('data-night'));
      if (id) switchNight(id.seed,id.edition);
    }),
  );
}
async function openTransfer(incoming) {
  const prior=state;
  await preserveDesk(prior);
  const onDesk=sameNight(prior,incoming);
  const target=onDesk?prior:blankShift(incoming.seed,incoming.edition);
  const restored=await recoverDesk(coordinator.peek(target));
  const result=await coordinator.importShift(onDesk?prior:(restored?.shift ?? target),incoming,{activate:true});
  if(result.status==='conflict') return false;
  displayActive(result);
  return true;
}
function showManual() {
  showModal('<div id="field-guide"><h2 id="book-title">Field manual</h2></div>');
  const guide=modal.querySelector('#field-guide');
  withDeskTools(guide,tools=>tools.mountFieldGuide(guide));
}
function crewCorrespondence(slip,call) {
  const reply=replyFor(slip,call);
  return '<section class="crew-letter"><h3 class="finding-head">From the day crew</h3><p>'+html(reply.note)+'</p><span class="crew-byline">— '+html(reply.author)+'</span></section>';
}
function review(index) {
  const slip = slips[index],
    dawn = state.calls.length === slips.length;
  const fixture=dawn?practiceFor(slip):null;
  const fragment=fixture?practiceFragment(codeOf(state),index,fixture.id):'';
  // Keep a completed, memory-only desk alive while its fixture is open.
  let recorder;
  const besideDesk=fixture && shelf.stored(state.seed,state.edition)?.calls.length!==5;
  showModal(
    '<span class="topline">Sealed event ' +
      number(index) +
      ' · ' +
      html(slip.time) +
      '</span><h2 id="book-title">' +
      html(slip.title) +
      '</h2><p>' +
      html(slip.entry) +
      '</p>' +
      (dawn
        ? decisionSummary(slip, state.calls[index]) + crewCorrespondence(slip,state.calls[index])
        : '<p class="signed-note">Signed · ' +
          ORDERS.find((o) => o.id === state.calls[index]).label +
          '. The day crew reviews this at dawn.</p>') +
      (fixture?'<p><a class="text-button" data-practice href="./commission/index.html'+html(fragment)+'"'+
        (besideDesk?' target="_blank" rel="opener"':'')+'>Practice on the bench · '+html(fixture.title)+
        (besideDesk?' (opens in another tab)':'')+'</a></p>':'') +
      marginSummary(state,index,slip,{review:true}) + '<div id="review-recorder"></div>' +
      evidence(slip, state.opened[index], true) + (dawn && !slip.changeover?'<div id="light-table"></div>':''),
    ()=>recorder?.release(),
  );
  recorder = mountStrip(modal.querySelector('#review-recorder'), slip);
  mountEvidence(modal.querySelector('.follow'),slip,recorder);
  bindSignedCitations(modal);
  if(fixture) {
    // Restore the same sealed slip on browser Back, including a cold reload.
    history.replaceState(history.state,'',fragment);
    afterCurrentClose(()=>{if(location.hash===fragment) clearPractice();});
  }
  if(dawn && !slip.changeover) {
    const table=modal.querySelector('#light-table');
    withDeskTools(table,tools=>(slip.comparison?tools.mountRehearing:tools.mountLightTable)(table,slip));
  }
  // The screen can display fresh readings here. The signed slip preserves what was read before the call.
}
function clearPractice() {
  const address=new URL(location.href);
  address.hash='';
  address.searchParams.set('night',codeOf(state));
  history.replaceState(history.state,'',address);
}
function restorePractice(context,target) {
  if(!context) return;
  const index=signedPracticeIndex(context,state,slips);
  if(index===null || !sameNight(target,state)) {clearPractice();return;}
  // Provide a real focus destination when the directly opened dialog closes.
  const opener=/** @type {HTMLButtonElement} */(document.querySelector('[data-review="'+index+'"]'));
  opener?.focus();
  review(index);
  const heading=/** @type {HTMLElement} */(modal.querySelector('#book-title'));
  heading.tabIndex=-1;
  heading.focus();
}
function askToSwitch(target,context) {
  showModal(switchMarkup(target,state));
  modal.querySelector('#open-linked').addEventListener('click',()=>switchNight(target.seed,target.edition));
  modal.querySelector('#stay').addEventListener('click',()=>modal.close());
  afterCurrentClose(()=>{replaceNightUrl();restorePractice(context,target);});
}
const pendingOnLoad=recovery.read(state);
render(false,!pendingOnLoad && !initialSelection);
if(pendingOnLoad) {
  const desk=/** @type {HTMLElement} */ (app);
  desk.inert=true;
  document.querySelector('#save-state').textContent='Recovering pending work…';
  try {
    const recovered=await recoverDesk(state,pendingOnLoad);
    state=recovered.shift;
    if(recovered.durable) deskBase=structuredClone(state);
    render(false,false);
    saveStatus(recovered.durable);
  } finally {desk.inert=false;}
} else if(initialSelection) saveStatus(initialSelection.durable);
if (askBeforeSwitch) {
  askToSwitch(requested,practiceRequest);
} else if (requestedCode !== null && requested === null) {
  showModal(
    '<h2 id="book-title">Unrecognized night code</h2><p>A night link carries seven letters or digits. Fresh duty nights can start with D2-. Comparison nights start with C- or C2-. Juniper changeovers start with J-. Your duty desk is ready behind this message.</p>',
  );
  afterCurrentClose(replaceNightUrl);
} else restorePractice(practiceRequest,requested);

// Pasting a desk link or traversing existing hash history can be a
// same-document navigation. Preserve the running desk and its switch choice.
window.addEventListener('hashchange',()=>{
  const context=readPractice(location.hash);
  if(!context && !modal.querySelector('[data-practice]')) return;
  async function arrive() {
    if(!context) return;
    const target=identify(context.code);
    if(!sameNight(target,state)) {
      if(state.calls.length<5 && hasProgress(state)) {askToSwitch(target,context);return;}
      await switchNight(target.seed,target.edition);
    }
    restorePractice(context,target);
  }
  if(modal.open) {afterCurrentClose(arrive);modal.close();}
  else arrive();
});
