import { PLANETS } from '../contracts.ts';
import type { Astronomy, AtlasActions, AtlasState, Planet } from '../contracts.ts';
import { setWheelDetail } from '../edition/miniatures.ts';
import type { Quad, XY } from '../tabletop/projection.ts';
import { SUN, adjacentMark, bounded, dock, paperMap, polar, readPaper } from './measure.ts';
import type { Medal, Reading, RuleMarks } from './measure.ts';
import './loupe.css';

const ns = 'http://www.w3.org/2000/svg',
  scales = [2, 3, 4, 6, 8];
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const glassIcon =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="9.8" cy="9.8" r="6.3" stroke-width="1.5"/><circle cx="9.8" cy="9.8" r="4.6" stroke-width=".65"/><path d="m14.4 14.4 6.3 6.3-1.7 1.7-6.2-6.5M6.6 9.9a3.3 3.3 0 0 1 3.3-3.3" stroke-width="1.3"/></svg>';
const short = (n: number) => Number(n.toFixed(3));
function readingText(reading: Reading, astro: Astronomy, time: number) {
  switch (reading.kind) {
    case 'sun':
      return 'Sun · heliocentric origin';
    case 'world':
      return (
        reading.name +
        ' · ' +
        astro.orbit(reading.name, time).lon.toFixed(2) +
        '° heliocentric longitude'
      );
    case 'calendar':
      return dateLabel.format(reading.date) + ' · nearest calendar mark';
    case 'degree':
      return reading.degree + '° · nearest longitude graduation';
    case 'sign':
      return reading.name + ' · ' + reading.degree.toFixed(1) + '° on the zodiac scale';
    case 'paper':
      return reading.degree.toFixed(1) + '° · bearing from the Sun on the paper';
    case 'witness':
      return reading.degree.toFixed(2) + '° · geometric ecliptic longitude from Earth';
    case 'inset':
      return 'Sighting rule · enlarged detail';
  }
}
function fiducials(svg: SVGSVGElement) {
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('aria-hidden', 'true');
  group.setAttribute('pointer-events', 'none');
  for (const [x, y] of [
    [40, 40],
    [600, 40],
    [600, 600],
    [40, 600],
  ]) {
    const pin = document.createElementNS(ns, 'circle');
    pin.setAttribute('cx', String(x));
    pin.setAttribute('cy', String(y));
    pin.setAttribute('r', '.001');
    pin.setAttribute('fill', 'none');
    group.append(pin);
  }
  svg.append(group);
  return {
    read: () =>
      [...group.children].map((pin) => {
        const b = pin.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      }) as unknown as Quad,
    remove: () => group.remove(),
  };
}
export function bindLoupe(
  astro: Astronomy,
  actions: AtlasActions,
  getState: () => Readonly<AtlasState>,
) {
  const tray = document.querySelector<HTMLElement>('.plate-tools')!,
    viewport = document.querySelector<HTMLElement>('.model-viewport')!;
  const paper = viewport.querySelector<HTMLElement>('.model-plane')!,
    svg = viewport.querySelector<SVGSVGElement>('#wheel')!;
  const launcher = document.createElement('button');
  launcher.id = 'openLoupe';
  launcher.type = 'button';
  launcher.className = 'lg-launch';
  launcher.innerHTML = glassIcon + '<span>Reading glass</span>';
  launcher.setAttribute('aria-label', 'Open the reading glass');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.title = 'Magnify the engraved wheel';
  const relief = tray.querySelector('#openRelief');
  tray.insertBefore(launcher, relief);
  let mounted: { update: () => void; close: (focus: boolean) => void } | null = null;
  function open() {
    const ac = new AbortController(),
      { signal } = ac;
    const overlay = document.createElement('div');
    overlay.className = 'lg-overlay';
    overlay.id = 'loupe-field';
    overlay.innerHTML = `<div class="lg-surface" tabindex="0" role="group" aria-label="Position of the reading glass" aria-describedby="loupe-reading loupe-help">
      <svg class="lg-trace" aria-hidden="true"><path class="lg-wire-shadow"/><path class="lg-wire"/><path class="lg-area-back"/><path class="lg-area"/><g class="lg-reticle"><circle r="2"/><path d="M-8 0h4m8 0h4M0-8v4m0 8v4"/></g></svg>
      <div class="lg-case" inert aria-hidden="true"><span class="lg-handle"></span><div class="lg-rim"><svg class="lg-image" viewBox="260 260 120 120" preserveAspectRatio="xMidYMid meet" focusable="false"><use href="#wheel" width="640" height="640" pointer-events="none"/></svg><span class="lg-glint"></span><span class="lg-cross"></span></div></div>
      </div><button class="lg-close" id="closeLoupe" type="button" title="Put away the glass" aria-label="Close the reading glass">×</button>`;
    const panel = document.createElement('section');
    panel.className = 'lg-panel';
    panel.setAttribute('aria-label', 'Reading glass controls');
    panel.innerHTML = `<div class="lg-detail"><span class="lg-caption">Under the glass</span><output id="loupe-reading" aria-live="off"></output></div>
      <div class="lg-choices"><label>Place glass<select class="lg-focus">
        <option value="selected">Selected world</option><option value="caption">Selected world’s label</option><option value="free">Free position</option><option value="sun">The Sun</option><option value="calendar">Calendar index</option><option value="degree">Longitude scale</option><option value="witness" hidden disabled>Sighting-rule witness</option>
        <optgroup label="Follow a paper world">${PLANETS.map((n) => '<option value="' + n + '">' + n + '</option>').join('')}</optgroup></select></label>
      <label>Power<select class="lg-power">${scales.map((n) => '<option value="' + n + '" ' + (n === 4 ? 'selected' : '') + '>' + n + '×</option>').join('')}</select></label>
    <button type="button" class="lg-observe" hidden></button><span class="lg-marks" hidden><button type="button" data-lg-step="-1" aria-label="Previous printed mark">‹</button><button type="button" data-lg-step="1" aria-label="Next printed mark">›</button></span></div>
      <p id="loupe-help">Click or drag the wheel to place the glass. Arrow keys nudge it, Home finds the Sun and End follows the selected world.</p><span class="sr-only lg-spoken" role="status"></span>`;
    viewport.append(overlay);
    tray.after(panel);
    const pins = fiducials(svg);
    const surface = overlay.querySelector<HTMLElement>('.lg-surface')!,
      caseEl = overlay.querySelector<HTMLElement>('.lg-case')!;
    const lens = overlay.querySelector<SVGSVGElement>('.lg-image')!,
      trace = overlay.querySelector('.lg-trace')!;
    const ring = trace.querySelector('.lg-area')!,
      ringBack = trace.querySelector('.lg-area-back')!,
      reticle = trace.querySelector('.lg-reticle')!;
    const wire = trace.querySelector('.lg-wire')!,
      wireShadow = trace.querySelector('.lg-wire-shadow')!;
    const focus = panel.querySelector<HTMLSelectElement>('.lg-focus')!,
      power = panel.querySelector<HTMLSelectElement>('.lg-power')!;
    const readout = panel.querySelector('output')!,
      speak = panel.querySelector<HTMLElement>('.lg-spoken')!,
      observe = panel.querySelector<HTMLButtonElement>('.lg-observe')!;
    const markButtons = panel.querySelector<HTMLElement>('.lg-marks')!,
      help = panel.querySelector('#loupe-help')!,
      defaultHelp = help.textContent;
    const groups = [...svg.querySelectorAll<SVGGElement>('.world[data-planet]')];
    let mode = 'selected',
      centre = { ...SUN },
      corner = -1,
      raf = 0,
      poseUntil = 0,
      closed = false,
      dragId: number | null = null;
    let announce = 0,
      observation: Planet | null = null,
      latestReading: Reading | null = null;
    function medals(sheet: SVGGElement | null): Medal[] {
      if (sheet)
        return [...sheet.querySelectorAll<SVGGElement>('g[data-rule-world]')].map((g) => {
          const m = g.transform.baseVal.getItem(0).matrix;
          return {
            name: g.dataset.ruleWorld as Planet,
            x: m.e,
            y: m.f,
            radius: Number(g.dataset.radius),
          };
        });
      return groups
        .filter((g) => g.style.display !== 'none' && g.transform.baseVal.numberOfItems > 0)
        .map((g) => {
          const m = g.transform.baseVal.getItem(0).matrix,
            r = g.querySelector('circle')!.r.baseVal.value;
          return { name: g.dataset.planet as Planet, x: m.e, y: m.f, radius: r };
        });
    }
    function choose(value: string) {
      mode = value;
      focus.value = value;
      schedule();
    }
    function update() {
      raf = 0;
      if (closed || document.hidden) return;
      if (svg.dataset.detailed !== 'true') setWheelDetail(svg, 2);
      viewport.classList.toggle(
        'lg-cropped',
        Number.parseFloat(paper.style.getPropertyValue('--mag')) > 1,
      );
      const s = getState(),
        sheet = svg.querySelector<SVGGElement>('#oa-rule'),
        worlds = medals(sheet),
        projection = paperMap(pins.read()),
        box = overlay.getBoundingClientRect();
      if (!projection || box.width < 1 || box.height < 1) return;
      const selected = worlds.find((m) => m.name === s.planet);
      let rule: RuleMarks | undefined;
      if (sheet) {
        const data = sheet.dataset,
          stamp = sheet.querySelector<SVGGraphicsElement>('[data-rule-inset]');
        rule = {
          sunRadius: Number(data.sunRadius ?? 5),
          witness:
            data.bearing !== undefined
              ? { x: Number(data.witnessX), y: Number(data.witnessY), degree: Number(data.bearing) }
              : null,
          inset: stamp?.getBBox() ?? null,
        };
      }
      const witnessOption = focus.querySelector<HTMLOptionElement>('[value="witness"]')!;
      witnessOption.disabled = !rule?.witness;
      witnessOption.hidden = !rule?.witness;
      if (mode === 'witness' && !rule?.witness) choose('selected');
      if (PLANETS.includes(mode as Planet) && !worlds.some((m) => m.name === mode))
        choose('selected');
      if (mode === 'selected' && selected) centre = { x: selected.x, y: selected.y };
      else if (mode === 'caption') {
        const text = sheet
          ? sheet.querySelector<SVGTextElement>('[data-rule-caption="' + s.planet + '"]')
          : svg.querySelectorAll<SVGTextElement>('#oa-labels text')[PLANETS.indexOf(s.planet)];
        if (text) {
          const b = text.getBBox();
          centre = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        }
      } else if (mode === 'sun') centre = { ...SUN };
      else if (mode === 'calendar') centre = polar(309, 90);
      else if (mode === 'degree') centre = polar(261, astro.orbit(s.planet, s.time).lon);
      else if (mode === 'witness' && rule?.witness)
        centre = { x: rule.witness.x, y: rule.witness.y };
      else if (mode !== 'free') {
        const m = worlds.find((w) => w.name === mode);
        if (m) centre = { x: m.x, y: m.y };
      }
      for (const o of focus.options)
        if (PLANETS.includes(o.value as Planet))
          o.disabled = !worlds.some((m) => m.name === o.value);
      const title = 'Selected world · ' + s.planet;
      if (focus.options[0].text !== title) focus.options[0].text = title;
      const screen = projection.forward(centre),
        local = { x: screen.x - box.x, y: screen.y - box.y };
      const offscreen = local.x < 0 || local.x > box.width || local.y < 0 || local.y > box.height;
      const hint = offscreen
        ? 'This mark is beyond the visible table edge. Reduce the table zoom to see its place on the wheel.'
        : defaultHelp;
      if (help.textContent !== hint) help.textContent = hint;
      const size = Math.round(Math.min(202, Math.max(113, box.width * 0.27), box.height * 0.49));
      const border = box.width < 420 ? 6 : 8,
        span = (size - 2 * border) / (Number(power.value) * projection.pixelScale(centre));
      if (!Number.isFinite(span) || span <= 0) return;
      lens.setAttribute(
        'viewBox',
        [centre.x - span / 2, centre.y - span / 2, span, span].map(short).join(' '),
      );
      const placed = dock(box.width, box.height, size, local, corner);
      corner = placed.index;
      const v = placed.centre;
      caseEl.dataset.corner = String(corner);
      caseEl.style.setProperty('--lg-rim', border + 'px');
      caseEl.style.width = size + 'px';
      caseEl.style.height = size + 'px';
      caseEl.style.left = short(v.x - size / 2) + 'px';
      caseEl.style.top = short(v.y - size / 2) + 'px';
      const contour = [];
      for (let k = 0; k <= 40; k++) {
        const a = (k * 2 * Math.PI) / 40,
          p = projection.forward({
            x: centre.x + (span / 2) * Math.cos(a),
            y: centre.y + (span / 2) * Math.sin(a),
          });
        contour.push((k ? 'L' : 'M') + short(p.x - box.x) + ' ' + short(p.y - box.y));
      }
      const shape = contour.join('') + 'Z';
      ring.setAttribute('d', shape);
      ringBack.setAttribute('d', shape);
      reticle.setAttribute('transform', 'translate(' + short(local.x) + ' ' + short(local.y) + ')');
      const dx = local.x - v.x,
        dy = local.y - v.y,
        d = Math.hypot(dx, dy) || 1;
      const near = projection.forward({ x: centre.x + span / 2, y: centre.y }),
        sourceRadius = Math.min(d / 2, Math.hypot(near.x - screen.x, near.y - screen.y));
      const join =
        'M' +
        short(local.x - (dx / d) * sourceRadius) +
        ' ' +
        short(local.y - (dy / d) * sourceRadius) +
        'L' +
        short(v.x + ((dx / d) * size) / 2) +
        ' ' +
        short(v.y + ((dy / d) * size) / 2);
      wire.setAttribute('d', join);
      wireShadow.setAttribute('d', join);
      latestReading =
        mode === 'sun'
          ? { kind: 'sun' }
          : mode === 'caption'
            ? { kind: 'world', name: s.planet }
            : readPaper(centre, s.time, worlds, rule);
      const value = readingText(latestReading, astro, s.time);
      if (readout.textContent !== value) readout.textContent = value;
      observation =
        latestReading.kind === 'world' && latestReading.name !== s.planet
          ? latestReading.name
          : null;
      observe.hidden = !observation;
      if (observation) observe.textContent = 'Observe ' + observation;
      const mark =
        latestReading.kind === 'calendar'
          ? 'day mark'
          : latestReading.kind === 'degree'
            ? 'degree mark'
            : latestReading.kind === 'sign'
              ? 'zodiac sector'
              : null;
      markButtons.hidden = !mark;
      if (mark)
        for (const b of markButtons.querySelectorAll<HTMLButtonElement>('button')) {
          const name = (b.dataset.lgStep === '-1' ? 'Previous ' : 'Next ') + mark;
          b.setAttribute('aria-label', name);
          b.title = name;
        }
      if (performance.now() < poseUntil) schedule();
    }
    function schedule() {
      if (!raf && !closed && !document.hidden) raf = requestAnimationFrame(update);
    }
    function talk() {
      clearTimeout(announce);
      announce = window.setTimeout(() => {
        if (!closed) speak.textContent = readout.textContent;
      }, 180);
    }
    function stepMark(step: -1 | 1) {
      const p = latestReading && adjacentMark(centre, getState().time, latestReading, step);
      if (p) {
        centre = p;
        choose('free');
        talk();
      }
    }
    function changedPose() {
      poseUntil = performance.now() + 270;
      schedule();
    }
    function locate(e: PointerEvent, loose = false) {
      const m = paperMap(pins.read());
      if (!m) return false;
      const p = m.inverse({ x: e.clientX, y: e.clientY });
      if (!p || (!loose && Math.hypot(p.x - 320, p.y - 320) > 321)) return false;
      centre = bounded(p);
      choose('free');
      return true;
    }
    surface.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 || dragId !== null || e.altKey || !locate(e)) return;
        e.stopPropagation();
        e.preventDefault();
        dragId = e.pointerId;
        surface.setPointerCapture(e.pointerId);
        surface.focus({ preventScroll: true });
      },
      { signal },
    );
    surface.addEventListener(
      'pointermove',
      (e) => {
        if (e.altKey) return;
        if (e.pointerId === dragId) {
          e.stopPropagation();
          locate(e, true);
        } else if (mode === 'free' && e.pointerType === 'mouse' && !e.buttons) locate(e);
      },
      { signal },
    );
    function end(e: PointerEvent) {
      if (e.pointerId !== dragId) return;
      e.stopPropagation();
      dragId = null;
      if (surface.hasPointerCapture(e.pointerId)) surface.releasePointerCapture(e.pointerId);
      talk();
    }
    surface.addEventListener('pointerup', end, { signal });
    surface.addEventListener('pointercancel', end, { signal });
    surface.addEventListener('lostpointercapture', end, { signal });
    surface.addEventListener(
      'keydown',
      (e) => {
        if (['Home', 'End'].includes(e.key)) {
          e.preventDefault();
          choose(e.key === 'Home' ? 'sun' : 'selected');
          talk();
          return;
        }
        if (['+', '=', '-'].includes(e.key)) {
          e.preventDefault();
          power.selectedIndex = Math.max(
            0,
            Math.min(scales.length - 1, power.selectedIndex + (e.key === '-' ? -1 : 1)),
          );
          schedule();
          return;
        }
        if (e.key === '[' || e.key === ']') {
          e.preventDefault();
          stepMark(e.key === '[' ? -1 : 1);
          return;
        }
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const k = e.shiftKey ? 16 : 4;
        centre = bounded({
          x: centre.x + (e.key === 'ArrowRight' ? k : e.key === 'ArrowLeft' ? -k : 0),
          y: centre.y + (e.key === 'ArrowDown' ? k : e.key === 'ArrowUp' ? -k : 0),
        });
        choose('free');
        talk();
      },
      { signal },
    );
    focus.addEventListener(
      'change',
      () => {
        choose(focus.value);
        talk();
      },
      { signal },
    );
    power.addEventListener('change', schedule, { signal });
    observe.addEventListener(
      'click',
      () => {
        if (observation) {
          actions.setPlanet(observation);
          choose('selected');
          talk();
        }
      },
      { signal },
    );
    for (const b of markButtons.querySelectorAll<HTMLButtonElement>('button'))
      b.addEventListener('click', () => stepMark(b.dataset.lgStep === '-1' ? -1 : 1), { signal });
    const closeButton = overlay.querySelector<HTMLButtonElement>('#closeLoupe')!;
    let closingTouch: { id: number; x: number; y: number } | null = null;
    closeButton.addEventListener(
      'pointerdown',
      (e) => {
        e.stopPropagation();
        if (e.pointerType === 'touch') {
          e.preventDefault();
          closingTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }
      },
      { signal },
    );
    closeButton.addEventListener(
      'pointerup',
      (e) => {
        if (
          closingTouch?.id === e.pointerId &&
          Math.hypot(e.clientX - closingTouch.x, e.clientY - closingTouch.y) < 8
        ) {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        }
        closingTouch = null;
      },
      { signal },
    );
    closeButton.addEventListener(
      'pointercancel',
      () => {
        closingTouch = null;
      },
      { signal },
    );
    closeButton.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
        close(true);
      },
      { signal },
    );
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
          e.preventDefault();
          close(true);
        }
      },
      { signal },
    );
    const ro = new ResizeObserver(schedule);
    ro.observe(viewport);
    ro.observe(svg);
    const mo = new MutationObserver(changedPose);
    mo.observe(paper, { attributes: true, attributeFilter: ['style', 'class'] });
    paper.addEventListener('transitionrun', changedPose, { signal });
    paper.addEventListener('transitionend', schedule, { signal });
    svg.addEventListener('atlas-rule-change', schedule, { signal });
    document.addEventListener('visibilitychange', schedule, { signal });
    window.addEventListener('scroll', schedule, { signal, capture: true, passive: true });
    function close(returnFocus: boolean) {
      if (closed) return;
      closed = true;
      ac.abort();
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(announce);
      pins.remove();
      overlay.remove();
      panel.remove();
      viewport.classList.remove('lg-cropped');
      setWheelDetail(svg, Number.parseFloat(paper.style.getPropertyValue('--mag')) || 1);
      launcher.setAttribute('aria-expanded', 'false');
      launcher.removeAttribute('aria-controls');
      launcher.setAttribute('aria-label', 'Open the reading glass');
      launcher.title = 'Magnify the engraved wheel';
      mounted = null;
      if (returnFocus) launcher.focus({ preventScroll: true });
    }
    launcher.setAttribute('aria-expanded', 'true');
    launcher.setAttribute('aria-controls', 'loupe-field');
    launcher.setAttribute('aria-label', 'Put away the reading glass');
    launcher.title = 'Put away the reading glass';
    mounted = { update: schedule, close };
    update();
    surface.focus({ preventScroll: true });
  }
  function toggle() {
    if (mounted) mounted.close(true);
    else open();
  }
  launcher.addEventListener('click', toggle);
  return {
    update(_state: Readonly<AtlasState>) {
      mounted?.update();
    },
    destroy() {
      mounted?.close(false);
      launcher.removeEventListener('click', toggle);
      launcher.remove();
    },
  };
}
