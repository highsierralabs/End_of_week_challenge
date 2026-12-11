import {
  OPENING_TIME,
  PLANETS,
  type AtlasState,
  type MountLeaf,
  type Planet,
} from '../contracts.ts';
import {
  angleFromFraction,
  argumentFromLongitude,
  diameterRatio,
  fractionAt,
  latitudeAt,
  percentLit,
  ratioText,
  specimens,
  wrap,
} from './geometry.ts';
import {
  inclinationPlate,
  orbitCenter,
  orbitDrawingRadius,
  orbitPoint,
  phasePlate,
  scalePlate,
} from './plates.ts';
import './style.css';

type Study = 'phase' | 'inclination' | 'scale';
const names: Record<Study, string> = {
  phase: 'Phases',
  inclination: 'Orbital planes',
  scale: 'Proportions',
};
const titles: Record<Study, string> = {
  phase: 'Light & shadow',
  inclination: 'The line of nodes',
  scale: 'The measure of worlds',
};
const icons: Record<Study, string> = {
  phase:
    '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16c-5-5-5-11 0-16Z" fill="currentColor" stroke-width=".3"/>',
  inclination:
    '<ellipse cx="12" cy="12" rx="10" ry="3"/><ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-25 12 12)"/><circle cx="21" cy="8" r="1.6" fill="currentColor"/>',
  scale: '<circle cx="8" cy="11" r="5"/><circle cx="18" cy="14" r="2.2"/><path d="M2 18v2h19v-2"/>',
};
const studies = Object.keys(names) as Study[];
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
let mountCount = 0;

