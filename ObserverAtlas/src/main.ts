import { bindRule } from './rule/index.ts';
import { bindLoupe } from './loupe/index.ts';
import { bindSaturn } from './spread/saturn-entry.ts';
import { bindNotebook } from './spread/notebook-entry.ts';
import { setWheelDetail } from './edition/miniatures.ts';
import { deferredLeaf } from './edition/leaf.ts';
import { bindReturns } from './spread/returns-entry.ts';
import { bindOffline } from './offline/index.ts';
import { bindGlobe } from './spread/globe-entry.ts';
import { bindAccess } from './access/index.ts';
import { bindSupplement } from './spread/supplement.ts';
import { bindRegister } from './register/binding.ts';
import './type.css';
import './spread/atlas.css';
import './tabletop/tabletop.css';
import {
  DAY,
  MAX_TIME,
  MIN_TIME,
  OPENING_TIME,
  PLANETS,
  portrait,
  type AtlasActions,
  type AtlasState,
  type Planet,
} from './contracts.ts';
import { astro } from './sky/index.ts';
import { mountChart } from './chart/index.ts';
import { instrumentFiducials, paperBearing } from './tabletop/projection.ts';
import { percentLit } from './cabinet/geometry.ts';
import { mountLayout } from './spread/layout.ts';
import { mountWheel } from './spread/engraving.ts';
import { shortestTurn, dialTime } from './spread/geometry.ts';
import { icon } from './spread/icons.ts';
import { readObservation } from './impressions/record.ts';
mountLayout();
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <T extends Element = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const on = (id: string, f: () => void) => $(id).addEventListener('click', f);
const play = $<HTMLButtonElement>('play'),
  date = $<HTMLInputElement>('date'),
  planet = $<HTMLSelectElement>('planet'),
  range = $<HTMLInputElement>('yearSlider'),
  rate = $<HTMLSelectElement>('rate');
const state: AtlasState = {
  time: OPENING_TIME,
  planet: 'Mars',
  view: 'all',
  playing: false,
  rate: 5,
  ...readObservation(location.hash),
};
const format = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const bylines = [
  'The swift messenger',
  'The evening star',
  'Our observing world',
  'The red planet',
  'The giant planet',
  'The ringed world',
  'The distant wanderer',
  'The outermost world',
];
const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
let zoom = 1,
  tx = 0,
  ty = 0,
  tilting = false,
  folded = false,
  lastDay = -1,
  lastPlanet = '',
  raf = 0,
  lastFrame = 0,
  lastPaint = 0;
const actions: AtlasActions = {
  setTime(t) {
    if (!Number.isFinite(t)) return;
    state.time = Math.min(MAX_TIME, Math.max(MIN_TIME, t));
    paint();
  },
  setPlanet(p) {
    if (!PLANETS.includes(p)) return;
    state.planet = p;
    if (state.view === 'inner' && PLANETS.indexOf(p) > 3) state.view = 'all';
    paint();
  },
  pause() {
    setPlaying(false);
  },
};
const cabinetDialog = $<HTMLDialogElement>('cabinet-dialog'),
  reader = $<HTMLDialogElement>('reader'),
  wideDialog = $<HTMLDialogElement>('wide-chart');
const leaf = (host: string, loader: Parameters<typeof deferredLeaf>[4], keep = true) =>
  deferredLeaf($(host), astro, actions, () => state, loader, keep);
const cabinet = leaf('cabinet', async () => (await import('./cabinet/index.ts')).mountCabinet);
function drawer(
  id: string,
  host: string,
  opener: string,
  closer: string,
  loader: Parameters<typeof deferredLeaf>[4],
  keep = true,
) {
  const d = $<HTMLDialogElement>(id),
    bench = leaf(host, loader, keep);
  on(opener, () => {
    openDialog(d);
    void bench.open();
  });
  on(closer, () => d.close());
  return d;
}
const pressDialog = drawer(
  'printing-room',
  'press',
  'openPress',
  'closePress',
  async () => (await import('./impressions/index.ts')).mountImpressions,
);
const eyepieceDialog = drawer(
  'eyepiece-dialog',
  'eyepiece',
  'openEyepiece',
  'closeEyepiece',
  async () => (await import('./eyepiece/index.ts')).mountEyepiece,
);
const sightsDialog = drawer(
  'sights-dialog',
  'sightlines',
  'openSights',
  'closeSights',
  async () => (await import('./sightline/index.ts')).mountSightline,
  false,
);
const transitDialog = drawer(
  'transit-dialog',
  'transit',
  'openTransit',
  'closeTransit',
  async () => (await import('./transit/index.ts')).mountTransit,
);
$('transit').addEventListener('atlas-orbital-planes', (ev) => {
  const p = (ev as CustomEvent<{ planet: Planet }>).detail?.planet;
  transitDialog.close();
  const tab = el<HTMLButtonElement>('#cabinet [data-study="inclination"]');
  tab.click();
  if (PLANETS.includes(p)) {
    const picker = el<HTMLSelectElement>('#cabinet [aria-label="Cabinet specimen"]');
    picker.value = p;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
  }
  tab.focus();
});
const kitDialog = drawer(
  'kit-dialog',
  'kit',
  'openKit',
  'closeKit',
  async () => (await import('./paperkit/index.ts')).mountPaperKit,
);
const reliefDialog = $<HTMLDialogElement>('relief-dialog');
let relief: import('./contracts.ts').Leaf | undefined,
  reliefGeneration = 0;
