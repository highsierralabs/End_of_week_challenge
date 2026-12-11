import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
import type { AtlasState, MountLeaf, Planet, Star } from '../contracts.ts';
import {
  clampTime,
  fieldFor,
  findStation,
  motionReading,
  nearestTime,
  sampleTrail,
  separationDegrees,
} from './model.ts';
import type { FieldWindow, Point, SkyPoint } from './model.ts';
import { fullDate, ink } from './engrave.ts';
import { closestStar, moveSight, printEarth, printTrail } from './drawing.ts';
import type { Drawing } from './drawing.ts';
import { motionName, motionNote, rateText, timeStamp } from './reading.ts';
import { mountRuler, rulerHTML } from './ruler.ts';
import './chart.css';

let serial = 0;

function setText(el: Element, value: string) {
  if (el.textContent !== value) el.textContent = value;
}
function wideHTML(id: string) {
  return `<div class="sky-bench">
    ${rulerHTML(id)}
    <p class="sky-motion-note"></p>
    <div class="sky-star-rule">
      <label for="${id}-star">Measure to a star</label>
      <select id="${id}-star" class="sky-star-select" aria-describedby="${id}-angle"></select>
      <span id="${id}-angle" class="sky-angle"></span>
    </div>
    <details class="sky-method"><summary>Reading the plate</summary>
      <p>Each diamond marks a reversal in apparent ecliptic longitude. A sight within twelve hours of one reads “near station.” The grid gives right ascension and declination on fixed J2000 axes. The date ruler holds the stars in place across this passage.</p>
      <p>Select a point on the dated line to visit it. Choose a named star on the plate or in the list to measure its angular distance from the planet along a great circle. Stars stay at their catalogue positions throughout the atlas. “Mag” gives the star’s apparent visual magnitude.</p>
    </details>
  </div>`;
}

