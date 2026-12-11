import { DAY, MAX_TIME, MIN_TIME, type AtlasState, type MountLeaf } from '../contracts.ts';
import { percentLit } from '../cabinet/geometry.ts';
import {
  FIRST_VENUS,
  LAST_VENUS,
  MAX_PINS,
  OPEN_VENUS,
  SUBJECTS,
  exposure,
  formattedDate,
  isoDay,
  matchText,
  parsePins,
  publishedPair,
  readingText,
  sameObservation,
  sequencePins,
  utcDay,
  windowFor,
  type Exposure,
  type Pin,
  type Subject,
} from './model.ts';
import { contact, instrument, wireWidthAtPoint } from './optics.ts';
import { paperRecord, recordName } from './paper.ts';
import './style.css';

const STORE = 'observer-atlas.eyepiece.pins.v1';
let editions = 0;
function loadPins(): Pin[] {
  try {
    return parsePins(localStorage.getItem(STORE));
  } catch {
    return publishedPair();
  }
}
function encodeText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export const mountEyepiece: MountLeaf = (host, astro) => {
  const id = 'atlas-eye-' + ++editions;
  let body: Subject = 'Venus',
    time = OPEN_VENUS,
    field = 80,
    opening = 20,
    measured = false;
  let atlas: Readonly<AtlasState> | null = null,
    season = windowFor(time),
    pins = loadPins();
  let playTimer: number | undefined,
    outstandingUrl: string | undefined,
    destroyed = false,
    busy = false;
  let observed = exposure(astro, body, time);
  const dialog = host.closest('dialog');
  const referenceSamples = new Map<string, Exposure>();
  const signal = new AbortController();
  host.innerHTML = `<section class="ey-bench" aria-label="Measure a dated planetary disc">
    <header class="ey-top"><div><h3>Measure the planetary disc</h3>
      <p>Set the brass wires against the two edges. Pin a second date to compare the discs at one scale.</p></div>
      <label>Planet <select data-ey="body" aria-label="Eyepiece planet">${SUBJECTS.map((p) => `<option>${p}</option>`).join('')}</select></label>
    </header>
    <div class="ey-frame">
      <div class="ey-stage"><div class="ey-glass" data-ey="figure"></div>
        <div class="ey-field"><span>Field across</span><div class="ey-segment" aria-label="Field width">${[80, 40, 20, 10].map((width) => `<button type="button" data-field="${width}" title="Set field to ${width} arcseconds">${width}″</button>`).join('')}</div></div>
      </div>
      <section class="ey-work" aria-label="Micrometer readings">
        <div class="ey-date" data-ey="dateLabel"></div>
        <p class="ey-quantities"><strong data-ey="illumination"></strong> in sunlight<br><span data-ey="distance"></span> from Earth</p>
        <label class="ey-screw"><span>Wire separation <output data-ey="width"></output></span>
          <input data-ey="wire" type="range" min="0" max="80" step="0.1" aria-label="Wire separation"></label>
        <div class="ey-act"><button type="button" data-ey="check">Check reading</button><button type="button" data-ey="pin">Pin this date</button></div>
        <p class="ey-feedback" data-ey="feedback" role="status"></p>
      </section>
    </div>
    <section class="ey-clock" aria-label="Observation date">
      <div class="ey-datecontrols"><button type="button" data-ey="prev" aria-label="−1 day · Previous observation day">−1 day</button>
        <button type="button" class="ey-play" data-ey="play">Play dates</button>
        <button type="button" data-ey="next" aria-label="+1 day · Next observation day">+1 day</button>
        <label>UTC date <input data-ey="dateInput" aria-label="Eyepiece UTC date" type="date" min="${isoDay(MIN_TIME)}" max="${isoDay(MAX_TIME)}"></label>
      </div>
      <div class="ey-timeline"><input data-ey="timeline" aria-label="Scrub observation date" type="range" min="0" step="1">
        <span data-ey="begin"></span><span data-ey="end"></span></div>
      <div class="ey-modes"><button type="button" data-ey="venus">Venus, 2024–25</button><button type="button" data-ey="atlas">Use atlas date &amp; planet</button></div>
    </section>
    <div class="ey-divider"><h4>Observation slips</h4><button type="button" data-ey="save">Save plate as SVG</button></div>
    <p class="ey-sliphelp" data-ey="pinLegend">Each blue square spans 80″. Select a slip to return to its date.</p>
    <div class="ey-slips" data-ey="pins" aria-label="Pinned observations"></div>
    <p class="ey-status" data-ey="message" role="status"></p>
    <details class="ey-method"><summary>How to read the eyepiece</summary>
      <p>Both measuring wires move together. Drag either wire, roll the brass screw up or down, or use the separation slider. Arrow keys move the slider by 0.1″. A tighter field enlarges the disc and its ruler together. If its edge leaves the field, select a wider one.</p>
      <p>Each exposure is calculated for 00:00 UTC at Earth’s centre. Every bright limb faces right and a fine outline marks the full globe. The view uses a sphere of mean planetary radius and omits rings, atmospheric blurring and the planet’s orientation. Dates include geometries too close to the Sun for ordinary observing.</p>
      <p>The reference pair follows Venus as it approaches Earth. The slips are kept in this browser when storage is available. A saved plate embeds its images, type and scale for offline use or printing. <a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">JPL planetary radii</a> · <a href="https://ssd.jpl.nasa.gov/horizons/" target="_blank" rel="noreferrer">JPL Horizons</a></p>
    </details></section>`;
  const element = <T extends HTMLElement = HTMLElement>(key: string) =>
    host.querySelector<T>(`[data-ey="${key}"]`)!;
  const write = (key: string, text: string) => {
    element(key).textContent = text;
  };
  const note = (text: string) => write('message', text);
  const selectedPin = () => pins.find((p) => sameObservation(p, observed));
  function paintFigure() {
    element('figure').innerHTML = instrument(observed, field, opening, id);
    element<HTMLInputElement>('wire').max = String(field);
    element<HTMLInputElement>('wire').value = String(opening);
    element<HTMLInputElement>('wire').setAttribute(
      'aria-valuetext',
      readingText(opening) + ' separation',
    );
    write('width', readingText(opening));
    for (const button of host.querySelectorAll<HTMLButtonElement>('[data-field]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.field) === field));
    }
    const clips = observed.width > field;
    const feedback = clips
      ? 'The disc extends beyond the field. Widen it to see both edges.'
      : measured
        ? `${matchText(opening, observed.width)}. Model diameter ${readingText(observed.width)}.`
        : 'Drag a wire, or roll the brass screw up or down.';
    write('feedback', feedback);
    element<HTMLButtonElement>('check').disabled = clips;
    element('figure').setAttribute('data-clipped', String(clips));
    const existing = selectedPin();
    const update = existing && measured && existing.reading !== opening;
    write('pin', update ? 'Save wire reading' : existing ? 'Date pinned' : 'Pin this date');
    element<HTMLButtonElement>('pin').disabled =
      (!!existing && !update) || (!existing && pins.length >= MAX_PINS);
  }
  function paintObservation() {
    observed = exposure(astro, body, time);
    write('dateLabel', formattedDate(time));
    write('illumination', percentLit(observed.lit));
    write('distance', observed.distance.toFixed(3) + ' au');
    element<HTMLSelectElement>('body').value = body;
    element<HTMLInputElement>('dateInput').value = isoDay(time);
    const timeline = element<HTMLInputElement>('timeline');
    timeline.max = String((season.end - season.start) / DAY);
    timeline.value = String((time - season.start) / DAY);
    timeline.setAttribute('aria-valuetext', formattedDate(time) + ' UTC');
    write('begin', formattedDate(season.start));
    write('end', formattedDate(season.end));
    element<HTMLButtonElement>('prev').disabled = time === MIN_TIME;
    element<HTMLButtonElement>('next').disabled = time === MAX_TIME;
    paintFigure();
    markSlips();
  }
  function markSlips() {
    for (const button of host.querySelectorAll<HTMLButtonElement>('[data-recall]')) {
      const pin = pins[Number(button.dataset.recall)];
      if (pin && sameObservation(pin, observed)) button.setAttribute('aria-current', 'date');
      else button.removeAttribute('aria-current');
    }
  }
  function paintPins() {
    element('pins').innerHTML = pins
      .map((pin, i) => {
        const key = pin.body + '/' + pin.time;
        let sample = referenceSamples.get(key);
        if (!sample) {
          sample = exposure(astro, pin.body, pin.time);
          referenceSamples.set(key, sample);
        }
        const info =
          pin.reading === null
            ? readingText(sample.width) + ' model'
            : readingText(pin.reading) + ' measured';
        return `<article class="ey-slip"><button type="button" data-recall="${i}" aria-label="Recall ${pin.body}, ${formattedDate(pin.time)}">
        ${contact(sample, id + '-pin-' + i, pin.reading)}
        <b>${pin.body}</b><span>${formattedDate(pin.time)}</span><small>${encodeText(percentLit(sample.lit))} lit · ${info}</small>
        </button><div><em>${pin.reference ? 'Reference' : 'Pinned'}</em><button type="button" data-remove="${i}" aria-label="Remove ${pin.body}, ${formattedDate(pin.time)}" title="Remove this slip">×</button></div></article>`;
      })
      .join('');
    const pinHelp =
      pins.length === MAX_PINS
        ? 'The five slips share one 80″ field. Remove a slip to make room for another.'
        : pins.length === 1
          ? 'The blue square spans 80″. Pin another date to compare at the same scale.'
          : pins.length
            ? `All ${pins.length} slips use the same 80″ field. Select a slip to return to its date.`
            : 'Pin an observation to start your comparison.';
    write('pinLegend', pinHelp);
    element<HTMLButtonElement>('save').disabled = busy || pins.length === 0;
    markSlips();
  }
  function persist(text: string) {
    try {
      localStorage.setItem(STORE, JSON.stringify(pins));
      note(text);
    } catch {
      note(text + ' Browser storage is unavailable. Save the plate to keep it.');
    }
    paintPins();
    paintFigure();
  }
  function stop() {
    window.clearInterval(playTimer);
    playTimer = undefined;
    write('play', 'Play dates');
    element('play').setAttribute('aria-pressed', 'false');
  }
  function chooseDay(next: number, changeWindow = false) {
    const day = utcDay(next);
    if (changeWindow || day < season.start || day > season.end) season = windowFor(day);
    time = day;
    measured = false;
    paintObservation();
  }
  function setOpening(value: number) {
    opening = Math.min(field, Math.max(0, Math.round(value * 10) / 10));
    measured = false;
    paintFigure();
  }
  function start() {
    if (playTimer !== undefined) {
      stop();
      return;
    }
    if (time >= season.end) chooseDay(season.start);
    write('play', 'Pause dates');
    element('play').setAttribute('aria-pressed', 'true');
    playTimer = window.setInterval(() => {
      if (document.hidden || (dialog && !dialog.open) || time >= season.end) {
        stop();
        return;
      }
      chooseDay(Math.min(time + DAY, season.end));
      if (time === season.end) stop();
    }, 85);
  }
  async function save() {
    if (!pins.length || busy) return;
    stop();
    busy = true;
    paintPins();
    note('Preparing the engraved plate…');
    const snapshot = pins.map((p) => ({ ...p }));
    try {
      const svg = await paperRecord(snapshot, astro);
      if (destroyed) return;
      if (outstandingUrl) URL.revokeObjectURL(outstandingUrl);
      outstandingUrl = URL.createObjectURL(
        new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      );
      const link = document.createElement('a');
      link.href = outstandingUrl;
      link.download = recordName(snapshot);
      host.append(link);
      link.click();
      link.remove();
      note('Plate prepared. The SVG opens offline and can be printed.');
    } catch {
      if (!destroyed)
        note('The plate could not be prepared. Your observations remain in the drawer.');
    } finally {
      if (!destroyed) {
        busy = false;
        paintPins();
      }
    }
  }
  host.addEventListener(
    'click',
    (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!button || button.disabled) return;
      const command = button.dataset.ey;
      if (command === 'play') {
        start();
        return;
      }
      stop();
      if (button.dataset.field) {
        field = Number(button.dataset.field);
        setOpening(Math.min(opening, field));
        return;
      }
      const recall = button.dataset.recall,
        remove = button.dataset.remove;
      if (recall !== undefined) {
        const pin = pins[Number(recall)];
        body = pin.body;
        chooseDay(pin.time, true);
        if (pin.reading !== null) {
          field = Math.max(
            field,
            pin.reading > 40 ? 80 : pin.reading > 20 ? 40 : pin.reading > 10 ? 20 : 10,
          );
          opening = pin.reading;
          measured = true;
          paintFigure();
        }
        return;
      }
      if (remove !== undefined) {
        const index = Number(remove);
        pins.splice(index, 1);
        persist('Slip removed.');
        (
          host.querySelector<HTMLButtonElement>(
            `[data-recall="${Math.max(0, Math.min(index, pins.length - 1))}"]`,
          ) ?? element('pin')
        ).focus();
        return;
      }
      switch (command) {
        case 'prev':
          chooseDay(time - DAY);
          break;
        case 'next':
          chooseDay(time + DAY);
          break;
        case 'venus':
          body = 'Venus';
          field = 80;
          opening = 20;
          chooseDay(OPEN_VENUS, true);
          break;
        case 'atlas':
          if (atlas) {
            const chosen = atlas.planet;
            if (chosen === 'Earth') {
              note('Earth is the observer. Choose another planet in the eyepiece.');
              chooseDay(atlas.time, true);
            } else {
              body = chosen;
              chooseDay(atlas.time, true);
            }
          }
          break;
        case 'check':
          measured = true;
          paintFigure();
          break;
        case 'pin': {
          const existing = selectedPin();
          if (existing) {
            if (measured) {
              existing.reading = opening;
              existing.reference = false;
              persist('Wire reading saved on this slip.');
            }
            break;
          }
          if (pins.length < MAX_PINS) {
            pins.push({ body, time, reading: measured ? opening : null, reference: false });
            sequencePins(pins);
            persist(
              pins.length === MAX_PINS
                ? 'Five slips pinned. Remove one to add another.'
                : 'Observation pinned.',
            );
          }
          break;
        }
        case 'save':
          void save();
          break;
      }
    },
    { signal: signal.signal },
  );
  element('body').addEventListener(
    'change',
    () => {
      stop();
      body = element<HTMLSelectElement>('body').value as Subject;
      measured = false;
      paintObservation();
    },
    { signal: signal.signal },
  );
  const dateInput = element<HTMLInputElement>('dateInput');
  dateInput.addEventListener(
    'change',
    () => {
      stop();
      if (!dateInput.value || !dateInput.validity.valid) {
        dateInput.value = isoDay(time);
        return;
      }
      const day = Date.parse(dateInput.value + 'T00:00:00Z');
      if (Number.isFinite(day)) chooseDay(day);
    },
    { signal: signal.signal },
  );
  element('timeline').addEventListener(
    'input',
    () => {
      stop();
      chooseDay(season.start + element<HTMLInputElement>('timeline').valueAsNumber * DAY);
    },
    { signal: signal.signal },
  );
  element('wire').addEventListener(
    'input',
    () => {
      stop();
      setOpening(element<HTMLInputElement>('wire').valueAsNumber);
    },
    { signal: signal.signal },
  );
  const figure = element('figure');
  let pointer: { id: number; grip: boolean; y: number; opening: number } | null = null;
  function point(e: PointerEvent) {
    const ctm = figure.querySelector('svg')?.getScreenCTM();
    return ctm ? new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse()) : null;
  }
  figure.addEventListener(
    'pointerdown',
    (e) => {
      if (pointer !== null || e.button !== 0) return;
      const p = point(e);
      if (!p) return;
      const grip = p.x >= 365 && p.x <= 430 && p.y >= 94 && p.y <= 180;
      if (!grip && Math.hypot(p.x - 218, p.y - 140) > 104) return;
      e.preventDefault();
      stop();
      pointer = { id: e.pointerId, grip, y: p.y, opening };
      figure.setPointerCapture(e.pointerId);
      if (!grip) setOpening(wireWidthAtPoint(p.x, field));
    },
    { signal: signal.signal },
  );
  figure.addEventListener(
    'pointermove',
    (e) => {
      if (pointer?.id !== e.pointerId) return;
      const p = point(e);
      if (p)
        setOpening(
          pointer.grip
            ? pointer.opening + ((pointer.y - p.y) * field) / 180
            : wireWidthAtPoint(p.x, field),
        );
    },
    { signal: signal.signal },
  );
  figure.addEventListener(
    'lostpointercapture',
    () => {
      pointer = null;
    },
    { signal: signal.signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal: signal.signal },
  );
  dialog?.addEventListener('close', stop, { signal: signal.signal });
  element('play').setAttribute('aria-pressed', 'false');
  paintPins();
  paintObservation();
  return {
    update(next) {
      atlas = { ...next };
      write('atlas', next.planet === 'Earth' ? 'Use atlas date' : 'Use atlas date & planet');
      element<HTMLButtonElement>('atlas').title =
        `Open ${formattedDate(next.time)} UTC${next.planet === 'Earth' ? '' : ', ' + next.planet}`;
    },
    destroy() {
      stop();
      destroyed = true;
      signal.abort();
      if (outstandingUrl) URL.revokeObjectURL(outstandingUrl);
      host.replaceChildren();
    },
  };
};