export const mountCabinet: MountLeaf = (host, astro) => {
  const prefix = `at-cab-${++mountCount}`;
  let study: Study = 'phase',
    specimen: Planet = 'Mars',
    measure: Planet = 'Earth';
  let state: Readonly<AtlasState> = {
    time: OPENING_TIME,
    planet: 'Mars',
    view: 'all',
    playing: false,
    rate: 1,
  };
  let manualAngle: number | null = null,
    manualArgument: number | null = null,
    largeTilt = true,
    nested = false;
  let lastKey = '',
    lastAtlasPlanet: Planet = state.planet;
  const dialog = host.closest('dialog');
  const options = PLANETS.map((p) => `<option>${p}</option>`).join('');
  host.innerHTML = `<section class="ca-cabinet" aria-label="Working paper studies">
    <nav class="ca-tabs" aria-label="Paper studies" role="tablist">${studies.map((id) => `<button type="button" role="tab" aria-controls="${prefix}-panel" id="${prefix}-${id}" data-study="${id}" aria-selected="${study === id}" tabindex="${study === id ? 0 : -1}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">${icons[id]}</svg>${names[id]}</button>`).join('')}</nav>
    <section role="tabpanel" id="${prefix}-panel" class="ca-panel" aria-labelledby="${prefix}-phase">
    <header class="ca-heading"><h3></h3><label class="ca-select">Specimen <select aria-label="Cabinet specimen">${options}</select></label></header>
    <div class="ca-main"><div class="ca-figure"></div><div class="ca-observation">
      <div class="ca-record"><strong></strong><span></span></div><p class="ca-explanation"></p>
    </div></div><div class="ca-settings"></div>
    <p class="ca-note"></p>
    </section></section>`;
  const required = <T extends Element = HTMLElement>(selector: string) =>
    host.querySelector<T>(selector)!;
  const panel = required('.ca-panel'),
    figure = required('.ca-figure'),
    settings = required('.ca-settings');
  const picker = required<HTMLSelectElement>('.ca-select select');
  function phaseAtDate(): number | null {
    const sight = astro.sight(specimen, state.time);
    return sight ? angleFromFraction(sight.illuminated) : null;
  }
  function argumentAtDate(): number {
    const { node, tilt } = specimens[specimen];
    return argumentFromLongitude(astro.orbit(specimen, state.time).lon, node, tilt);
  }
  function renderControls(): void {
    const range = (label: string, max: number) => `<label class="ca-range">
      <span>${label} <output></output></span><input type="range" aria-label="${label}" min="0" max="${max}" step="0.1" data-range>
      </label>`;
    const button = (label: string, action: string) =>
      `<button type="button" data-cmd="${action}">${label}</button>`;
    if (study === 'phase')
      settings.innerHTML = range('Observer angle', 180) + button('Use atlas date', 'date');
    if (study === 'inclination')
      settings.innerHTML =
        range('Travel around orbit', 360) +
        `<div class="ca-buttons">${button('At node', 'node')}${button('Use atlas date', 'date')}${button('Enlarge tilt ×5', 'tilt')}</div>`;
    if (study === 'scale')
      settings.innerHTML = `<label class="ca-select">Compare with <select aria-label="Comparison planet" data-measure>${options}</select></label>
      <button type="button" data-cmd="nested">Measure across</button>`;
    figure.dataset.interactive = String(study !== 'scale');
  }
  function rangeValues(value: number, description: string): void {
    const slider = required<HTMLInputElement>('[data-range]');
    slider.value = Number(value.toFixed(1)).toString();
    slider.setAttribute('aria-valuetext', description);
    required<HTMLOutputElement>('.ca-range output').textContent = `${value.toFixed(1)}°`;
  }
  function paint(): void {
    const date = dateLabel.format(state.time);
    const details = specimens[specimen];
    let value = '',
      quantity = '',
      explanation = '',
      note = '';
    if (study === 'phase') {
      const dated = phaseAtDate(),
        angle = manualAngle ?? dated ?? 90,
        lit = fractionAt(angle);
      const bench = manualAngle !== null || dated === null;
      value = percentLit(lit);
      quantity = 'of the disc in sunlight';
      explanation =
        'At the pivot is the planet. Swing the eye toward the Sun for a fuller disc, or away from it for a thinner crescent.';
      note =
        dated === null
          ? 'Earth is the observer in the atlas. Move the arm to examine Earth from an imagined vantage point.'
          : bench
            ? `Bench experiment. On ${date}, ${specimen} appeared ${percentLit(fractionAt(dated))} lit from Earth.`
            : `From Earth on ${date}. The bright limb faces right on this plate.`;
      figure.innerHTML = phasePlate(specimen, angle, prefix);
      rangeValues(angle, `${angle.toFixed(1)} degrees, ${value} illuminated`);
      required<HTMLButtonElement>('[data-cmd=date]').disabled = dated === null || !bench;
    } else if (study === 'inclination') {
      const u = manualArgument ?? argumentAtDate(),
        lat = latitudeAt(u, details.tilt),
        earth = specimen === 'Earth';
      value = `${Math.abs(lat).toFixed(2)}°`;
      quantity =
        Math.abs(lat) < 0.005
          ? 'on the reference plane'
          : lat > 0
            ? 'north of the ecliptic'
            : 'south of the ecliptic';
      explanation = earth
        ? 'Earth’s mean orbital plane at J2000 supplies the reference sheet. Choose another specimen to see its crossings.'
        : 'Move the planet along its ring. It crosses north through the ascending node, reaches its greatest latitude a quarter turn later, then descends through the opposite node.';
      note = earth
        ? 'Earth is idealised as lying exactly in the reference plane.'
        : `Circular model at J2000 tilt. ${manualArgument === null ? `Set from the heliocentric longitude on ${date}.` : 'The handle sets a trial orbital position.'} The scale switch changes only the drawing.`;
      figure.innerHTML = inclinationPlate(specimen, u, largeTilt, prefix);
      rangeValues(
        u,
        earth
          ? `${u.toFixed(1)} degrees along the reference ring`
          : `${u.toFixed(1)} degrees past ascending node`,
      );
      required<HTMLButtonElement>('[data-cmd=date]').disabled = manualArgument === null;
      const atNode = required<HTMLButtonElement>('[data-cmd=node]');
      atNode.disabled = earth;
      atNode.textContent = Math.abs(wrap(u)) < 0.01 ? 'Descending node' : 'Ascending node';
      const tilt = required<HTMLButtonElement>('[data-cmd=tilt]');
      tilt.disabled = earth;
      tilt.setAttribute('aria-pressed', String(largeTilt && !earth));
    } else {
      const ratio = diameterRatio(specimen, measure);
      const big = ratio >= 1 ? specimen : measure,
        small = ratio >= 1 ? measure : specimen;
      const across = Math.max(ratio, 1 / ratio);
      value = `${ratioText(across)}×`;
      quantity = specimen === measure ? 'equal diameters' : `${small} across ${big}`;
      explanation =
        specimen === measure
          ? 'These two discs mark the same diameter. Choose a different comparison planet to measure the difference.'
          : `Lay copies of ${small} edge to edge along the equator of the paper ${big}. ${Math.floor(across)} whole ${Math.floor(across) === 1 ? 'disc fits' : 'discs fit'} across.`;
      note =
        'Each circle uses twice the volume-equivalent mean radius. Surface engravings are illustrative. Saturn is measured globe to globe, inside its rings.';
      figure.innerHTML = scalePlate(specimen, measure, nested, prefix);
      required<HTMLSelectElement>('[data-measure]').value = measure;
      required('[data-cmd=nested]').setAttribute('aria-pressed', String(nested));
    }
    required('h3').textContent = titles[study];
    picker.value = specimen;
    required('.ca-record strong').textContent = value;
    required('.ca-record span').textContent = quantity;
    required('.ca-explanation').textContent = explanation;
    required('.ca-note').textContent = note;
  }
  function activate(next: Study): void {
    study = next;
    for (const button of host.querySelectorAll<HTMLButtonElement>('[data-study]')) {
      const active = button.dataset.study === study;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `${prefix}-${study}`);
    renderControls();
    paint();
  }
  const listeners = new AbortController();
  const listen = <K extends keyof HTMLElementEventMap>(
    element: HTMLElement,
    event: K,
    fn: (e: HTMLElementEventMap[K]) => void,
  ) => {
    element.addEventListener(event, fn, { signal: listeners.signal });
  };
  listen(host, 'click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    const tab = button.dataset.study as Study | undefined;
    if (tab) {
      activate(tab);
      return;
    }
    switch (button.dataset.cmd) {
      case 'date':
        if (study === 'phase') manualAngle = null;
        else if (study === 'inclination') manualArgument = null;
        break;
      case 'tilt':
        largeTilt = !largeTilt;
        break;
      case 'node':
        manualArgument = wrap(manualArgument ?? argumentAtDate()) < 0.01 ? 180 : 0;
        break;
      case 'nested':
        nested = !nested;
        break;
      default:
        return;
    }
    paint();
  });
  listen(host, 'keydown', (e) => {
    const current = (e.target as HTMLElement).closest<HTMLElement>('[data-study]')?.dataset
      .study as Study | undefined;
    if (!current) return;
    const i = studies.indexOf(current);
    const index: Record<string, number> = {
      ArrowLeft: (i + 2) % 3,
      ArrowRight: (i + 1) % 3,
      Home: 0,
      End: 2,
    };
    if (!(e.key in index)) return;
    e.preventDefault();
    const next = studies[index[e.key]];
    activate(next);
    required<HTMLButtonElement>(`[data-study="${next}"]`).focus();
  });
  listen(host, 'change', (e) => {
    const select = e.target;
    if (!(select instanceof HTMLSelectElement)) return;
    if (select === picker) {
      specimen = select.value as Planet;
      manualAngle = null;
      manualArgument = null;
    } else if (select.hasAttribute('data-measure')) measure = select.value as Planet;
    paint();
  });
  listen(host, 'input', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.hasAttribute('data-range')) return;
    if (study === 'phase') manualAngle = input.valueAsNumber;
    if (study === 'inclination') manualArgument = input.valueAsNumber;
    paint();
  });
  let activePointer: number | null = null;
  function locate(event: PointerEvent): DOMPoint | undefined {
    const svg = figure.querySelector('svg'),
      matrix = svg?.getScreenCTM();
    if (!matrix) return;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }
  function move(point: DOMPoint): void {
    if (study === 'phase') {
      manualAngle = (Math.atan2(Math.max(0, 183 - point.y), point.x - 140) * 180) / Math.PI;
    } else if (study === 'inclination') {
      const inclination = specimens[specimen].tilt * (largeTilt ? 5 : 1);
      const ry = orbitCenter.y - orbitPoint(90, inclination)[1];
      manualArgument = wrap(
        (Math.atan2(
          (orbitCenter.y - point.y) / ry,
          (point.x - orbitCenter.x) / orbitDrawingRadius(inclination),
        ) *
          180) /
          Math.PI,
      );
    }
    paint();
  }
  listen(figure, 'pointerdown', (e) => {
    if (e.button !== 0 || activePointer !== null || study === 'scale') return;
    const point = locate(e);
    if (!point) return;
    if (study === 'phase') {
      const r = Math.hypot(point.x - 140, point.y - 183);
      if (point.y > 197 || r < 30 || r > 102) return;
    } else if (Math.abs(point.y - orbitCenter.y) > 110 || Math.abs(point.x - orbitCenter.x) > 211)
      return;
    e.preventDefault();
    activePointer = e.pointerId;
    figure.setPointerCapture(e.pointerId);
    move(point);
  });
  listen(figure, 'pointermove', (e) => {
    if (e.pointerId === activePointer) {
      const point = locate(e);
      if (point) move(point);
    }
  });
  listen(figure, 'lostpointercapture', () => {
    activePointer = null;
  });
  renderControls();
  paint();
  const visibility = dialog
    ? new MutationObserver(() => {
        if (dialog.open) paint();
      })
    : null;
  if (dialog) visibility?.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  return {
    update(next) {
      if (next.planet !== lastAtlasPlanet) {
        lastAtlasPlanet = next.planet;
        specimen = next.planet;
        manualAngle = null;
        manualArgument = null;
      }
      state = next;
      if (dialog && !dialog.open) return;
      // Cabinet labels use UTC dates. Sub-day steps still adjust the angle during playback.
      const key = `${next.planet}/${Math.floor(next.time / 60000)}`;
      if (lastKey === key) return;
      lastKey = key;
      paint();
    },
    destroy() {
      visibility?.disconnect();
      listeners.abort();
      host.replaceChildren();
    },
  };
};