on('openRelief', async () => {
  openDialog(reliefDialog);
  relief?.destroy();
  relief = undefined;
  const current = ++reliefGeneration;
  $('relief').textContent = 'Unbinding the instrument…';
  try {
    const module = await import('./relief/index.ts');
    if (!reliefDialog.open || current !== reliefGeneration) return;
    $('relief').replaceChildren();
    relief = module.mountRelief($('relief'), astro, actions);
    relief.update(state);
  } catch {
    if (reliefDialog.open && current === reliefGeneration)
      $('relief').textContent =
        'This relief could not load. Close the bench to continue using the paper instrument.';
  }
});
on('closeRelief', () => reliefDialog.close());
reliefDialog.addEventListener('close', () => {
  if (reliefDialog.open) return;
  reliefGeneration++;
  relief?.destroy();
  relief = undefined;
  $('relief').replaceChildren();
});
const scaleWalk = bindSupplement(astro, actions, () => state, {
  id: 'scale-dialog',
  host: 'scale-walk',
  open: 'openScaleWalk',
  close: 'closeScaleWalk',
  parent: '#cabinet-dialog .study-instruments',
  label: 'The scale walk',
  eyebrow: 'Cabinet of curiosities · Instrument III',
  title: 'The Scale Walk',
  glyph: 'ruler',
  returnTo: 'the cabinet',
  wide: true,
  mount: async () => (await import('./scalewalk/index.ts')).mountScaleWalk,
});
const almanac = bindSupplement(astro, actions, () => state, {
  id: 'almanac-dialog',
  host: 'almanac',
  open: 'openAlmanac',
  close: 'closeAlmanac',
  parent: '.colophon',
  label: 'Consult the almanac',
  eyebrow: 'Tables of the motions · A daily ephemeris',
  title: 'The Planetary Almanac',
  glyph: 'book',
  returnTo: 'the atlas',
  wide: true,
  mount: async () => (await import('./almanac/index.ts')).mountAlmanac,
});
const register = bindRegister(astro, actions, () => state);
const globe = bindGlobe(astro, actions, () => state);
const returns = bindReturns(astro, actions, () => state);
const notebook = bindNotebook(astro, actions, () => state);
const saturn = bindSaturn(astro, actions, () => state);
const chart = mountChart($('chart'), astro, actions);
let wideChart: ReturnType<typeof mountChart> | undefined;
const svg = el<SVGSVGElement>('#wheel'),
  renderWheel = mountWheel(svg, astro, actions.setPlanet);
const rim = document.createElementNS(svg.namespaceURI, 'circle') as SVGCircleElement;
rim.setAttribute('class', 'dial-target');
rim.setAttribute('cx', '320');
rim.setAttribute('cy', '320');
rim.setAttribute('r', '287');
rim.setAttribute('fill', 'none');
rim.setAttribute('stroke', 'transparent');
rim.setAttribute('stroke-width', '58');
rim.style.pointerEvents = 'stroke';
rim.style.cursor = 'ew-resize';
rim.setAttribute('tabindex', '0');
rim.setAttribute('role', 'slider');
rim.setAttribute('aria-label', 'Turn the date rim');
rim.setAttribute('aria-valuemin', String(MIN_TIME / DAY));
rim.setAttribute('aria-valuemax', String(MAX_TIME / DAY));
svg.append(rim);
const readFiducials = instrumentFiducials(svg);
const sightingRule = bindRule(astro, actions, () => state);
const loupe = bindLoupe(astro, actions, () => state);
const nearPlanet = $<HTMLSelectElement>('nearPlanet');
const fact = (s: string, v: string) =>
  '<div><small>' + s + '</small><strong>' + v + '</strong></div>';
