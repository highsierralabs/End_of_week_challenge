import { blankShift, nightCode, newSeed, ORDERS, readShift, writeShift } from './core.js';
import { makeNight } from './cases.js';
import { mountRecorder } from './recorder.js';
import { mountStation } from './station.js';
import { html, number } from './desk/format.js';
import { icon } from './desk/icons.js';
import { choices, decisionSummary, docket, evidence, slipHead } from './desk/desk-view.js';

const app = document.querySelector('#app');
const modal = /** @type {HTMLDialogElement} */ (document.querySelector('#book'));
const announce = document.querySelector('#announcer');
let storage = null;
try {
  storage = window.localStorage;
} catch {
  /* The desk can operate in memory. */
}
let state = readShift(storage) || blankShift(41207);
let slips = makeNight(state.seed);
let lastFocus = null;
let modalRecorder = null;
let activeRecorder = null;

function store() {
  const persisted = writeShift(storage, state);
  const status = document.querySelector('#save-state');
  if (status) status.textContent = persisted ? 'Saved on this device' : 'This visit only';
}
function render(focus = false) {
  activeRecorder?.();
  activeRecorder = null;
  const i = state.calls.length;
  const dawn = i === slips.length;
  const time = dawn ? '06:10' : slips[i].time;
  app.innerHTML =
    '<header><div class="mast"><div class="frame mast-inner"><div class="brand"><span class="brand-mark">' +
    icon('ridge', 28) +
    '</span><span>Sable Ridge <b>Observatory</b></span></div><button id="manual" class="manual">' +
    icon('book', 17) +
    'Field manual</button></div></div>' +
    '<div class="banner ' +
    (dawn ? 'dawn' : '') +
    '"><div class="landscape" id="landscape"></div><div class="frame banner-inner"><div class="hero-copy"><div class="hero-kicker"><i></i>' +
    (dawn ? 'Day crew · Handover' : 'Night operations · Duty station') +
    '</div><h1>Night Clerk</h1><p>' +
    (dawn
      ? 'First light at Sable Ridge. The day crew has your log.'
      : 'Read the traces. Make the call. Keep the night log.') +
    '</p></div></div></div>' +
    '<div class="status-bar"><div class="frame status-inner"><span class="status-live"><i></i>' +
    (dawn ? 'Shift complete' : 'Shift in progress') +
    '</span><span class="status-id">Night ' +
    nightCode(state.seed) +
    '</span><span class="status-clock">' +
    icon('clock', 15) +
    html(time) +
    ' <b>local</b></span></div></div></header>' +
    '<main id="work" class="frame work" tabindex="-1">' +
    (dawn
      ? dawnView()
      : '<div class="left-col">' +
        slipHead(slips[i], i) +
        '<div id="recorder"></div>' +
        evidence(slips[i], state.opened[i]) +
        '</div><aside class="right-col">' +
        choices() +
        docket(slips, state) +
        '</aside>') +
    '</main>' +
    '<footer><div class="frame foot-inner"><span>' +
    icon('ridge', 16) +
    ' Sable Ridge · Fictional station</span><span id="save-state"></span></div></footer>';
  mountStation(document.querySelector('#landscape'), { dawn, time, seed: state.seed });
  document.querySelector('#manual').addEventListener('click', showManual);
  if (!dawn) {
    const cleanup = /** @type {unknown} */ (
      mountRecorder(document.querySelector('#recorder'), slips[i])
    );
    if (typeof cleanup === 'function') activeRecorder = cleanup;
    listenChecks(document.querySelector('.follow'), i);
    document.querySelectorAll('input[name="call"]').forEach((r) =>
      r.addEventListener('change', () => {
        document.querySelector('#sign').removeAttribute('disabled');
      }),
    );
    document.querySelector('#sign').addEventListener('click', () => {
      const selected = /** @type {HTMLInputElement} */ (
        document.querySelector('input[name="call"]:checked')
      );
      if (!selected || !ORDERS.some((o) => o.id === selected.value)) return;
      state.calls.push(/** @type {import('./types.js').Call} */ (selected.value));
      render(true);
      announce.textContent =
        'Event ' +
        number(i) +
        ' signed. ' +
        (state.calls.length === 5 ? 'Dawn handover ready.' : 'Next event on desk.');
    });
    document
      .querySelectorAll('[data-review]')
      .forEach((el) =>
        el.addEventListener('click', () => review(Number(el.getAttribute('data-review')))),
      );
  } else {
    document.querySelector('#next').addEventListener('click', () => {
      state = blankShift(newSeed());
      slips = makeNight(state.seed);
      render(true);
    });
    document
      .querySelectorAll('[data-review]')
      .forEach((el) =>
        el.addEventListener('click', () => review(Number(el.getAttribute('data-review')))),
      );
  }
  store();
  if (focus) /** @type {HTMLElement} */ (document.querySelector('#work-title'))?.focus();
}

