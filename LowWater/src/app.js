import { initial, restore, advance, impressions, stopAt } from './model.js';
import { mountComparison } from './overlay.js';
import { createObservations, appendObservations } from './observations.js';
import { decorateRouteChoice } from './fork.js';
import { createPlateTurn } from './turn.js';
import { createCrossings, appendEarlierSheets } from './crossings.js';
import { renderChart } from './chart.js';
import { saveKeepsake } from './keepsake.js';
import { paintDetail } from './details.js';
import { plates, routeNames, sceneFor } from './story.js';
import { paintLandscape, hotspotPosition } from './landscape.js';
import { mountRubbing, paintImpression } from './rubbing.js';
import { createWaxSave } from './wax-save.js';
import { createScore } from './audio.js';

const $ = id => document.getElementById(id);
const saveKey = 'low-water.walk.v1';
const soundKey = 'low-water.sound.v1';
function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key, value) { try { localStorage.setItem(key, value); } catch { /* The walk also works in memory. */ } }
function savedWalk() { try { return restore(JSON.parse(read(saveKey))); } catch { return initial(); } }

let state = savedWalk();
const crossings = createCrossings(state);
const observations = createObservations();
const score = createScore();
const soundAvailable = Boolean(globalThis.AudioContext || globalThis.webkitAudioContext);
if (!soundAvailable) {
  const control = /** @type {HTMLButtonElement} */ ($('sound'));
  control.disabled=true;
  control.setAttribute('aria-label','Sound unavailable in this browser');
  control.title='This browser plays the silent version.';
  $('sound-label').textContent='Silent';
}
const waxSave = createWaxSave();
let soundWanted = read(soundKey) === 'on';
let sounding = false;
let needsSoundGesture = soundWanted;
let soundEpoch = 0;
let rub = null;
let lastWax = 0;
let waxDone = false;
const land = /** @type {HTMLCanvasElement} */ ($('land'));
const turn = createPlateTurn(land);
const waxDialog = /** @type {HTMLDialogElement} */ ($('wax-dialog'));
const ctx = land.getContext('2d');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let scene = sceneFor(state);
let frame = 0, lastDraw = -Infinity;
let visible = true;
let logicalWidth = 0, logicalHeight = 0, scale = 1;

function applySoundLabel() {
  $('sound').setAttribute('aria-pressed', String(sounding));
  $('sound-label').textContent = !soundAvailable ? 'Silent' : sounding ? 'Sound on' : 'Sound off';
}
async function setSound(wanted, remember = true) {
  const epoch = ++soundEpoch;
  if (remember) {
    needsSoundGesture = false;
    soundWanted = wanted;
    write(soundKey, wanted ? 'on' : 'off');
  }
  if (!wanted) { score.disable(); sounding = false; }
  else {
    try {
      const ready = await score.enable();
      if (epoch !== soundEpoch) return;
      sounding = Boolean(ready);
    } catch { if (epoch === soundEpoch) sounding = false; }
  }
  applySoundLabel();
}
$('sound').addEventListener('click', () => {
  void setSound(!sounding).then(() => {
    if (state.phase === 'cover') render();
  });
});

