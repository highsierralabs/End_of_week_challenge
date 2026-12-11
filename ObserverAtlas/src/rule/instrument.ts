import {
  PLANETS,
  type Astronomy,
  type AtlasActions,
  type AtlasState,
  type Planet,
} from '../contracts.ts';
import { bearingChange } from '../sightline/model.ts';
import { paperMap } from '../loupe/measure.ts';
import type { Quad, XY } from '../tabletop/projection.ts';
import { ground, inked } from './engrave.ts';
import type { Held } from './engrave.ts';
import { layout, dragFraction, type Geometry } from './model.ts';
import './rule.css';

const ns = 'http://www.w3.org/2000/svg',
  shortDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export function openRule(
  astro: Astronomy,
  actions: AtlasActions,
  getState: () => Readonly<AtlasState>,
  button: HTMLButtonElement,
) {
  const svg = document.querySelector<SVGSVGElement>('#wheel')!,
    views = document.querySelector<HTMLElement>('.plate-tools .views')!,
    tray = views.closest<HTMLElement>('.plate-tools')!;
  const all = views.querySelector('#all')!,
    inner = views.querySelector('#inner')!;
  const originalLabel = svg.getAttribute('aria-label') || '',
    ordinary = [
      ...svg.querySelectorAll<SVGElement>(
        '#oa-tracks,#oa-collars,#oa-arms,#oa-globes,#oa-labels,.oa-sun',
      ),
    ];
  const paperLabel = document.querySelector<HTMLElement>('.solar .plate-top span:last-child'),
    oldTitle = paperLabel?.textContent ?? 'Heliocentric';
  const caption = document.querySelector<HTMLElement>('.solar .plate-caption i'),
    oldCaption = caption?.textContent ?? 'Turn the rim to move through time.';
  let layer: SVGGElement | null = null,
    drawing: SVGGElement | null = null,
    panel: HTMLElement | null = null,
    fraction = 0,
    g: Geometry | null = null,
    lastTime = NaN,
    lastBody: Planet | null = null;
  let recorded: (Held & { time: number }) | null = null,
    abort: AbortController | null = null;
  const changed = () => svg.dispatchEvent(new CustomEvent('atlas-rule-change', { bubbles: true }));
  const ctrl = <T extends HTMLElement = HTMLElement>(s: string) => panel!.querySelector<T>(s)!;
  function update(state: Readonly<AtlasState>) {
    if (!layer || !drawing || !panel) return;
    all.setAttribute('aria-pressed', 'false');
    inner.setAttribute('aria-pressed', 'false');
    if (lastTime !== state.time || lastBody !== state.planet || !g) {
      if (lastBody !== state.planet) {
        recorded = null;
        fraction = 0;
      }
      g = layout(astro, state);
      lastTime = state.time;
      lastBody = state.planet;
    }
    drawing.innerHTML = inked(g, fraction, recorded);
    layer.dataset.sunRadius = String(g.sun.radius);
    if (g.witness && g.bearing !== null) {
      layer.dataset.bearing = String(g.bearing);
      layer.dataset.witnessX = String(g.witness.x);
      layer.dataset.witnessY = String(g.witness.y);
    } else {
      delete layer.dataset.bearing;
      delete layer.dataset.witnessX;
      delete layer.dataset.witnessY;
    }
    const value = g.bearing === null ? 'No bearing' : g.bearing.toFixed(2) + '°';
    const sight = g.bearing === null ? null : astro.sight(state.planet, state.time);
    ctrl<HTMLSelectElement>('[name=rule-target]').value = state.planet;
    const offset = sight && g.bearing !== null ? bearingChange(g.bearing, sight.lon)! * 3600 : 0;
    ctrl('.sr-value').textContent = value;
    ctrl('.sr-compared').textContent = sight
      ? 'Apparent chart · ' +
        sight.lon.toFixed(3) +
        '° (' +
        Math.abs(offset).toFixed(1) +
        '″ ' +
        (offset < 0 ? 'west' : 'east') +
        ' of the rule)'
      : state.planet === 'Earth'
        ? 'Earth is the observer. Choose another world for a sight.'
        : 'The projected centres coincide. Longitude is undefined.';
    const slider = ctrl<HTMLInputElement>('[type=range]');
    slider.value = String(Math.round(fraction * 100));
    slider.disabled = g.bearing === null;
    slider.setAttribute(
      'aria-valuetext',
      fraction === 0
        ? 'Through Earth'
        : fraction === 1
          ? 'Through the Sun'
          : Math.round(fraction * 100) + ' percent of the transfer',
    );
    const pin = ctrl<HTMLButtonElement>('.sr-pin');
    pin.disabled = g.bearing === null;
    pin.textContent = recorded ? 'Clear pin' : 'Pin bearing';
    pin.setAttribute('aria-pressed', String(!!recorded));
    if (recorded && g.bearing !== null) {
      const delta = bearingChange(recorded.bearing, g.bearing)!;
      ctrl('.sr-pin-note').textContent =
        'Open marks · ' +
        recorded.bearing.toFixed(2) +
        '° on ' +
        shortDate.format(recorded.time) +
        ' · ' +
        Math.abs(delta).toFixed(2) +
        '° ' +
        (Math.abs(delta) < 0.005 ? 'change' : delta < 0 ? 'west' : 'east');
    } else ctrl('.sr-pin-note').textContent = '';
    ctrl<HTMLElement>('.sr-transfer').hidden = g.bearing === null;
    svg.setAttribute(
      'aria-label',
      'Earth sight on a true projected AU scale. ' +
        (sight
          ? state.planet + ' geometric longitude ' + value + '.'
          : g.target
            ? 'The projected centres coincide.'
            : 'Earth is the observer.') +
        ' Turn the calendar rim to change date.',
    );
  }
  function open() {
    if (layer) return;
    fraction = 0;
    recorded = null;
    g = null;
    lastTime = NaN;
    lastBody = null;
    abort = new AbortController();
    const options = { signal: abort.signal };
    for (const el of ordinary) el.style.display = 'none';
    layer = document.createElementNS(ns, 'g');
    layer.id = 'oa-rule';
    layer.setAttribute('pointer-events', 'none');
    layer.innerHTML =
      ground() +
      '<g class="sr-ink"></g><g class="sr-pose" aria-hidden="true">' +
      [
        [40, 40],
        [600, 40],
        [600, 600],
        [40, 600],
      ]
        .map(
          ([x, y]) => '<rect x="' + x + '" y="' + y + '" width=".002" height=".002" fill="none"/>',
        )
        .join('') +
      '</g>';
    drawing = layer.querySelector('.sr-ink');
    svg.insertBefore(layer, svg.querySelector('.dial-target'));
    svg.classList.add('sr-active');
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-controls', 'rule-reading');
    if (paperLabel) paperLabel.textContent = 'Ecliptic sighting sheet';
    if (caption)
      caption.textContent = 'Wind the dated rim. Read the red witness on the fixed compass.';
    panel = document.createElement('section');
    panel.id = 'rule-reading';
    panel.className = 'sr-panel';
    panel.setAttribute('aria-label', 'Earth sight rule');
    panel.innerHTML = `<div class="sr-reading"><label>From Earth to <select name="rule-target" aria-label="Sighting rule target">${PLANETS.map((p) => '<option>' + p + '</option>').join('')}</select></label><div><small>Geometric longitude</small><output class="sr-value"></output></div><button type="button" class="sr-pin">Pin bearing</button></div>
      <div class="sr-transfer"><label for="sr-slide">Slide the alidade</label><span>Earth</span><input type="range" min="0" max="100" step="1" value="0" id="sr-slide" aria-label="Transfer the parallel sighting rule from Earth to Sun"><span>Sun</span></div>
      <p class="sr-pin-note"></p><details><summary><span class="sr-compared"></span></summary><p>Centres share one projected AU scale on this tracing. The brass rule takes the direction from Earth to the target; slide it parallel to the Sun to read the red compass mark. Ordinary orrery tracks compress distances. The rule uses simultaneous geometric positions on fixed J2000 axes. The star chart includes light travel time and aberration. Pin a bearing and turn the date rim to measure the smaller signed change.</p></details>`;
    tray.after(panel);
    ctrl<HTMLSelectElement>('select').addEventListener(
      'change',
      (e) => {
        actions.setPlanet((e.target as HTMLSelectElement).value as Planet);
      },
      options,
    );
    ctrl<HTMLInputElement>('input').addEventListener(
      'input',
      (e) => {
        fraction = Number((e.target as HTMLInputElement).value) / 100;
        update(getState());
      },
      options,
    );
    ctrl('.sr-pin').addEventListener(
      'click',
      () => {
        const s = getState();
        if (g && g.bearing !== null && g.target) {
          recorded = recorded
            ? null
            : {
                bearing: g.bearing,
                time: s.time,
                earth: g.earth,
                target: g.target,
                scale: g.scale,
              };
          update(s);
        }
      },
      options,
    );
    let drag: {
      id: number;
      start: XY;
      initial: number;
      map: NonNullable<ReturnType<typeof paperMap>>;
    } | null = null;
    const pins = [...layer.querySelectorAll<SVGRectElement>('.sr-pose rect')];
    svg.addEventListener(
      'pointerdown',
      (e) => {
        if (
          !(e.target as Element).closest('[data-rule-grip]') ||
          !e.isPrimary ||
          e.button !== 0 ||
          !g
        )
          return;
        const quad = pins.map((n) => {
          const b = n.getBoundingClientRect();
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        }) as unknown as Quad;
        const map = paperMap(quad),
          start = map?.inverse({ x: e.clientX, y: e.clientY });
        if (!map || !start) return;
        e.stopPropagation();
        e.preventDefault();
        actions.pause();
        drag = { id: e.pointerId, start, initial: fraction, map };
        svg.setPointerCapture(e.pointerId);
      },
      options,
    );
    svg.addEventListener(
      'pointermove',
      (e) => {
        if (!drag || drag.id !== e.pointerId || !g) return;
        const point = drag.map.inverse({ x: e.clientX, y: e.clientY });
        if (!point) return;
        e.stopPropagation();
        fraction = dragFraction(g.earth, drag.start, point, drag.initial);
        update(getState());
      },
      options,
    );
    svg.addEventListener(
      'lostpointercapture',
      () => {
        drag = null;
      },
      options,
    );
    update(getState());
    changed();
  }
  function close() {
    if (!layer) return;
    abort?.abort();
    layer.remove();
    panel?.remove();
    layer = null;
    drawing = null;
    panel = null;
    g = null;
    recorded = null;
    for (const el of ordinary) el.style.removeProperty('display');
    svg.classList.remove('sr-active');
    svg.setAttribute('aria-label', originalLabel);
    button.setAttribute('aria-pressed', 'false');
    button.removeAttribute('aria-controls');
    if (paperLabel) paperLabel.textContent = oldTitle;
    if (caption) caption.textContent = oldCaption;
    all.setAttribute('aria-pressed', String(getState().view === 'all'));
    inner.setAttribute('aria-pressed', String(getState().view === 'inner'));
    changed();
  }
  open();
  return { update, close };
}