function paint() {
  scaleWalk(state);
  almanac(state);
  globe(state);
  returns(state);
  notebook(state);
  saturn(state);
  if (reliefDialog.open) {
    relief?.update(state);
    return;
  }
  if (!wideDialog.open) renderWheel(state);
  if (!folded && !wideDialog.open) chart.update(state);
  if (wideDialog.open) wideChart?.update(state);
  if (cabinetDialog.open) cabinet?.update(state);
  const i = PLANETS.indexOf(state.planet),
    d = new Date(state.time),
    day = Math.floor(state.time / DAY);
  if (lastDay !== day || lastPlanet !== state.planet) {
    const iso = d.toISOString().slice(0, 10),
      year = d.getUTCFullYear();
    date.value = iso;
    $('dateText').textContent = format.format(d);
    $('rimDate').textContent = format.format(d);
    $('year').textContent = String(year);
    range.max = String((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY - 1);
    range.value = String(Math.floor((state.time - Date.UTC(year, 0, 1)) / DAY));
    range.setAttribute('aria-valuetext', format.format(d));
    rim.setAttribute('aria-valuenow', String(day));
    rim.setAttribute('aria-valuetext', format.format(d));
  }
  const sight = astro.sight(state.planet, state.time);
  register.update(state, sight, zoom > 1 || tilting);
  const info = sight
    ? fact('Earth distance', sight.distance.toFixed(2) + ' au') +
      fact('Disc illuminated', percentLit(sight.illuminated).replace('<', '&lt;'))
    : fact('Viewpoint', 'Earth’s centre') +
      fact('Solar distance', astro.orbit('Earth', state.time).radius.toFixed(3) + ' au');
  const infoEl = $('sight-info');
  if (infoEl.dataset.last !== info) {
    infoEl.innerHTML = info;
    infoEl.dataset.last = info;
  }
  if (lastPlanet !== state.planet) {
    planet.value = state.planet;
    nearPlanet.value = state.planet;
    $('worldNo').textContent =
      'Planet ' + roman[i] + ' · ' + ['☿', '♀', '♁', '♂', '♃', '♄', '♅', '♆'][i];
    $('bodyName').textContent = state.planet;
    $('byline').textContent = bylines[i];
    $<HTMLImageElement>('portrait').src = portrait(state.planet);
    $('wide-title').textContent =
      state.planet === 'Earth' ? 'The observer’s station' : state.planet + ' among the stars';
  }
  $('all').setAttribute('aria-pressed', String(state.view === 'all'));
  $('inner').setAttribute('aria-pressed', String(state.view === 'inner'));
  sightingRule.update(state);
  if (!wideDialog.open) loupe.update(state);
  lastDay = day;
  lastPlanet = state.planet;
}
function setPlaying(value: boolean) {
  cancelAnimationFrame(raf);
  state.playing = value;
  lastFrame = 0;
  lastPaint = 0;
  const label = value ? 'Pause time' : 'Play time';
  play.innerHTML = icon(value ? 'pause' : 'play');
  play.setAttribute('aria-label', label);
  play.title = label;
  play.setAttribute('aria-pressed', String(value));
  if (value) raf = requestAnimationFrame(frame);
}
function frame(stamp: number) {
  if (!state.playing) return;
  if (lastFrame) {
    const next = state.time + (Math.min(150, stamp - lastFrame) * DAY * state.rate) / 1000;
    state.time = Math.max(MIN_TIME, Math.min(MAX_TIME, next));
    if (next <= MIN_TIME || next >= MAX_TIME) {
      setPlaying(false);
      paint();
      return;
    }
  }
  lastFrame = stamp;
  if (stamp - lastPaint > 42) {
    paint();
    lastPaint = stamp;
  }
  raf = requestAnimationFrame(frame);
}
function setDate(t: number) {
  setPlaying(false);
  actions.setTime(t);
}
function setView(inner: boolean) {
  state.view = inner ? 'inner' : 'all';
  if (inner && PLANETS.indexOf(state.planet) > 3) state.planet = 'Mars';
  paint();
}
function setFolded(b: boolean) {
  folded = b;
  $('instrument').classList.toggle('folded', b);
  $('unfold').hidden = !b;
  $('fold').setAttribute('aria-expanded', String(!b));
  paint();
}
async function moveLeaf(closing: boolean) {
  const f = $('foldout');
  if (f.getAnimations().some((a) => a.playState === 'running')) return;
  if (!closing) setFolded(false);
  const mobile = matchMedia('(max-width:720px)').matches,
    rot = mobile ? 'rotateX(76deg)' : 'rotateY(-83deg)';
  const rest = { transform: 'perspective(1100px) rotateY(0deg)', filter: 'brightness(1)' },
    shut = { transform: 'perspective(1100px) ' + rot, filter: 'brightness(.62)' };
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const motion = f.animate(closing ? [rest, shut] : [shut, rest], {
      duration: 360,
      easing: 'cubic-bezier(.34,.05,.28,1)',
    });
    await motion.finished.catch(() => {});
  }
  if (closing) setFolded(true);
  $(closing ? 'unfold' : 'fold').focus({ preventScroll: true });
}
function openDialog(d: HTMLDialogElement) {
  setPlaying(false);
  d.showModal();
  if (d === cabinetDialog) {
    void cabinet.open();
  }
  if (d === wideDialog) {
    wideChart ??= mountChart($('chart-wide'), astro, actions);
    wideChart.update(state);
  }
}
function showCabinet() {
  openDialog(cabinetDialog);
}
for (const d of [
  wideDialog,
  cabinetDialog,
  reader,
  pressDialog,
  eyepieceDialog,
  sightsDialog,
  transitDialog,
  kitDialog,
  reliefDialog,
]) {
  d.addEventListener('click', (e) => {
    if (e.target !== d) return;
    const p = d.getBoundingClientRect();
    if (e.clientX < p.left || e.clientX > p.right || e.clientY < p.top || e.clientY > p.bottom)
      d.close();
  });
  d.addEventListener('close', () => {
    if (d.open) return;
    if (d === wideDialog) {
      wideChart?.destroy();
      wideChart = undefined;
      $('chart-wide').replaceChildren();
    }
    paint();
  });
}
on('show-cabinet', showCabinet);
on('cabinet-link', showCabinet);
on('closeCabinet', () => cabinetDialog.close());
on('guide', () => {
  openDialog(reader);
  void prepareReader();
});
on('closeReader', () => reader.close());
on('expandChart', () => openDialog(wideDialog));
on('closeWide', () => wideDialog.close());
on('show-orrery', () => {
  $('instrument').focus({ preventScroll: true });
  $('instrument').scrollIntoView({ block: 'nearest' });
});
on('lesson', () => {
  reader.close();
  state.planet = 'Mars';
  setFolded(false);
  setDate(OPENING_TIME);
});
on('all', () => setView(false));
on('inner', () => setView(true));
on('fold', () => void moveLeaf(true));
on('unfold', () => void moveLeaf(false));
on('play', () => setPlaying(!state.playing));
on('prevDay', () => setDate(state.time - DAY));
on('nextDay', () => setDate(state.time + DAY));
on('today', () => setDate(Math.floor(Date.now() / DAY) * DAY));
rate.addEventListener('change', () => {
  state.rate = Number(rate.value);
});
planet.addEventListener('change', () => actions.setPlanet(planet.value as Planet));
range.addEventListener('input', () =>
  setDate(Date.UTC(new Date(state.time).getUTCFullYear(), 0, 1) + Number(range.value) * DAY),
);
function chooseDate(committed: boolean) {
  const v = date.value;
  if (/^\d{4}-\d\d-\d\d$/.test(v) && date.validity.valid) {
    const t = Date.parse(v + 'T00:00:00Z');
    if (Number.isFinite(t) && t !== state.time) setDate(t);
  } else if (committed) date.value = new Date(state.time).toISOString().slice(0, 10);
}
date.addEventListener('input', () => chooseDate(false));
date.addEventListener('change', () => chooseDate(true));
let drag: null | {
  mode: 'dial' | 'tilt';
  id: number;
  start: number;
  turn: number;
  a: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
} = null;
const vp = el('.model-viewport'),
  plane = el('.model-plane');