function placePins() {
  const host = $('pins');
  host.style.height = logicalHeight + 'px';
  const nodes = Array.from(host.querySelectorAll('button'));
  if (!logicalWidth || !logicalHeight || !nodes.length) return;
  const targets = nodes.map((_, index) => hotspotPosition(scene, index, logicalWidth, logicalHeight));
  const [a,b] = targets;
  const close = a && b && Math.hypot((a.x-b.x)*logicalWidth,(a.y-b.y)*logicalHeight) < 58;
  nodes.forEach((pin,index) => {
    const anchor = targets[index];
    if (!anchor) return;
    const ax = anchor.x * logicalWidth, ay = anchor.y * logicalHeight;
    const x = Math.min(logicalWidth - 22, Math.max(22, ax + (close ? (index ? 22 : -22) : 0)));
    const y = Math.min(logicalHeight - 22, Math.max(22, ay - (close ? 28 : 0)));
    pin.style.left = x + 'px'; pin.style.top = y + 'px';
    const leader = /** @type {HTMLElement} */ (pin.previousElementSibling);
    leader.style.left = ax + 'px'; leader.style.top = ay + 'px';
    leader.style.width = Math.hypot(x-ax,y-ay) + 'px';
    leader.style.transform = 'rotate(' + Math.atan2(y-ay,x-ax) + 'rad)';
  });
}
function draw(now = performance.now()) {
  if (!logicalWidth || !logicalHeight) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paintLandscape(ctx, logicalWidth, logicalHeight, {
    scene, time: reduce.matches ? 0 : now / 1000,
    tide: plates[scene].tide, reducedMotion: reduce.matches,
  });
}
function tick(now) {
  frame = 0;
  if (!visible || document.hidden || reduce.matches || document.querySelector('dialog[open]')) return;
  if (now - lastDraw >= 90) { draw(now); lastDraw = now; }
  frame = requestAnimationFrame(tick);
}
function animate() { if (!frame) frame = requestAnimationFrame(tick); }
new ResizeObserver(() => {
  logicalWidth = land.clientWidth; logicalHeight = land.clientHeight;
  scale = Math.min(2, devicePixelRatio || 1);
  land.width = Math.round(logicalWidth * scale); land.height = Math.round(logicalHeight * scale);
  placePins(); draw(); animate();
}).observe(land);
new IntersectionObserver(entries => { visible = entries[0].isIntersecting; if (visible) animate(); }).observe(land);
reduce.addEventListener('change', () => { draw(); animate(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (sounding) void setSound(false, false); }
  else { animate(); if (soundWanted) void setSound(true, false); }
});
function show(dialog) { if (!dialog.open) dialog.showModal(); }
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelectorAll('.done,.close').forEach(btn => btn.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('close', animate);
}
let activeNote = null;
const detailArt = /** @type {HTMLCanvasElement} */ ($('detail-art'));
function paintNote() {
  if (!activeNote || !detailArt.clientWidth) return;
  const width=detailArt.clientWidth, height=detailArt.clientHeight, ratio=Math.min(2,devicePixelRatio || 1);
  detailArt.width=Math.round(width*ratio); detailArt.height=Math.round(height*ratio);
  const context=detailArt.getContext('2d'); context.scale(ratio,ratio);
  paintDetail(context,width,height,activeNote.stop,activeNote.index);
}
new ResizeObserver(paintNote).observe(detailArt);
function note(detail,index) {
  activeNote = {stop: stopAt(state), index};
  observations.record(activeNote.stop,index);
  const pin = $('pins').querySelector('[data-pin="' + index + '"]');
  if (pin) { pin.setAttribute('data-read','true'); pin.setAttribute('aria-description','Already in your fieldbook'); }
  detailArt.setAttribute('aria-label', 'Field sketch of the ' + detail[0].toLowerCase());
  $('note-title').textContent = detail[0];
  $('note-text').textContent = detail[1];
  score.observe(stopAt(state),index); show($('note-dialog')); paintNote();
}

$('note-dialog').addEventListener('close', () => score.endObservation());

function renderBook() {
  const sheets = $('sheets');
  sheets.replaceChildren();
  const tools = $('book-tools'); tools.replaceChildren();
  if (state.phase === 'ending') {
    const save = document.createElement('button'), status = document.createElement('p');
    save.className='primary'; save.type='button'; save.textContent='Save fieldbook';
    status.setAttribute('role','status'); status.className='save-status';
    save.addEventListener('click',async () => {
      save.disabled = true; status.textContent = 'Preparing your illustrated sheet…';
      try { await saveKeepsake(state.route); status.textContent='Your illustrated fieldbook is ready to save as a PNG.'; }
      catch { status.textContent='The image could not be prepared. You can try again.'; }
      finally { save.disabled=false; }
    });
    tools.append(save,status);
  }
  const list = impressions(state);
  if (!list.length) {
    const intro = document.createElement('p');
    intro.textContent = 'Three clean sheets and a tin of rubbing wax. Each impression you take on the walk will stay here.';
    sheets.append(intro);
  }
  for (const [i, id] of list.entries()) {
    const row = document.createElement('div'); row.className = 'sheet';
    const image = document.createElement('canvas');
    image.width = 240; image.height = 176; image.setAttribute('aria-hidden', 'true');
    paintImpression(image.getContext('2d'), image.width, image.height, id);
    const words = document.createElement('div'), title = document.createElement('h3'), place = document.createElement('small');
    title.textContent = plates[id].object; place.textContent = 'Sheet ' + (i + 1) + ' · ' + plates[id].caption;
    const description = document.createElement('p');
    description.className = 'mark-description';
    description.textContent = plates[id].markDescription;
    words.append(title, place, description); row.append(image, words); sheets.append(row);
  }
  sheets.prepend(renderChart(state));
  appendObservations(sheets,observations.list());
  appendEarlierSheets(tools, crossings.list(), state.phase === 'ending' ? state.route : null);
}
$('book').addEventListener('click', () => { renderBook(); score.cue('page'); show($('book-dialog')); });