function listenChecks(root, index) {
  root.querySelectorAll('details.reading').forEach((el) =>
    el.addEventListener('toggle', () => {
      if (!el.open || state.opened[index].includes(el.dataset.id)) return;
      state.opened[index].push(el.dataset.id);
      el.dataset.seen = 'true';
      el.querySelector('.reading-state').textContent = 'Read';
      root.querySelector('.count').textContent =
        state.opened[index].length + ' / ' + slips[index].checks.length + ' read';
      store();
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
    '</button></div><div class="dawn-list">' +
    slips
      .map((s, i) => {
        const agreed = s.expected === state.calls[i];
        return (
          '<article><div class="paper-id">' +
          number(i) +
          '</div><div class="case-name"><span class="topline">' +
          html(s.time) +
          ' local</span><h3>' +
          html(s.title) +
          '</h3><p>' +
          html(s.finding) +
          '</p></div><div class="review-action"><span class="verdict ' +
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
function showModal(markup) {
  lastFocus = document.activeElement;
  modal.innerHTML =
    '<div class="dialog-inner"><button class="close" aria-label="Close">' +
    icon('close') +
    '</button>' +
    markup +
    '</div>';
  modal.querySelector('.close').addEventListener('click', () => modal.close());
  modal.showModal();
  modal.scrollTop = 0;
}
modal.addEventListener('close', () => {
  modalRecorder?.();
  modalRecorder = null;
  modal.innerHTML = '';
  lastFocus?.focus();
});
modal.addEventListener('click', (ev) => {
  if (ev.target === modal) {
    const r = modal.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
      modal.close();
  }
});
function showManual() {
  showModal(
    '<span class="topline">Sable Ridge Observatory</span><h2 id="book-title">Field manual</h2><p class="manual-lead">Your job is to decide who needs to know before dawn.</p><h3>Standing orders</h3><div class="manual-orders">' +
      ORDERS.map(
        (o) => '<div>' + icon(o.id, 21) + '<p><strong>' + o.label + '</strong>' + o.rule + '</p></div>',
      ).join('') +
      '</div><h3>Work a slip</h3><p>Read the station entry and compare the two detector traces on their common clock. Open as many follow-up checks as you like. A second trace only counts as independent if its clock and source can be trusted.</p><p>Sign a call to seal the slip. Use the docket to read it again. At dawn, the day crew opens all five findings. Another night brings a new set of cases.</p><p class="manual-note">Training fiction. All station logs, pulses, clocks and instrument readings are synthetic.</p>',
  );
}
function review(index) {
  const slip = slips[index],
    dawn = state.calls.length === slips.length;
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
        ? decisionSummary(slip, state.calls[index])
        : '<p class="signed-note">Signed · ' +
          ORDERS.find((o) => o.id === state.calls[index]).label +
          '. The day crew reviews this at dawn.</p>') +
      '<div id="review-recorder"></div>' +
      evidence(slip, state.opened[index], true),
  );
  const cleanup = /** @type {unknown} */ (mountRecorder(modal.querySelector('#review-recorder'), slip));
  if (typeof cleanup === 'function') modalRecorder = cleanup;
  // The screen can display fresh readings here. The signed slip preserves what was read before the call.
}
render();