export const mountChart: MountLeaf = (host, astro, actions) => {
  const id = 'atlas-sky-' + ++serial;
  const wide = Boolean(host.closest('.chart-dialog'));
  const sheet = document.createElement('section');
  sheet.className = 'sky-leaf' + (wide ? ' sky-wide' : '');
  sheet.setAttribute('aria-label', 'Geocentric star chart');
  sheet.innerHTML = `
    <div class="sky-window"><svg class="sky-plate" role="img"></svg><span class="sky-tooltip" hidden></span></div>
    <div class="sky-reading"><time></time><span class="sky-motion"></span></div>
    <div class="sky-legend"><span><i class="sky-solid"></i> Past</span><span><i class="sky-dashed"></i> Future</span><span><i class="sky-diamond"></i> Station</span></div>
    ${wide ? wideHTML(id) : ''}
    <div class="sky-stations"><button type="button" data-dir="-1" aria-label="‹ Earlier station · Find previous planetary station">‹ Earlier station</button><button type="button" data-dir="1" aria-label="Later station › · Find next planetary station">Later station ›</button></div>
    <button class="sky-earth-action" type="button" hidden>Sight Mars from Earth →</button>
    <span class="sky-announcement sky-status" role="status"></span>`;
  host.append(sheet);
  const root = sheet.querySelector<SVGSVGElement>('.sky-plate')!;
  const window = sheet.querySelector<HTMLElement>('.sky-window')!;
  const tooltip = sheet.querySelector<HTMLElement>('.sky-tooltip')!;
  const reading = sheet.querySelector<HTMLElement>('.sky-reading')!;
  const dateFace = reading.querySelector('time')!;
  const motionFace = reading.querySelector<HTMLElement>('.sky-motion')!;
  const legend = sheet.querySelector<HTMLElement>('.sky-legend')!;
  const stations = sheet.querySelector<HTMLElement>('.sky-stations')!;
  const announcement = sheet.querySelector<HTMLElement>('.sky-status')!;
  const earthAction = sheet.querySelector<HTMLButtonElement>('.sky-earth-action')!;
  const bench = sheet.querySelector<HTMLElement>('.sky-bench');
  const note = sheet.querySelector<HTMLElement>('.sky-motion-note');
  const starSelect = sheet.querySelector<HTMLSelectElement>('.sky-star-select');
  const angle = sheet.querySelector<HTMLElement>('.sky-angle');
  const abort = new AbortController();
  const { signal } = abort;
  const ruler = wide ? mountRuler(sheet, actions, signal) : undefined;
  let state: Readonly<AtlasState> | undefined;
  let lastPlanet: Planet | undefined,
    previousTime = NaN;
  let field: FieldWindow | undefined,
    lastKey = '',
    drawing: Drawing | undefined;
  let width = 0,
    height = 0;
  let cachedRead = new Map<number, SkyPoint>();
  let pointerStart: Point | undefined, star: Star | undefined;
  let blockedDirection: 1 | -1 | 0 = 0;

  const read = (time: number): SkyPoint => {
    const cached = cachedRead.get(time);
    if (cached) return cached;
    const value = astro.sight(state!.planet, time);
    if (!value) throw new Error('The observing place has no geocentric sight.');
    if (cachedRead.size > 1800) cachedRead = new Map();
    cachedRead.set(time, value);
    return value;
  };
  function hideHover() {
    tooltip.hidden = true;
    drawing?.hover.setAttribute('visibility', 'hidden');
  }
  function updateStarList() {
    if (!starSelect || !drawing) return;
    const names = drawing.names.slice().sort((a, b) => a.star.name.localeCompare(b.star.name));
    if (!names.some((s) => s.star === star)) star = undefined;
    starSelect.replaceChildren(
      new Option(names.length ? 'Choose a reference…' : 'No named star in this field', ''),
    );
    for (const p of names) starSelect.add(new Option(p.star.name, p.star.name));
    starSelect.disabled = !names.length;
    starSelect.value = star?.name ?? '';
  }
  function print() {
    if (!state || width < 60 || height < 60) return;
    const { planet, time } = state;
    field = fieldFor(planet, time, field);
    const key = [planet, field.start, width, height].join('/');
    if (key !== lastKey) {
      hideHover();
      if (planet !== lastPlanet) {
        cachedRead.clear();
        lastPlanet = planet;
        star = undefined;
        ruler?.stop();
      }
      lastKey = key;
      drawing = undefined;
      root.replaceChildren();
      root.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const earth = planet === 'Earth';
      for (const el of [stations, legend, reading, bench]) if (el) el.hidden = earth;
      earthAction.hidden = !earth;
      if (earth) {
        printEarth(root, width, height);
        root.setAttribute(
          'aria-label',
          'Earth is the observing place. Choose another planet to plot it among the stars.',
        );
        return;
      }
      const trail = sampleTrail(read, field.start, field.end);
      drawing = printTrail(root, id, width, height, trail, astro.stars);
      updateStarList();
    }
    if (!drawing) return;
    const where = read(time);
    moveSight(drawing, time, where, star);
    const { motion, rate, station } = motionReading(read, time, drawing.trail.stations);
    const words = motionName(motion),
      dated = fullDate.format(time);
    setText(dateFace, dated);
    dateFace.dateTime = new Date(time).toISOString();
    dateFace.title = timeStamp(time);
    setText(motionFace, words);
    motionFace.dataset.motion = motion;
    const rateWords = rateText(rate);
    motionFace.title =
      (station ? 'Within twelve hours of a station. ' : '') +
      'Apparent ecliptic longitude changes by ' +
      rateWords +
      '.';
    const label = `${planet} from Earth on ${dated}. ${words} in ecliptic longitude. Dated track from ${fullDate.format(field.start)} to ${fullDate.format(field.end)}. East is left and north is up.`;
    if (root.getAttribute('aria-label') !== label) root.setAttribute('aria-label', label);
    if (note)
      setText(
        note,
        motionNote(planet, motion, station) + ' Longitude changes by ' + rateWords + '.',
      );
    if (angle) {
      angle.hidden = !star;
      if (star)
        setText(
          angle,
          separationDegrees(where, star).toFixed(2) +
            '° from ' +
            planet +
            ' · mag ' +
            star.mag.toFixed(2),
        );
    }
    ruler?.update(field, time, dated + ', ' + words);
  }
  function resize() {
    const w = window.clientWidth,
      h = window.clientHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    print();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(window);
  // A last lettering pass after font load makes the collision boxes match the drawn names.
  document.fonts.ready.then(() => {
    if (!signal.aborted) {
      lastKey = '';
      print();
    }
  });
  earthAction.addEventListener('click', () => actions.setPlanet('Mars'), { signal });
  stations.addEventListener(
    'click',
    (ev) => {
      const button = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-dir]');
      if (!state || !button || !stations.contains(button)) return;
      const direction = Number(button.dataset.dir) === 1 ? 1 : -1;
      ruler?.stop();
      actions.pause();
      const station = findStation(read, state.time, direction);
      if (station) {
        actions.setTime(station.time);
        announcement.textContent =
          state.planet +
          ' begins ' +
          (station.after === 'direct' ? 'eastward' : 'westward') +
          ' motion on ' +
          timeStamp(station.time) +
          '.';
      } else {
        blockedDirection = direction;
        button.disabled = true;
        announcement.textContent =
          'No ' + (direction > 0 ? 'later' : 'earlier') + ' station in the supported date range.';
        tooltip.textContent = announcement.textContent;
        tooltip.hidden = false;
      }
    },
    { signal },
  );
  function chooseStar(value: string) {
    if (!drawing || !starSelect) return;
    star = drawing.names.find((p) => p.star.name === value)?.star;
    starSelect.value = star?.name ?? '';
    print();
    announcement.textContent = star
      ? star.name + ', ' + angle?.textContent
      : 'Reference star cleared.';
  }
  starSelect?.addEventListener('change', () => chooseStar(starSelect.value), { signal });
  function pointerPoint(e: PointerEvent): Point | undefined {
    const matrix = root.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
  }
  function choose(e: PointerEvent, commit: boolean) {
    if (!drawing || !state) return;
    const p = pointerPoint(e);
    if (!p) return;
    const touch = e.pointerType === 'touch';
    const choice = nearestTime(drawing.points, p);
    const nearStar = wide ? closestStar(drawing.names, p, touch ? 15 : 9) : undefined;
    const pickStar = nearStar && Math.hypot(nearStar.x - p.x, nearStar.y - p.y) < choice.distance;
    if (!pickStar && choice.distance > (touch ? 23 : 14)) {
      hideHover();
      return;
    }
    if (commit) {
      hideHover();
      if (pickStar) {
        chooseStar(nearStar.star.name);
        return;
      }
      ruler?.stop();
      actions.pause();
      actions.setTime(clampTime(choice.time));
      return;
    }
    const at = pickStar ? nearStar.star : read(choice.time);
    const q = drawing.projection.project(at.ra, at.dec);
    drawing.hover.setAttribute('transform', `translate(${ink(q.x)} ${ink(q.y)})`);
    drawing.hover.setAttribute('visibility', 'visible');
    tooltip.textContent = pickStar
      ? nearStar.star.name + ' · measure from here'
      : fullDate.format(choice.time) + ' · select to visit';
    tooltip.hidden = false;
  }
  root.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse' && e.buttons === 0) choose(e, false);
    },
    { signal },
  );
  root.addEventListener('pointerleave', hideHover, { signal });
  root.addEventListener(
    'pointercancel',
    () => {
      pointerStart = undefined;
      hideHover();
    },
    { signal },
  );
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.isPrimary && e.button === 0) pointerStart = { x: e.clientX, y: e.clientY };
    },
    { signal },
  );
  root.addEventListener(
    'pointerup',
    (e) => {
      if (
        e.isPrimary &&
        pointerStart &&
        Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y) < 8
      )
        choose(e, true);
      pointerStart = undefined;
    },
    { signal },
  );
  resize();
  return {
    update(next) {
      if (next.time !== previousTime || next.planet !== lastPlanet) {
        previousTime = next.time;
        blockedDirection = 0;
        announcement.textContent = '';
        hideHover();
      }
      state = next;
      for (const b of stations.querySelectorAll<HTMLButtonElement>('button')) {
        const dir = Number(b.dataset.dir);
        b.disabled =
          dir === blockedDirection ||
          (dir < 0 ? state.time <= MIN_TIME + DAY / 24 : state.time >= MAX_TIME - DAY / 24);
      }
      print();
    },
    destroy() {
      abort.abort();
      observer.disconnect();
      sheet.remove();
      drawing = undefined;
      cachedRead.clear();
    },
  };
};