const compareDialog = /** @type {HTMLDialogElement} */ ($('compare-dialog'));
let comparison = null;
let aligned = false;
function compare() {
  show(compareDialog);
  const range = /** @type {HTMLInputElement} */ ($('register')); range.value = '0';
  const route = state.route;
  comparison = mountComparison($('tracing'), range, route, matched => {
    aligned = matched;
    $('compare-status').textContent = matched ? (route === 'orchard' ? 'The same missing bite. The same leaf curled left.' : 'Even the longer tail feather falls in the same cut.') : 'The cut in the wood is just visible through the paper.';
    $('compare-action').textContent = matched ? 'Lower the sheet' : 'Align the sheet';
    range.setAttribute('aria-valuetext', matched ? 'The two marks match' : range.value + '% across');
  });
}
$('compare-action').addEventListener('click', () => {
  if (!aligned) { comparison?.align(); score.cue('page'); return; }
  compareDialog.close(); transition('recognize');
});
compareDialog.addEventListener('close', () => { comparison?.destroy(); comparison = null; });

function transition(action) {
  const next = advance(state, action);
  if (next === state) return;
  state = next;
  write(saveKey, JSON.stringify(state));
  crossings.remember(state);
  if (['impression','retrace','restart'].includes(action)) waxSave.clear();
  score.cue(action === 'impression' ? 'impression' : next.phase === 'ending' ? 'home' : next.phase === 'fork' ? 'fork' : 'page');
  render();
  if (state.phase !== 'rubbing') {
    $('title').focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }
}
function button(label, run, cls = 'primary', withArrow = true) {
  const item = document.createElement('button');
  item.type = 'button'; item.className = cls; item.textContent = label;
  if (withArrow) {
    const arrow = document.createElement('span'); arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden','true'); arrow.textContent = '→'; item.append(arrow);
  }
  item.addEventListener('click', run); $('actions').append(item);
  return item;
}

function wax() {
  const id = stopAt(state);
  $('wax-meta').textContent = 'Fieldbook · Sheet ' + (state.index + 1) + ' of 3';
  $('wax-lead').textContent = plates[id].instruction;
  $('wax-title').textContent = 'Take an impression';
  $('finish-wax').textContent = 'Rub automatically';
  $('wax-bottom').firstElementChild.textContent = 'Rub back and forth across the sheet.';
  waxDone = false;
  $('pct').textContent = '0%'; $('wax-dialog').querySelector('progress').value = 0;
  show($('wax-dialog'));
  rub?.destroy();
  rub = mountRubbing($('wax'), id, {
    persistence: waxSave,
    onProgress(value) {
      $('pct').textContent = Math.round(value * 100) + '%';
      $('wax-dialog').querySelector('progress').value = value;
      if (value > 0 && performance.now() - lastWax > 400) { score.cue('wax'); lastWax = performance.now(); }
    },
    onComplete() {
      waxDone = true;
      $('wax-title').textContent = plates[id].object;
      $('wax-bottom').firstElementChild.textContent = 'The whole mark has come through.';
      $('finish-wax').textContent = 'Lift the paper';
    },
  });
}
$('finish-wax').addEventListener('click', () => {
  if (waxDone) { waxDialog.close(); transition('impression'); }
  else rub?.finish();
});
function leaveWax() {
  waxDialog.close();
  if (waxDone) { transition('impression'); return; }
  state = {...state, phase:'arrival'}; write(saveKey, JSON.stringify(state)); render();
  $('actions').querySelector('button')?.focus();
}
$('leave-wax').addEventListener('click', leaveWax);
$('wax-dialog').addEventListener('cancel', e => { e.preventDefault(); leaveWax(); });
$('wax-dialog').addEventListener('close', () => { rub?.destroy(); rub = null; });