function updatePose() {
  setWheelDetail(svg, zoom);
  register.setPose(zoom > 1 || tilting);
  plane.style.setProperty('--tx', tx + 'deg');
  plane.style.setProperty('--ty', ty + 'deg');
  plane.style.setProperty('--mag', String(zoom));
  vp.classList.toggle('tilting', tilting);
  $('tilt').setAttribute('aria-pressed', String(tilting));
  $<HTMLButtonElement>('zoomIn').disabled = zoom >= 1.75;
  $<HTMLButtonElement>('zoomOut').disabled = zoom <= 0.75;
}
function zoomTo(z: number) {
  zoom = Math.min(1.75, Math.max(0.75, z));
  updatePose();
}
on('tilt', () => {
  tilting = !tilting;
  tx = tilting ? 18 : 0;
  ty = tilting ? -9 : 0;
  updatePose();
});
on('zoomIn', () => zoomTo(zoom + 0.25));
on('zoomOut', () => zoomTo(zoom - 0.25));
on('home', () => {
  tilting = false;
  tx = 0;
  ty = 0;
  zoomTo(1);
});
function dialAngle(e: PointerEvent) {
  return paperBearing({ x: e.clientX, y: e.clientY }, readFiducials()) ?? drag?.a ?? 0;
}
rim.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || drag) return;
  e.preventDefault();
  setPlaying(false);
  drag = {
    mode: 'dial',
    id: e.pointerId,
    start: state.time,
    turn: 0,
    a: dialAngle(e),
    x: e.clientX,
    y: e.clientY,
    tx,
    ty,
  };
  vp.setPointerCapture(e.pointerId);
});
rim.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    e.preventDefault();
    setDate(
      e.key === 'Home'
        ? MIN_TIME
        : e.key === 'End'
          ? MAX_TIME
          : state.time +
            (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1) * DAY * (e.shiftKey ? 30 : 1),
    );
  }
});
vp.addEventListener('pointerdown', (e) => {
  if (!tilting || drag || e.button !== 0 || (e.target as Element).closest('.world,.dial-target'))
    return;
  drag = {
    mode: 'tilt',
    id: e.pointerId,
    start: 0,
    turn: 0,
    a: 0,
    x: e.clientX,
    y: e.clientY,
    tx,
    ty,
  };
  vp.setPointerCapture(e.pointerId);
  vp.classList.add('dragging');
});
vp.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.mode === 'dial') {
    const a = dialAngle(e);
    drag.turn += shortestTurn(drag.a, a);
    drag.a = a;
    actions.setTime(dialTime(drag.start, drag.turn));
  } else {
    tx = Math.min(44, Math.max(-26, drag.tx - (e.clientY - drag.y) * 0.14));
    ty = Math.min(34, Math.max(-34, drag.ty + (e.clientX - drag.x) * 0.13));
    updatePose();
  }
});
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'])
  vp.addEventListener(n, (e) => {
    if (drag?.id === (e as PointerEvent).pointerId) {
      drag = null;
      vp.classList.remove('dragging');
    }
  });
