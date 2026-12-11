import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME, type MountLeaf } from '../contracts.ts';
import { atMidnight } from '../paperkit/geometry.ts';
import { aspect, calendarWindow, crossing, zones, type SightLine } from './model.ts';
import { edgeDiagram, history, projection } from './engrave.ts';
import './style.css';
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const dateText = (time: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(time);
const face = (b: number) => (Math.abs(b) < 0.005 ? 'Edge-on' : b > 0 ? 'North face' : 'South face');
const degrees = (n: number) =>
  Math.abs(n) < 0.005 ? '0.00°' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(2) + '°';
const clamp = (time: number) => Math.min(MAX_TIME, Math.max(MIN_TIME, time));
const presets = [
  { label: 'South face · 2003', start: '2003-02-01' },
  { label: 'Earth edge · 2009', start: '2009-09-01', who: 'earth' },
  { label: 'North face · 2017', start: '2017-10-16' },
  { label: 'Earth edge · 2025', start: '2025-03-01', who: 'earth' },
  { label: 'Sun edge · 2025', start: '2025-05-01', who: 'sun' },
] as const;
export const mountSaturn: MountLeaf = (host, _astro, actions) => {
  let time = OPENING_TIME,
    atlasTime: number | undefined,
    close = false,
    lifted = false,
    zone = 1,
    ruler = calendarWindow(time, close),
    active = -1,
    chartKey = '';
  const abort = new AbortController(),
    options = { signal: abort.signal };
  host.innerHTML = `<section class="sa"><p class="sa-intro">Watch the icy rings turn from an open ellipse to a line. Earth crosses their plane on one date and sunlight skims their surface on another.</p>
  <div class="sa-presets" role="group" aria-label="Choose a dated Saturn study">${presets.map((p, i) => '<button type="button" data-preset="' + i + '">' + p.label + '</button>').join('')}</div>
  <div class="sa-spread"><div class="sa-plate"><div class="sa-view"></div><div class="sa-captionrow"><button type="button" class="sa-lift" aria-pressed="false">Lift the globe</button><span class="sa-viewnote"></span></div></div>
  <div class="sa-side"><h3>Elevation at Saturn</h3><div class="sa-gauge"></div><dl class="sa-read"></dl><p>The pointers read elevation from Saturn’s equator. Both directions are laid to the right for comparison.</p></div></div>
  <div class="sa-calendar"><div><h3 class="sa-date"></h3><p class="sa-clock"></p></div><form><label>UTC date <input type="date" name="day" min="1800-01-01" max="2050-12-31" required></label><button>Go</button></form></div>
  <div class="sa-history"></div><div class="sa-timebar"><button type="button" data-step="-1" aria-label="Previous day">−1 d</button><input type="range" class="sa-scrub" aria-label="Move the Saturn observation date" step="1"><button type="button" data-step="1" aria-label="Next day">+1 d</button></div>
  <div class="sa-spans"><span class="sa-ends"></span><div role="group" aria-label="Range of date ruler"><button type="button" data-span="orbit">One orbit</button><button type="button" data-span="close">Six months</button></div></div>
  <div class="sa-hunt"><label>Find a crossing by <select name="cross"><option value="earth">Earth</option><option value="sun">the Sun</option></select></label><button type="button" data-cross="-1">‹ Previous crossing</button><button type="button" data-cross="1">Next crossing ›</button></div><p class="sa-message" role="status"></p>
  <div class="sa-zones"><div><h3>Anatomy of the rings</h3><p>Select a zone to mark its inner edge in copper.</p></div><div class="sa-zonebuttons" role="group" aria-label="Inspect a main ring zone">${zones.map((z, i) => '<button type="button" data-zonepick="' + i + '">' + z.name + '</button>').join('')}</div><p class="sa-zonedetail"></p></div>
  <div class="sa-measures"><dl></dl><p class="sa-finding"></p></div>
  <div class="sa-actions"><button type="button" class="sa-home">Return to atlas date</button><button type="button" class="sa-use">Set atlas to Saturn on this date ↗</button></div>
  <details><summary>How to read this plate</summary><p>The ring plane follows Saturn’s IAU north pole. Positive elevation shows its northern face. The position angle of that pole is measured east from true celestial north of date. The chart keeps north up and east left. The far ring passes behind the oblate globe and the near ring crosses in front.</p><p>Dates refer to light arriving at Earth. The pole and direction to the Sun are calculated for the earlier instant when that light left Saturn. Crossing times are estimates. Three model crossings differed by up to 1.41 hours from interpolation of an independent daily JPL table.</p><p>Each annulus is a flat circle rendered at its measured radius. The minor-to-major axis ratio is the absolute sine of Earth’s elevation. The hand colouring identifies structure. It omits shadows, scattering, atmospheric seeing and the tenuous rings outside the C, B and A system. The Cassini Division contains sparse ringlets. The lifted globe is a reduced paper cutout.</p><p><a href="https://pds-rings.seti.org/saturn/saturn_rings_table.html" target="_blank" rel="noreferrer">Ring-Moon Systems Node</a> · <a href="https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc" target="_blank" rel="noreferrer">JPL pole and radii</a> · <a href="https://science.nasa.gov/missions/hubble/hubble-views-saturn-ring-plane-crossing/" target="_blank" rel="noreferrer">Hubble crossing observations</a></p></details></section>`;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const slider = q<HTMLInputElement>('.sa-scrub'),
    field = q<HTMLInputElement>('[name=day]'),
    selector = q<HTMLSelectElement>('[name=cross]');
  function readout(label: string, value: string) {
    return '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  }
  function render() {
    const a = aspect(time),
      z = zones[zone];
    q('.sa-view').innerHTML = projection(a, lifted, zone);
    q('.sa-gauge').innerHTML = edgeDiagram(a);
    q('.sa-viewnote').textContent = lifted
      ? 'Globe lifted from its registered centre.'
      : a.minor < 0.1
        ? face(a.earth) +
          ' from Earth · ' +
          (a.minor < 0.005 ? 'under 0.01' : a.minor.toFixed(2)) +
          '″ high. Dashes locate the plane.'
        : face(a.earth) + ' toward Earth · ' + a.minor.toFixed(2) + '″ across the short axis.';
    q('.sa-lift').setAttribute('aria-pressed', String(lifted));
    q('.sa-lift').textContent = lifted ? 'Seat the globe' : 'Lift the globe';
    q('.sa-read').innerHTML =
      readout('Earth elevation', degrees(a.earth)) + readout('Sun elevation', degrees(a.sun));
    q('.sa-date').textContent = dateText(time);
    q('.sa-clock').textContent =
      new Date(time).toISOString().slice(11, 16) + ' UTC · view from Earth’s centre';
    if (document.activeElement !== field) field.value = iso(time);
    const key = ruler.start + '-' + ruler.end;
    if (chartKey !== key) {
      q('.sa-history').innerHTML = history(ruler.start, ruler.end);
      chartKey = key;
    }
    q('[data-cursor]').setAttribute(
      'transform',
      'translate(' + ((time - ruler.start) / (ruler.end - ruler.start)) * 1000 + ' 0)',
    );
    slider.min = String(ruler.start / DAY);
    slider.max = String(ruler.end / DAY);
    slider.value = String(Math.round(time / DAY));
    slider.setAttribute('aria-valuetext', dateText(time));
    q('.sa-ends').textContent = dateText(ruler.start) + ' — ' + dateText(ruler.end);
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-span]'))
      b.setAttribute('aria-pressed', String((b.dataset.span === 'close') === close));
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-preset]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.preset) === active));
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-zonepick]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.zonepick) === zone));
    q('[data-step="-1"]').toggleAttribute('disabled', time <= MIN_TIME);
    q('[data-step="1"]').toggleAttribute('disabled', time >= MAX_TIME);
    q('.sa-zonedetail').innerHTML =
      '<strong>' +
      z.name +
      ' · ' +
      z.inner.toLocaleString('en-US') +
      '–' +
      z.outer.toLocaleString('en-US') +
      ' km from the centre.</strong> ' +
      z.description;
    q('.sa-measures dl').innerHTML =
      readout('Equatorial globe', a.disc.toFixed(2) + '″') +
      readout('Outer A ring', a.ring.toFixed(2) + '″') +
      readout('Pole position angle', a.pole.toFixed(2) + '°') +
      readout('Earth distance', a.au.toFixed(4) + ' au');
    const geometry =
      Math.abs(a.earth) < 0.08
        ? 'At an Earth crossing, the projected face shrinks to a line. The rings still have a finite thickness. Their edge or a shadow can survive in a telescope.'
        : Math.abs(a.sun) < 0.08
          ? 'Sunlight grazes the rings at Saturn’s equinox. Earth can still see an ellipse while the ring faces receive very little direct sunlight.'
          : Math.sign(a.earth) === Math.sign(a.sun)
            ? 'Earth looks toward the sunlit face of the rings. Their apparent opening follows Earth’s elevation above the ring plane.'
            : 'Earth and the Sun lie on opposite sides of the plane. We look toward the backlit face, where transmitted and scattered light can reach us.';
    q('.sa-finding').textContent =
      geometry + ' Saturn stands ' + a.elongation.toFixed(1) + '° from the Sun in Earth’s sky.';
  }
  function move(next: number, reframe: boolean, mark = -1) {
    time = clamp(next);
    active = mark;
    if (reframe || time < ruler.start || time > ruler.end) ruler = calendarWindow(time, close);
    q('.sa-message').textContent = '';
    render();
  }
  host.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.preset !== undefined) {
        const n = Number(b.dataset.preset),
          p = presets[n],
          start = Date.parse(p.start + 'T00:00:00Z');
        move('who' in p ? (crossing(start, p.who, 1) ?? start) : start, true, n);
        return;
      }
      if (b.dataset.span) {
        close = b.dataset.span === 'close';
        ruler = calendarWindow(time, close);
        render();
        return;
      }
      if (b.dataset.step) {
        move(time + Number(b.dataset.step) * DAY, false);
        return;
      }
      if (b.dataset.cross) {
        const who = selector.value as SightLine,
          next = crossing(time, who, Number(b.dataset.cross) as 1 | -1);
        if (next === null) {
          q('.sa-message').textContent =
            'No further ' +
            (who === 'earth' ? 'Earth' : 'solar') +
            ' crossing lies inside the atlas dates.';
          return;
        }
        move(next, true);
        q('.sa-message').textContent =
          (who === 'earth' ? 'Earth crosses' : 'Sunlight crosses') +
          ' the ring plane on ' +
          dateText(next) +
          '.';
        return;
      }
      if (b.dataset.zonepick !== undefined) {
        zone = Number(b.dataset.zonepick);
        render();
        return;
      }
      if (b.matches('.sa-lift')) {
        lifted = !lifted;
        render();
        return;
      }
      if (b.matches('.sa-home')) {
        move(atlasTime ?? OPENING_TIME, true);
        return;
      }
      if (b.matches('.sa-use')) {
        const chosen = time;
        actions.pause();
        actions.setPlanet('Saturn');
        actions.setTime(chosen);
        host.closest('dialog')?.close();
      }
    },
    options,
  );
  q<HTMLFormElement>('form').addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      const t = atMidnight(field.value);
      if (t === null) {
        q('.sa-message').textContent = 'Enter a UTC date from 1800 through 2050.';
        return;
      }
      move(t, true);
    },
    options,
  );
  slider.addEventListener('input', () => move(Number(slider.value) * DAY, false), options);
  const chart = q('.sa-history');
  function pick(e: PointerEvent) {
    const el = q<SVGSVGElement & HTMLElement>('.sa-timeline svg'),
      b = el.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
    move(Math.round((ruler.start + f * (ruler.end - ruler.start)) / DAY) * DAY, false);
  }
  chart.addEventListener(
    'pointerdown',
    (e) => {
      if (e.isPrimary && e.button === 0 && (e.target as Element).closest('svg')) {
        chart.setPointerCapture(e.pointerId);
        pick(e);
      }
    },
    options,
  );
  chart.addEventListener(
    'pointermove',
    (e) => {
      if (chart.hasPointerCapture(e.pointerId)) pick(e);
    },
    options,
  );
  render();
  return {
    update(state) {
      if (atlasTime !== state.time) {
        atlasTime = state.time;
        move(state.time, true);
      }
    },
    destroy() {
      abort.abort();
      host.replaceChildren();
    },
  };
};