function render() {
  const nextScene = sceneFor(state);
  if (scene !== nextScene) turn.begin();
  scene = nextScene;
  const p = plates[scene], phase = state.phase;
  const onShore = phase === 'shore';
  const collected = impressions(state).length;
  document.body.dataset.phase = phase;
  $('plate-caption').textContent = p.caption;
  $('plate-time').textContent = p.time + '  /  ' + (phase === 'ending' || onShore ? 'Flood tide' : (state.index === 2 ? 'Tide rising' : 'Ebb tide'));
  land.setAttribute('aria-label', p.description);
  $('location').textContent = phase === 'cover' ? 'A tidal island story' : phase === 'fork' ? 'The road divides' : phase === 'ending' || onShore ? 'On the dry shore' : 'Stop ' + (state.index + 1) + ' of 3 · ' + p.label;
  $('title').textContent = phase === 'fork' ? 'Two ways inland' : phase === 'found' ? p.foundTitle : onShore ? (state.route === 'orchard' ? 'Above the school door' : 'A boat at the landing') : p.title;
  $('subtitle').textContent = p.subtitle || '';
  $('narration').textContent = phase === 'fork' ? 'At the far end of the quay, steps climb to the old orchard. Off to the right a pair of iron rails leads to the boatbuilders’ slip. You have one sheet for this part of the walk. Which way will you go?' : phase === 'found' ? p.found : onShore ? (state.route === 'orchard' ? 'The new school is on the dry side of the bay. A child waits in the open doorway. Something cut into the timber above her head makes you reach for the second sheet.' : 'The morning ferry is coming alongside. On the stern, just above the wash, a carving catches the light. You unfold the second sheet while the boat is still turning.') : p.text;
  $('after').textContent = onShore ? '' : p.after || '';
  $('position').textContent = phase === 'cover' ? 'A self-paced walk · About five minutes' : p.label + ' · Bellstrand';
  $('footer-right').textContent = phase === 'cover' ? 'Two paths across the bay' : collected + ' of 3 impressions';
  $('count').textContent = String(collected);
  $('book').setAttribute('aria-label', 'Open fieldbook, ' + collected + (collected === 1 ? ' impression' : ' impressions'));
  score.setScene({phase, stop:phase === 'cover' ? null : stopAt(state), route:state.route});
  $('pins').replaceChildren();
  if (phase === 'arrival') {
    for (const [i, detail] of p.details.entries()) {
      const pin = document.createElement('button'); pin.type = 'button'; pin.className = 'pin';
      const leader = document.createElement('i'); leader.className = 'leader'; leader.setAttribute('aria-hidden','true');
      pin.setAttribute('aria-label', 'Examine ' + detail[0].toLowerCase()); pin.title = detail[0];
      if (observations.has(scene,i)) {
        pin.dataset.read='true';
        pin.setAttribute('aria-description','Already in your fieldbook');
      }
      pin.dataset.pin = i; pin.addEventListener('click', () => note(detail,i)); $('pins').append(leader,pin);
    }
  }
  placePins();
  $('actions').replaceChildren();
  switch (phase) {
    case 'cover':
      if (!soundAvailable) {
        button('Walk the causeway', () => transition('begin'));
        break;
      }
      button(sounding ? 'Walk the causeway' : 'Walk with sound', () => { void setSound(true); transition('begin'); });
      if (!sounding) button('Walk in silence', () => { void setSound(false); transition('begin'); },'text-button',false);
      break;
    case 'arrival': case 'rubbing':
      button('Take a rubbing', () => phase === 'arrival' ? transition('inspect') : wax()); break;
    case 'found':
      button(['Follow the road', 'Walk to the school', 'Return to the village'][state.index], () => transition('continue')); break;
    case 'fork':
      for (const [id, name] of Object.entries(routeNames)) {
        decorateRouteChoice(button(name, () => transition(id),'choose'),id);
      }
      break;
    case 'shore':
      button('Hold up the rubbing', compare);
      button('Read the ending', () => transition('recognize'),'text-button',false);
      break;
    case 'ending':
      button('Revisit the fork', () => transition('retrace'));
      button('View your fieldbook', () => { renderBook(); show($('book-dialog')); },'text-button',false);
      button('Start a new walk', () => transition('restart'),'text-button',false); break;
  }
  draw(); animate();
  if (phase === 'rubbing') wax();
}
function resumeFromGesture(event) {
  if (!needsSoundGesture || !soundWanted || sounding || document.hidden || state.phase === 'cover') return;
  if (event.target instanceof Element && event.target.closest('#sound')) return;
  if (event.type === 'keydown' && !['Enter',' '].includes(event.key)) return;
  needsSoundGesture = false;
  void setSound(true, false);
}
document.addEventListener('pointerdown', resumeFromGesture, {capture:true});
document.addEventListener('keydown', resumeFromGesture, {capture:true});
render();