on('full', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {}
});
if (!document.fullscreenEnabled) $('full').hidden = true;
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Exit full screen' : 'Enter full screen';
  $('full').setAttribute('aria-label', label);
  $('full').title = label;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPlaying(false);
});
window.addEventListener('pagehide', () => setPlaying(false));
nearPlanet.addEventListener('change', () => actions.setPlanet(nearPlanet.value as Planet));
on('seeSky', () => {
  if (folded) setFolded(false);
  $('foldout').scrollIntoView({
    block: 'start',
    behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
  });
});
const phoneWidth = matchMedia('(max-width:720px)'),
  belt = el('.transport');
function placeClock() {
  if (phoneWidth.matches) el('.solar').after(belt);
  else $('instrument').after(belt);
}
phoneWidth.addEventListener('change', placeClock);
placeClock();
let readerMounted = false,
  readerLoading: Promise<void> | null = null;
function prepareReader() {
  if (readerMounted) return Promise.resolve();
  return (readerLoading ??= (async () => {
    reader.setAttribute('aria-busy', 'true');
    try {
      const { bindReader } = await import('./reader/index.ts');
      if (!reader.open) return;
      bindReader({
        get: () => state,
        place(s) {
          setPlaying(false);
          state.view = s.view;
          state.planet = s.planet;
          actions.setTime(s.time);
        },
        unfold() {
          if (folded) setFolded(false);
        },
      });
      readerMounted = true;
    } catch {
      /* The printed handling instructions and Mars observation remain available. */
    } finally {
      reader.removeAttribute('aria-busy');
      readerLoading = null;
    }
  })());
}
bindOffline();
bindAccess();
updatePose();
setPlaying(false);
paint();
document.documentElement.dataset.ready = 'true';
