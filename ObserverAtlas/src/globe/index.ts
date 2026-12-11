import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME, PLANETS } from '../contracts.ts';
import type { AtlasState, MountLeaf, Planet, Sight, Star } from '../contracts.ts';
import { fieldFor, sampleTrail } from '../chart/model.ts';
import type { FieldWindow } from '../chart/model.ts';
import { field, region, regionName, symbols } from '../register-map/geometry.ts';
import type { Direction } from '../register-map/geometry.ts';
import { loadEngravings } from './craft.ts';
import type { Engraving } from './craft.ts';
import { drawGlobe } from './drawing.ts';
import type { Drawing, Span } from './drawing.ts';
import {
  clamp,
  dragAim,
  formatDec,
  formatRA,
  frame,
  nearestMark,
  vector,
  wrap,
} from './geometry.ts';
import type { Side } from './geometry.ts';
import './globe.css';

const plateFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const concise = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const civil = (s: string) => Date.parse(s + 'T00:00:00Z');
function starName(s: Star) {
  return (
    s.name ||
    ('hip' in s && typeof s.hip === 'number' && s.hip > 0 ? 'HIP ' + s.hip : 'Catalogue star')
  );
}
const description = {
  outside:
    'The mapmaker looks inward at the shell. With celestial north up at the centre, east runs right.',
  inside:
    'The observer looks outward from Earth at the same marks. With celestial north up at the centre, east runs left.',
};
const sectionDrawing = `<svg class="cg-section" viewBox="0 0 230 58" aria-label="Two sightlines approach the same star from opposite sides of the shell" role="img">
  <path d="M8 29h212" fill="none" stroke="#aa946b" stroke-dasharray="2 3"/>
  <circle cx="68" cy="25" r="22" fill="none" stroke="#8f7954" stroke-width="1.4"/>
  <path d="M69 25h17m-5-4 5 4-5 4" fill="none" stroke="#436777" stroke-width="1.6" class="cg-inner-ray"/>
  <path d="M165 25H95m5-4-5 4 5 4" fill="none" stroke="#a16540" stroke-width="1.9" class="cg-outer-ray"/>
  <circle cx="68" cy="25" r="3.4" fill="#51727b"/><path d="m89 18 1.8 4.7 4.8 1.7-4.8 1.7-1.8 4.8-1.7-4.8-4.8-1.7 4.8-1.7Z" fill="#bd8f42" stroke="#79613a" stroke-width=".5"/>
  <path d="M165 25q12-13 23 0-11 12-23 0Z" fill="none" stroke="#735a40"/><circle cx="175" cy="25" r="3.5" fill="#735a40"/>
  <g fill="#675740" font-family="Georgia,serif" font-size="9" text-anchor="middle"><text x="46" y="56">Earth</text><text x="102" y="55">star on shell</text><text x="177" y="49">mapmaker</text></g>
  <path d="m52 47 14-18m33 15-8-15" fill="none" stroke="#a18a60" stroke-width=".7"/></svg>`;

