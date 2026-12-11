import type { MountLeaf } from '../contracts.ts';
import { almanac } from './almanac.ts';
import {
  chartCenter,
  chartTransform,
  limbGlass,
  sidePlate,
  skyPlate,
  type Aspect,
  type Field,
} from './engraving.ts';
import {
  closestTrackTime,
  dayLabel,
  discAt,
  encounters,
  eventMarks,
  orbitSamples,
  positionAngle,
  separationText,
  stateOfDisc,
  timeLabel,
  type EncounterId,
} from './model.ts';
import './style.css';

let count = 0;
const activeLabel = (index: number) =>
  [
    'First touch · I',
    'Fully inside · II',
    'Closest approach',
    'Leaving the limb · III',
    'Last touch · IV',
  ][index];
export const mountTransit: MountLeaf = (host, astro) => {
  const id = 'solar-transit-' + ++count,
    listeners = new AbortController(),
    dialog = host.closest('dialog');
  let encounter = encounters.venus2012,
    marks = eventMarks(encounter),
    sampleOrbit = orbitSamples(astro, encounter),
    time = marks[2].time;
  let field: Field = 'sun',
    aspect: Aspect = 'edge',
    measure = false,
    timer: number | undefined,
    lastTick = 0,
    skyPointer: number | null = null;
  const remembered = new Map<EncounterId, number>();
  host.innerHTML = `<section class="tr-bench" aria-label="Solar transit instrument">
    <div class="tr-editions" aria-label="Encounter">${Object.values(encounters)
      .map((e) => `<button type="button" data-encounter="${e.id}">${e.label}</button>`)
      .join('')}</div>
    <header class="tr-intro"><div><h3 data-tr="heading"></h3><p data-tr="story"></p></div><div class="tr-local"><span>Geocentric clock</span><b data-tr="clock"></b><small data-tr="day"></small></div></header>
    <div class="tr-spread">
      <section class="tr-primary" aria-label="Projected sky">
        <div class="tr-paper" data-tr="sky"></div>
        <div class="tr-fields"><span>Sky field</span><button type="button" data-view="sun">Solar disc</button><button type="button" data-view="wide">Wider sky</button><button type="button" data-tr="measure">Measure</button></div>
        <p class="tr-legend">North up · east left. The dotted track lies ahead. Drag the track to move the clock.</p>
      </section>
      <section class="tr-reading" aria-label="Contact glass">
        <h4>The contact glass</h4>
        <div class="tr-detail"><div data-tr="glass"></div><div class="tr-register"><strong data-tr="phase"></strong><span data-tr="separation"></span><span data-tr="multiple"></span><span data-tr="bearing"></span></div></div>
        <p class="tr-observe" data-tr="observe"></p>
      </section>
    </div>
    <section class="tr-time" aria-label="Transit clock controls">
      <div class="tr-controls">
        <button type="button" data-tr="prev" aria-label="Step back">−</button><button type="button" class="tr-play" data-tr="play">Play passage</button><button type="button" data-tr="next" aria-label="Step forward">+</button>
        <label>Step <select data-tr="step" aria-label="Clock step"><option value="1000">1 second</option><option value="60000" selected>1 minute</option><option value="600000">10 minutes</option><option value="3600000">1 hour</option></select></label>
        <label>Speed <select data-tr="speed" aria-label="Passage speed"><option value="1">Real time</option><option value="60">1 min/s</option><option value="600" selected>10 min/s</option><option value="3600">1 hour/s</option><option value="14400">4 hours/s</option></select></label>
      </div>
      <label class="tr-scale"><input type="range" data-tr="scrub" min="0" step="1" aria-label="Passage time"><span data-tr="begin"></span><span data-tr="end"></span></label>
    </section>
    <div class="tr-contacts" data-tr="marks" aria-label="Jump to contact or closest approach"></div>
    <details class="tr-fold"><summary>Why did the paths meet?</summary>
      <div class="tr-inside"><div><div class="tr-geometry" data-tr="geometry"></div>
        <div class="tr-aspects"><button type="button" data-aspect="top">From above</button><button type="button" data-aspect="edge">Edge-on</button></div></div>
        <div><p data-tr="why"></p><p class="tr-legend" data-tr="orbitnote"></p><button type="button" data-tr="nodes" class="tr-link">Try the orbital planes study ↗</button></div></div>
    </details>
    <details class="tr-check"><summary>Contact times &amp; almanac checks</summary><div data-tr="check"></div></details>
  </section>`;
  const get = <T extends HTMLElement = HTMLElement>(key: string) =>
    host.querySelector<T>(`[data-tr="${key}"]`)!;
  const write = (key: string, value: string) => {
    get(key).textContent = value;
  };
  const fold = host.querySelector<HTMLDetailsElement>('.tr-fold')!;
  function renderOrbit() {
    get('geometry').innerHTML = sidePlate(astro, encounter, time, aspect, sampleOrbit, id + '-orb');
    const lat = astro.orbit(encounter.planet, time).lat;
    write(
      'orbitnote',
      `The planet is ${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'north' : 'south'} of the J2000 ecliptic. Brass pins mark the crossings of the sampled orbital track. The red ray runs from Earth to the planet.`,
    );
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-aspect]'))
      b.setAttribute('aria-pressed', String(b.dataset.aspect === aspect));
  }
  function draw() {
    const d = discAt(encounter, time),
      miss = encounter.id === 'venus2025',
      exact = marks.findIndex((m) => Math.abs(time - m.time) < 1000);
    const status = exact >= 0 ? (miss ? 'Closest approach' : activeLabel(exact)) : stateOfDisc(d);
    write('clock', timeLabel(time, true) + ' UTC');
    write('day', dayLabel(Math.round(time / 1000) * 1000));
    write('phase', status);
    write('separation', separationText(d.separation) + ' from solar centre');
    write('multiple', (d.separation / d.sun).toFixed(2) + ' solar radii');
    write(
      'bearing',
      measure ? 'Position angle ' + positionAngle(d).toFixed(1) + '° east from north' : '',
    );
    get('measure').setAttribute('aria-pressed', String(measure));
    get('sky').innerHTML = skyPlate(encounter, time, d, field, marks, id + '-sky', measure);
    get('glass').innerHTML = limbGlass(d, id + '-glass', miss);
    let explanation = '';
    if (miss)
      explanation =
        'Venus lies far beyond the solar limb. The ring in the wider field locates the planet. The glass enlarges its geometric outline.';
    else if (time < marks[0].time)
      explanation =
        'Follow the ink track toward the edge of the Sun. First touch begins when the planet’s outer edge meets the solar limb.';
    else if (time <= marks[1].time)
      explanation =
        'The glass follows the planet as it enters. At second contact the last edge of its round silhouette has passed inside the Sun.';
    else if (time < marks[3].time)
      explanation =
        'Both limbs of the planet lie inside the solar disc. The shortest centre-to-centre line occurs at closest approach.';
    else if (time <= marks[4].time)
      explanation =
        'At third contact the leading edge reaches the solar limb. At last touch the two discs separate.';
    else
      explanation =
        'The silhouette has left the Sun. Return to the final two contacts to compare the tangencies.';
    write('observe', explanation);
    const slider = get<HTMLInputElement>('scrub');
    slider.value = String(Math.round((time - encounter.first) / 1000));
    slider.setAttribute('aria-valuetext', dayLabel(time) + ' ' + timeLabel(time, true) + ' UTC');
    get<HTMLButtonElement>('prev').disabled = time <= encounter.first;
    get<HTMLButtonElement>('next').disabled = time >= encounter.last;
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-mark]'))
      b.setAttribute(
        'aria-pressed',
        String(Math.abs(time - marks[Number(b.dataset.mark)].time) < 1000),
      );
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-view]'))
      b.setAttribute('aria-pressed', String(b.dataset.view === field));
    if (fold.open) renderOrbit();
  }
  function fixed() {
    const miss = encounter.id === 'venus2025';
    for (const button of host.querySelectorAll<HTMLButtonElement>('[data-encounter]'))
      button.setAttribute('aria-pressed', String(button.dataset.encounter === encounter.id));
    write('heading', encounter.heading);
    write('story', encounter.story);
    write('begin', dayLabel(encounter.first) + ' · ' + timeLabel(encounter.first));
    write('end', dayLabel(encounter.last) + ' · ' + timeLabel(encounter.last));
    get<HTMLInputElement>('scrub').max = String((encounter.last - encounter.first) / 1000);
    const jump = (cmd: string, title: string, t: number) =>
      `<button type="button" data-tr="${cmd}"><span>·</span><strong>${title}</strong><small>${dayLabel(t)}</small></button>`;
    get('marks').innerHTML =
      (miss ? jump('first', 'First date', encounter.first) : '') +
      marks
        .map(
          (m, i) =>
            `<button type="button" data-mark="${i}" title="${dayLabel(m.time)} · ${timeLabel(m.time, true)} UTC"><span>${m.id === 'mid' ? '◇' : m.id}</span><strong>${m.title}</strong><small>${timeLabel(m.time, true)} UTC</small></button>`,
        )
        .join('') +
      (miss ? jump('last', 'Last date', encounter.last) : '');
    write(
      'why',
      miss
        ? 'Seen from above, Venus passes between Earth and the Sun. Turn the sheet edge-on to see the planet above Earth’s line of sight. At this conjunction it is far from either node.'
        : 'The orbital paths line up in longitude, and the planet is near a node where it crosses the ecliptic. Turn the sheet edge-on to compare its height with the Earth–Sun line.',
    );
    fold.querySelector('summary')!.textContent = miss
      ? 'Why did the paths miss?'
      : 'Why did the paths meet?';
    const method =
      '<p>The Sun-centred sky chart uses airless apparent directions and angular diameters from JPL Horizons, viewed from Earth’s centre. North follows the true equator of date. The contact glass keeps the planet centred and uses the same angular scale for both bodies. Stipple and hatching are illustrations.</p>';
    const note =
      '<p>The separate orbital diagram uses geometric heliocentric positions in the J2000 ecliptic. Its enlarged symbols and edge-on height help explain the alignment. Contacts are solved from the angular discs on the sky chart.</p>';
    if (!miss) {
      const ref = almanac[encounter.id as 'venus2012' | 'mercury2019'];
      const rows = marks
        .map((m, i) => {
          const reference = Date.parse(ref.phases[i]),
            diff = (m.time - reference) / 1000;
          return `<tr><th>${m.title}</th><td>${timeLabel(m.time, true)}</td><td>${timeLabel(reference, true)}</td><td>${diff >= 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)} s</td></tr>`;
        })
        .join('');
      get('check').innerHTML =
        method +
        `<p>The US Naval Observatory’s published tables give provisional Universal Time. We compare those values directly to this UTC model clock. The columns are rounded to seconds. Differences use the underlying values.</p><div class="tr-table"><table><thead><tr><th>Event</th><th>Plate UTC</th><th>Almanac UT</th><th>Difference</th></tr></thead><tbody>${rows}</tbody></table></div><p>Least separation in the almanac is ${ref.offset.toFixed(1)}″. <a href="${ref.url}" target="_blank" rel="noreferrer">USNO geocentric phase table</a> · <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons</a></p>` +
        note;
    } else {
      const d = discAt(encounter, marks[0].time);
      get('check').innerHTML =
        method +
        `<p>Over this four-day interval, the least separation is ${separationText(d.separation)}. At that moment the combined angular radii span ${separationText(d.sun + d.planet)}. The discs remain separate throughout the encounter. <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons</a></p>` +
        note;
    }
  }
  function stop() {
    window.clearInterval(timer);
    timer = undefined;
    write('play', 'Play passage');
    get('play').setAttribute('aria-pressed', 'false');
  }
  function move(to: number) {
    time = Math.max(encounter.first, Math.min(encounter.last, to));
    draw();
  }
  function start() {
    if (timer !== undefined) {
      stop();
      return;
    }
    if (time >= encounter.last) move(encounter.first);
    lastTick = performance.now();
    write('play', 'Pause passage');
    get('play').setAttribute('aria-pressed', 'true');
    timer = window.setInterval(() => {
      if (document.hidden || (dialog && !dialog.open)) {
        stop();
        return;
      }
      const now = performance.now(),
        dt = Math.min(250, now - lastTick);
      lastTick = now;
      move(time + dt * Number(get<HTMLSelectElement>('speed').value));
      if (time >= encounter.last) stop();
    }, 80);
  }
  host.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      if (b.dataset.tr === 'play') {
        start();
        return;
      }
      stop();
      if (b.dataset.encounter) {
        const key = b.dataset.encounter as EncounterId;
        remembered.set(encounter.id, time);
        encounter = encounters[key];
        marks = eventMarks(encounter);
        sampleOrbit = orbitSamples(astro, encounter);
        time = remembered.get(key) ?? marks.find((m) => m.id === 'mid')!.time;
        const miss = key === 'venus2025';
        field = miss ? 'wide' : 'sun';
        get<HTMLSelectElement>('step').value = String(miss ? 3600000 : 60000);
        get<HTMLSelectElement>('speed').value = String(miss ? 14400 : 600);
        fixed();
        draw();
        return;
      }
      if (b.dataset.view) {
        field = b.dataset.view as Field;
        draw();
        return;
      }
      if (b.dataset.tr === 'measure') {
        measure = !measure;
        draw();
        return;
      }
      if (b.dataset.tr === 'first' || b.dataset.tr === 'last') {
        move(b.dataset.tr === 'first' ? encounter.first : encounter.last);
        return;
      }
      if (b.dataset.aspect) {
        aspect = b.dataset.aspect as Aspect;
        renderOrbit();
        return;
      }
      if (b.dataset.mark !== undefined) {
        move(marks[Number(b.dataset.mark)].time);
        return;
      }
      if (b.dataset.tr === 'prev' || b.dataset.tr === 'next') {
        move(
          time + Number(get<HTMLSelectElement>('step').value) * (b.dataset.tr === 'prev' ? -1 : 1),
        );
        return;
      }
      if (b.dataset.tr === 'nodes')
        host.dispatchEvent(
          new CustomEvent('atlas-orbital-planes', {
            bubbles: true,
            detail: { planet: encounter.planet },
          }),
        );
    },
    { signal: listeners.signal },
  );
  get('scrub').addEventListener(
    'input',
    () => {
      stop();
      move(encounter.first + get<HTMLInputElement>('scrub').valueAsNumber * 1000);
    },
    { signal: listeners.signal },
  );
  const sky = get('sky');
  function pick(event: PointerEvent) {
    const matrix = sky.querySelector('svg')?.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const { scale } = chartTransform(discAt(encounter, time), field);
    return closestTrackTime(
      encounter,
      (chartCenter.x - p.x) / scale,
      (chartCenter.y - p.y) / scale,
    );
  }
  sky.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || skyPointer !== null) return;
      const value = pick(e);
      if (value === undefined) return;
      stop();
      e.preventDefault();
      skyPointer = e.pointerId;
      sky.setPointerCapture(e.pointerId);
      move(value);
    },
    { signal: listeners.signal },
  );
  sky.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === skyPointer) {
        const value = pick(e);
        if (value !== undefined) move(value);
      }
    },
    { signal: listeners.signal },
  );
  sky.addEventListener(
    'lostpointercapture',
    () => {
      skyPointer = null;
    },
    { signal: listeners.signal },
  );
  fold.addEventListener(
    'toggle',
    () => {
      if (fold.open) renderOrbit();
    },
    { signal: listeners.signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal: listeners.signal },
  );
  dialog?.addEventListener('close', stop, { signal: listeners.signal });
  fixed();
  draw();
  stop();
  return {
    update() {
      /* This historical plate keeps its own clock. */
    },
    destroy() {
      stop();
      listeners.abort();
      host.replaceChildren();
    },
  };
};