export const mountGlobe: MountLeaf = (host, astro, actions) => {
  const plate = document.createElement('section');
  plate.className = 'cg';
  plate.setAttribute('aria-label', 'Rotating celestial globe');
  plate.innerHTML = `<div class="cg-graphic"><div class="cg-viewport"><canvas class="cg-canvas" tabindex="0" role="img" aria-label="Rotatable celestial globe. Drag to turn, tap a star to identify it. Arrow keys turn, plus and minus magnify, Home centres the region."></canvas>
      <div class="cg-zoom"><button type="button" data-cg="minus" aria-label="Reduce globe magnification">−</button><button type="button" data-cg="plus" aria-label="Magnify the globe">+</button></div></div>
      <div class="cg-key"><span class="cg-boundary">Region boundary</span><span class="cg-ecliptic">Ecliptic</span><span class="cg-path">Planet’s passage</span></div>
      <div class="cg-inscription"><span class="cg-aim"></span><span>Drag to turn · tap a star to read</span></div></div>
    <aside class="cg-reading"><div class="cg-side" role="group" aria-label="Which side of the star shell">
      <button data-side="outside" aria-pressed="true">Outside globe</button><button data-side="inside" aria-pressed="false">Inside sky</button></div>
      <p class="cg-explain"></p>${sectionDrawing}
      <div class="cg-controls"><label>Constellation boundary<select class="cg-region"></select></label><button type="button" data-cg="region">Centre region</button>
      <label>Planet seen from Earth<select class="cg-planet">${PLANETS.map((n) => '<option>' + n + '</option>').join('')}</select></label><button type="button" data-cg="planet">Centre planet</button></div>
      <p class="cg-sight"></p>
      <label class="cg-star-label">Read a named star<select class="cg-star"></select></label><p class="cg-star-reading"></p>
      <div class="cg-switches"><label><input class="cg-emblems" type="checkbox" checked> Engraved figures</label><label><input class="cg-rear" type="checkbox"> Far-side grid</label></div>
      <details class="cg-method"><summary>Reading the globe</summary><p>The solid trail leads up to the chosen date. Dots continue into the future, and diamonds mark reversals in apparent ecliptic longitude. The gold outline follows the modern constellation region. Its painted figure is a traditional emblem.</p><p>J2000 coordinates fix the star shell. The globe shows the hemisphere around your chosen direction. The far-side grid traces the hidden half of the sphere. <a href="https://www.iau.org/IAU/Astronomy-FAQs/Constellations.aspx" target="_blank" rel="noreferrer">IAU constellation definitions</a></p></details></aside>
    <div class="cg-date"><label>Observation · UTC<input class="cg-calendar" type="date" min="1800-01-01" max="2050-12-31"></label>
    <div class="cg-passage"><label><span>Turn the date across this passage</span><input type="range" class="cg-range" min="0" step="1" aria-label="Date along the globe's planetary passage"></label><div class="cg-ends"><span></span><span></span></div></div>
    <div class="cg-steps"><button type="button" data-step="-7" aria-label="− 7 d · Go back one week">− 7 d</button><button type="button" data-step="7" aria-label="+ 7 d · Go forward one week">+ 7 d</button></div></div>`;
  host.append(plate);
  const q = <T extends HTMLElement = HTMLElement>(s: string) => plate.querySelector<T>(s)!;
  const canvas = q<HTMLCanvasElement>('.cg-canvas'),
    ctx = canvas.getContext('2d')!;
  const choose = q<HTMLSelectElement>('.cg-region'),
    world = q<HTMLSelectElement>('.cg-planet'),
    chooseStar = q<HTMLSelectElement>('.cg-star');
  const range = q<HTMLInputElement>('.cg-range'),
    date = q<HTMLInputElement>('.cg-calendar');
  const emblems = q<HTMLInputElement>('.cg-emblems'),
    rear = q<HTMLInputElement>('.cg-rear');
  const options = Array.from(symbols).sort((a, b) => regionName(a).localeCompare(regionName(b)));
  for (const symbol of options) choose.append(new Option(regionName(symbol), symbol));
  const named = astro.stars
    .filter((s) => s.name)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name) || a.mag - b.mag);
  chooseStar.append(new Option('Choose a catalogue star', ''));
  named.forEach((s, i) =>
    chooseStar.append(
      new Option(s.name + ' · ' + (s.group ?? '') + ' · ' + s.mag.toFixed(1), String(i)),
    ),
  );
  const catalogue = astro.stars.map((star) => ({ star, v: vector(star) })),
    art: Engraving[] = [];
  const abort = new AbortController(),
    { signal } = abort;
  let state: Readonly<AtlasState> = {
    time: OPENING_TIME,
    planet: 'Mars',
    playing: false,
    view: 'all',
    rate: 1,
  };
  let side: Side = 'outside',
    symbol = 'Tau',
    aim: Direction = { ra: 68, dec: 18 },
    selectedStar: Star | null = null,
    sight: Sight | null = null;
  let window: FieldWindow | undefined,
    trail: Span | null = null,
    ink: Drawing | undefined,
    zoom = 1;
  let initialized = false,
    dead = false,
    frameId = 0,
    dirty = true,
    w = 0,
    h = 0,
    dpr = 1;
  const startingSymbol = host.dataset.symbol;
  const sideButtons = q('.cg-side'),
    narrow = matchMedia('(max-width:560px)');
  function arrange() {
    (narrow.matches ? q('.cg-graphic') : q('.cg-reading')).prepend(sideButtons);
  }
  narrow.addEventListener('change', arrange, { signal });
  arrange();
  const tell = (name: string, text: string) => {
    const el = q(name);
    if (el.textContent !== text) el.textContent = text;
  };
  function repaint() {
    dirty = true;
    if (!frameId && !dead && !document.hidden) frameId = requestAnimationFrame(draw);
  }
  function updateReading() {
    const polar = Math.abs(aim.dec) > 89.99999;
    const turn = aim.dec > 0 === (side === 'outside') ? 'counterclockwise' : 'clockwise';
    tell(
      '.cg-explain',
      polar
        ? 'At the ' +
            (aim.dec > 0 ? 'north' : 'south') +
            ' celestial pole, the ' +
            formatRA(aim.ra) +
            ' meridian sets the orientation. Increasing right ascension runs ' +
            turn +
            '.'
        : description[side],
    );
    plate.dataset.side = side;
    plate.dataset.symbol = symbol;
    for (const b of plate.querySelectorAll<HTMLButtonElement>('[data-side]'))
      b.setAttribute('aria-pressed', String(b.dataset.side === side));
    choose.value = symbol;
    world.value = state.planet;
    q<HTMLButtonElement>('[data-cg="planet"]').disabled = !sight;
    const projected = sight ? frame(aim, side).project(vector(sight)) : null;
    plate.dataset.sight = projected ? (projected.z >= 0 ? 'near' : 'far') : 'earth';
    tell(
      '.cg-sight',
      sight
        ? state.planet +
            ' · ' +
            formatRA(sight.ra) +
            '  ' +
            formatDec(sight.dec) +
            ' · ' +
            (projected!.z >= 0 ? 'Near hemisphere' : 'Far hemisphere')
        : 'Earth is the observing point at the centre of the shell.',
    );
    tell(
      '.cg-aim',
      polar
        ? (aim.dec > 0 ? 'North' : 'South') + ' pole · ' + formatRA(aim.ra) + ' meridian'
        : 'Centre  ' + formatRA(aim.ra) + '  ' + formatDec(aim.dec),
    );
    tell(
      '.cg-star-reading',
      selectedStar
        ? starName(selectedStar) +
            ' · ' +
            formatRA(selectedStar.ra) +
            '  ' +
            formatDec(selectedStar.dec) +
            ' · mag ' +
            selectedStar.mag.toFixed(2)
        : '',
    );
    chooseStar.value = selectedStar?.name ? String(named.indexOf(selectedStar)) : '';
    q<HTMLButtonElement>('[data-cg="minus"]').disabled = zoom <= 1.001;
    q<HTMLButtonElement>('[data-cg="plus"]').disabled = zoom >= 1.799;
    date.value = dateOf(state.time);
    date.title = plateFmt.format(state.time) + ' UTC';
    if (window) {
      const start = civil(dateOf(window.start)),
        end = civil(dateOf(window.end));
      range.max = String(Math.round((end - start) / DAY));
      range.value = String(Math.round((civil(dateOf(state.time)) - start) / DAY));
      range.setAttribute('aria-valuetext', plateFmt.format(state.time) + ' UTC');
      const sameYear = new Date(start).getUTCFullYear() === new Date(end).getUTCFullYear();
      tell('.cg-ends span:first-child', (sameYear ? concise : plateFmt).format(start));
      tell('.cg-ends span:last-child', plateFmt.format(end));
      tell(
        '.cg-passage label span',
        sight ? 'Turn the date across this passage' : 'Turn the observation date',
      );
    }
    q<HTMLButtonElement>('[data-step="-7"]').disabled = state.time <= MIN_TIME;
    q<HTMLButtonElement>('[data-step="7"]').disabled = state.time >= MAX_TIME;
  }
  function draw() {
    frameId = 0;
    if (dead || !dirty || document.hidden || w < 1 || h < 1) return;
    dirty = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ink = drawGlobe(ctx, w, h, {
      aim,
      side,
      field: field(symbol)!,
      symbol,
      globeStars: catalogue,
      selectedStar,
      sight,
      planet: state.planet,
      time: state.time,
      trail,
      engravings: art,
      showArt: emblems.checked,
      rearGrid: rear.checked,
      zoom,
    });
    updateReading();
  }
  function resize() {
    const nw = canvas.clientWidth,
      nh = canvas.clientHeight,
      nr = Math.min(2.2, devicePixelRatio || 1);
    if (w === nw && h === nh && nr === dpr) return;
    w = nw;
    h = nh;
    dpr = nr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    repaint();
  }
  function setRegion(s: string, centre = false) {
    const f = field(s);
    if (!f) return;
    symbol = s;
    if (centre) aim = { ...f.centre };
    selectedStar = null;
    repaint();
  }
  function centrePlanet() {
    if (!sight) return;
    setRegion(region(sight.ra, sight.dec).symbol);
    aim = { ra: sight.ra, dec: sight.dec };
    repaint();
  }
  function focusStar(star: Star, centre: boolean) {
    setRegion(region(star.ra, star.dec).symbol);
    selectedStar = star;
    if (centre) aim = { ra: star.ra, dec: star.dec };
    repaint();
  }
  function selectTime(t: number) {
    if (Number.isFinite(t)) {
      actions.pause();
      actions.setTime(clamp(t, MIN_TIME, MAX_TIME));
    }
  }
  function update(next: Readonly<AtlasState>) {
    if (dead) return;
    if (initialized && state.time === next.time && state.planet === next.planet) return;
    state = { ...next };
    sight = astro.sight(next.planet, next.time);
    const fieldTime = fieldFor(next.planet, next.time, window);
    if (fieldTime !== window) {
      window = fieldTime;
      trail = null;
      if (next.planet !== 'Earth') {
        const t = sampleTrail((v) => astro.sight(next.planet, v)!, window.start, window.end);
        trail = {
          points: t.samples.map((s) => ({ t: s.time, v: vector(s) })),
          stations: t.stations.map(vector),
        };
      }
    }
    if (!initialized) {
      if (startingSymbol && symbols.includes(startingSymbol)) setRegion(startingSymbol, true);
      else if (sight) centrePlanet();
      else setRegion('Tau', true);
      initialized = true;
    }
    updateReading();
    repaint();
  }
  for (const b of plate.querySelectorAll<HTMLButtonElement>('[data-side]'))
    b.addEventListener(
      'click',
      () => {
        side = b.dataset.side as Side;
        updateReading();
        repaint();
      },
      { signal },
    );
  choose.addEventListener('change', () => setRegion(choose.value, true), { signal });
  q('[data-cg="region"]').addEventListener('click', () => setRegion(symbol, true), { signal });
  q('[data-cg="planet"]').addEventListener('click', centrePlanet, { signal });
  world.addEventListener(
    'change',
    () => {
      actions.pause();
      actions.setPlanet(world.value as Planet);
    },
    { signal },
  );
  chooseStar.addEventListener(
    'change',
    () => {
      if (chooseStar.value === '') {
        selectedStar = null;
        repaint();
      } else focusStar(named[Number(chooseStar.value)], true);
    },
    { signal },
  );
  for (const el of [emblems, rear]) el.addEventListener('change', repaint, { signal });
  function setZoom(v: number) {
    zoom = clamp(v, 1, 1.8);
    repaint();
  }
  q('[data-cg="plus"]').addEventListener('click', () => setZoom(zoom + 0.2), { signal });
  q('[data-cg="minus"]').addEventListener('click', () => setZoom(zoom - 0.2), { signal });
  for (const b of plate.querySelectorAll<HTMLButtonElement>('[data-step]'))
    b.addEventListener('click', () => selectTime(state.time + Number(b.dataset.step) * DAY), {
      signal,
    });
  function calendar() {
    if (date.value && date.validity.valid) {
      const t = civil(date.value);
      if (t !== state.time) selectTime(t);
    }
  }
  date.addEventListener('input', calendar, { signal });
  date.addEventListener('change', calendar, { signal });
  range.addEventListener(
    'input',
    () => {
      if (window) selectTime(civil(dateOf(window.start)) + Number(range.value) * DAY);
    },
    { signal },
  );
  canvas.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Home') {
        e.preventDefault();
        setZoom(1);
        setRegion(symbol, true);
        return;
      }
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        e.preventDefault();
        setZoom(zoom + (e.key === '-' ? -0.2 : 0.2));
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const step = e.shiftKey ? 30 : 8,
        hand = side === 'outside' ? 1 : -1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        aim = { ...aim, ra: wrap(aim.ra + (e.key === 'ArrowLeft' ? -1 : 1) * step * hand) };
      else aim = { ...aim, dec: clamp(aim.dec + (e.key === 'ArrowUp' ? step : -step), -90, 90) };
      repaint();
    },
    { signal },
  );
  const pointers = new Map<number, { x: number; y: number }>();
  let held: { x: number; y: number; aim: Direction } | null = null,
    dragged = false,
    pinchLength = 0,
    pinchZoom = 1;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const local = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.x, y: e.clientY - rect.y };
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !ink) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      canvas.setPointerCapture(e.pointerId);
      if (pointers.size === 1) {
        held = { ...p, aim: { ...aim } };
        dragged = false;
      } else {
        dragged = true;
        pinchLength = spread();
        pinchZoom = zoom;
      }
      e.preventDefault();
      canvas.focus({ preventScroll: true });
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!pointers.has(e.pointerId) || !ink) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size >= 2 && pinchLength > 0) {
        setZoom((pinchZoom * spread()) / pinchLength);
        return;
      }
      if (!held) return;
      const dx = p.x - held.x,
        dy = p.y - held.y;
      if (Math.hypot(dx, dy) > 4) dragged = true;
      if (dragged) {
        aim = dragAim(held.aim, side, dx / ink.plane.r, dy / ink.plane.r);
        repaint();
      }
    },
    { signal },
  );
  function release(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.delete(e.pointerId);
    if (e.type === 'pointerup' && held && !dragged && ink && !ink.underBrass(p.x, p.y)) {
      const radius = e.pointerType === 'touch' ? 10 : 6;
      const picking = ink.marks.filter(
        (m) =>
          Math.abs(m.x - p.x) <= radius &&
          Math.abs(m.y - p.y) <= radius &&
          !ink!.underBrass(m.x, m.y),
      );
      const nearest = nearestMark(picking, p.x, p.y, radius);
      if (nearest) focusStar(nearest, false);
      else {
        const { cx, cy, r } = ink.plane,
          sky = frame(aim, side).inverse((p.x - cx) / r, (p.y - cy) / r);
        if (sky) setRegion(region(sky.ra, sky.dec).symbol);
      }
    }
    const left = [...pointers.values()][0];
    held = left ? { ...left, aim: { ...aim } } : null;
    pinchLength = 0;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!document.hidden) repaint();
    },
    { signal },
  );
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  void document.fonts.ready.then(repaint);
  void loadEngravings(signal, (v) => {
    art.push(v);
    repaint();
  });
  return {
    update,
    destroy() {
      dead = true;
      cancelAnimationFrame(frameId);
      ro.disconnect();
      abort.abort();
      pointers.clear();
      art.length = 0;
      plate.remove();
    },
  };
};
