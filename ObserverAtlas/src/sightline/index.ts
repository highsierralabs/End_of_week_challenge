import { DAY, MAX_TIME, MIN_TIME, PLANETS } from '../contracts.ts';
import type { AtlasState, MountLeaf } from '../contracts.ts';
import { engrave } from './engrave.ts';
import type { Drawing } from './engrave.ts';
import {
  FIRST_MARS,
  LAST_MARS,
  comparison,
  fromAtlas,
  isoDay,
  scene,
  withCivilDay,
} from './model.ts';
import type { DatedPair, Target } from './model.ts';
import type { Point } from './model.ts';
import './style.css';

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const timeOfDay = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});
const targetList = PLANETS.filter((p) => p !== 'Earth');
let nextId = 0;
function displayDate(t: number): string {
  return shortDate.format(t) + (t % DAY === 0 ? '' : ' · ' + timeOfDay.format(t) + ' UTC');
}
function angle(v: number | null): string {
  return v === null ? 'undefined' : v.toFixed(2) + '°';
}
function relative(v: number | null): string {
  if (v === null) return 'No bearing';
  if (Math.abs(v) < 0.005) return 'Same bearing';
  if (Math.abs(Math.abs(v) - 180) < 0.005) return 'Opposite bearings';
  return `${Math.abs(v).toFixed(2)}° ${v < 0 ? 'west' : 'east'}`;
}

export const mountSightline: MountLeaf = (host, astro, actions) => {
  const id = 'oa-sights-' + ++nextId;
  const dialog = host.closest('dialog');
  let target: Target = 'Mars',
    pair: DatedPair = { start: FIRST_MARS, end: LAST_MARS },
    pinned = false,
    progress = 1,
    closeView = false;
  let state: Readonly<AtlasState> | undefined,
    atlasKey = '',
    applying = false,
    animation = 0,
    lastFrame = 0;
  let transferFrame = 0;
  let drawing: Drawing | undefined;
  const leaf = document.createElement('section');
  leaf.className = 'sl-study';
  leaf.setAttribute('aria-label', 'Two sightings from Earth');
  leaf.innerHTML = `
    <div class="sl-opening"><p>Place the two sightings on one compass. Which way does the planet appear to move when Earth travels with it?</p>
      <label class="sl-target">Sighted world <select aria-label="Sighted world">${targetList.map((p) => '<option>' + p + '</option>').join('')}</select></label></div>
    <div class="sl-plates">
      <figure class="sl-plan"><svg role="img" class="sl-map"></svg><figcaption><span class="sl-rule sl-first"></span> First sight <span class="sl-rule sl-second"></span> Second sight <button type="button" data-closeview aria-pressed="false">Enlarge sightings</button></figcaption></figure>
      <figure class="sl-compass"><div class="sl-compass-title">The bearing compass</div><svg role="img"></svg>
      <figcaption><span>First <b data-bearing="first"></b></span><span>Second <b data-bearing="second"></b></span><button type="button" data-transfer>Transfer the sights</button></figcaption></figure>
      <svg class="sl-transfer" aria-hidden="true" hidden></svg>
    </div>
    <div class="sl-comparison"><div class="sl-result"><span>Shift of the second sight</span><strong data-shift></strong></div>
      <div class="sl-interpret"><p data-explain></p>
      <div class="sl-mode" role="group" aria-label="Earth in the second sight"><button type="button" data-mode="moving">Let Earth travel</button><button type="button" data-mode="fixed">Pin Earth at sight I</button></div></div></div>
    <div class="sl-clock"><button type="button" data-play>Replay the interval</button><label>Second sight <output></output><input type="range" min="0" max="1000" value="1000" step="1" aria-label="Travel between the two dates"></label></div>
    <div class="sl-pins"><label><span>First date · UTC</span><input type="date" data-pin="first" aria-label="First sight date"></label>
      <label><span>Last date · UTC</span><input type="date" data-pin="last" aria-label="Last sight date"></label>
      <div class="sl-pin-buttons"><button type="button" data-reset>Mars, 2022</button><button type="button" data-match>Match atlas</button></div>
      <button type="button" data-apply>Use this sight in the atlas ↗</button></div>
    <p class="sl-message" role="status"></p>
    <details class="sl-reading"><summary>How to read the bearings</summary><p>The left sheet uses one scale in astronomical units. Look down on the ecliptic. Draw a line from each Earth position through the planet, then slide both lines parallel to themselves onto the compass. From the common pivot, longitude increases counterclockwise from the fixed J2000 zero.</p>
      <p>The shift is the smaller angle between the two endpoint directions. Over a long interval the planet may have made whole turns or reversed between them. The compass uses simultaneous geometric positions. The atlas star chart also accounts for light travel time and aberration. The portraits are enlarged.</p></details>`;
  host.append(leaf);
  const element = <T extends Element = HTMLElement>(s: string) => leaf.querySelector<T>(s)!;
  const map = element<SVGSVGElement>('.sl-map'),
    compass = element<SVGSVGElement>('.sl-compass svg');
  const planet = element<HTMLSelectElement>('.sl-target select');
  const slider = element<HTMLInputElement>('.sl-clock input');
  const startInput = element<HTMLInputElement>('[data-pin=first]'),
    endInput = element<HTMLInputElement>('[data-pin=last]');
  const message = element('.sl-message'),
    play = element<HTMLButtonElement>('[data-play]');
  const overlay = element<SVGSVGElement>('.sl-transfer'),
    transfer = element<HTMLButtonElement>('[data-transfer]');
  const signalController = new AbortController();
  const { signal } = signalController;
  const currentTime = () => Math.round(pair.start + (pair.end - pair.start) * progress);
  function paint() {
    stopTransfer();
    const time = currentTime();
    const first = scene(astro, target, pair.start),
      second = scene(astro, target, time);
    const results = comparison(first, second, pinned);
    drawing?.render(second, pinned);
    element('[data-bearing=first]').textContent = angle(results.first.bearing);
    element('[data-bearing=second]').textContent = angle(results.second.bearing);
    element('[data-shift]').textContent = relative(results.change);
    element('.sl-clock output').textContent = shortDate.format(time);
    slider.value = String(Math.round(progress * 1000));
    slider.setAttribute('aria-valuetext', displayDate(time));
    for (const mode of leaf.querySelectorAll<HTMLButtonElement>('[data-mode]'))
      mode.setAttribute('aria-pressed', String((mode.dataset.mode === 'fixed') === pinned));
    let explanation: string;
    const worked = target === 'Mars' && pair.start === FIRST_MARS && pair.end === LAST_MARS;
    if (time === pair.start)
      explanation =
        'Both sights begin at the same pins. Advance the second sight to separate their directions.';
    else if (worked && progress === 1)
      explanation = pinned
        ? 'Keep Earth at its October pin. The same journey of Mars now shifts its bearing east. Release the pin to let Earth draw alongside it.'
        : 'Both planets advanced around the Sun. As Earth drew alongside Mars, the second sight swung west. Pin Earth at its October position and compare.';
    else
      explanation = pinned
        ? `Earth stays at its first pin while ${target} moves. The open mark on the plan shows where Earth actually travelled.`
        : `Follow the dashed first sight and the brass second sight from Earth to ${target}. Pin Earth to isolate the change made by the observer’s motion.`;
    element('[data-explain]').textContent = explanation;
  }
  function rebuild() {
    stop();
    message.textContent = '';
    drawing?.dispose();
    drawing = engrave(map, compass, id, astro, target, pair, closeView);
    element('[data-closeview]').setAttribute('aria-pressed', String(closeView));
    element('[data-closeview]').textContent = closeView ? 'Include the Sun' : 'Enlarge sightings';
    planet.value = target;
    startInput.value = isoDay(pair.start);
    endInput.value = isoDay(pair.end);
    startInput.min = isoDay(MIN_TIME);
    startInput.max = endInput.value;
    endInput.min = startInput.value;
    endInput.max = isoDay(MAX_TIME);
    slider.disabled = pair.start === pair.end;
    play.disabled = slider.disabled;
    paint();
  }
  function stop() {
    stopTransfer();
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    lastFrame = 0;
    play.textContent = 'Replay the interval';
    play.setAttribute('aria-pressed', 'false');
  }
  function stopTransfer() {
    if (transferFrame) cancelAnimationFrame(transferFrame);
    if (transferFrame && message.textContent?.startsWith('Sliding both sights'))
      message.textContent = '';
    transferFrame = 0;
    overlay.setAttribute('hidden', '');
    transfer.setAttribute('aria-busy', 'false');
  }
  function transferSights() {
    stop();
    const rays = drawing?.transfer();
    if (!rays?.length) return;
    const done =
      'Both rules keep their direction as their Earth pivots meet at the centre of the compass.';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      message.textContent = done;
      return;
    }
    const rect = element('.sl-plates').getBoundingClientRect();
    overlay.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    overlay.removeAttribute('hidden');
    transfer.setAttribute('aria-busy', 'true');
    message.textContent = 'Sliding both sights parallel onto the compass…';
    const start = performance.now(),
      duration = 1180,
      delay = 240;
    const move = (a: Point, b: Point, t: number) => ({
      x: a.x + (b.x - a.x) * t - rect.left,
      y: a.y + (b.y - a.y) * t - rect.top,
    });
    const layout = (stamp: number) => {
      overlay.innerHTML = rays
        .map((ray, i) => {
          const fraction = Math.min(1, Math.max(0, (stamp - start - i * delay) / duration));
          const t = fraction * fraction * (3 - 2 * fraction);
          const a = move(ray.start[0], ray.end[0], t),
            b = move(ray.start[1], ray.end[1], t);
          const ink = i ? '#9b4c35' : '#315d77';
          const segment = `x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"`;
          return `<line ${segment} stroke="#f9e4b3" stroke-width="5" stroke-linecap="round"/><line ${segment} stroke="${ink}" stroke-width="2.4" ${i ? '' : 'stroke-dasharray="5 2.6"'}/><circle cx="${a.x}" cy="${a.y}" r="4.2" fill="#d8bc77" stroke="${ink}" stroke-width="1.7"/><circle cx="${b.x}" cy="${b.y}" r="2.1" fill="${ink}"/>`;
        })
        .join('');
      if (stamp - start < duration + delay + 350) transferFrame = requestAnimationFrame(layout);
      else {
        stopTransfer();
        message.textContent = done;
      }
    };
    transferFrame = requestAnimationFrame(layout);
  }
  function advance(stamp: number) {
    if (!animation) return;
    if (lastFrame) {
      progress = Math.min(1, progress + Math.min(120, stamp - lastFrame) / 6500);
      paint();
    }
    lastFrame = stamp;
    if (progress === 1) {
      stop();
      return;
    }
    animation = requestAnimationFrame(advance);
  }
  function useAtlas() {
    if (!state) return;
    target = state.planet === 'Earth' ? 'Mars' : state.planet;
    pair = fromAtlas(state.time);
    pinned = false;
    progress = state.time === pair.start ? 0 : 1;
    rebuild();
    if (state.planet === 'Earth')
      message.textContent = 'Earth is the observing place. The instrument is sighting Mars.';
  }
  function setDate(input: HTMLInputElement, first: boolean) {
    const previous = first ? pair.start : pair.end;
    const date = withCivilDay(previous, input.value);
    if (date === null || !input.validity.valid || (first ? date > pair.end : date < pair.start)) {
      input.value = isoDay(previous);
      message.textContent = 'Choose two dates in order, from 1800 through 2050.';
      return;
    }
    pair = first ? { ...pair, start: date } : { ...pair, end: date };
    progress = 1;
    rebuild();
  }
  planet.addEventListener(
    'change',
    () => {
      target = planet.value as Target;
      rebuild();
    },
    { signal },
  );
  startInput.addEventListener('change', () => setDate(startInput, true), { signal });
  endInput.addEventListener('change', () => setDate(endInput, false), { signal });
  slider.addEventListener(
    'input',
    () => {
      stop();
      progress = slider.valueAsNumber / 1000;
      paint();
    },
    { signal },
  );
  play.addEventListener(
    'click',
    () => {
      if (animation) {
        stop();
        return;
      }
      if (progress === 1) progress = 0;
      message.textContent = '';
      paint();
      play.textContent = 'Pause replay';
      play.setAttribute('aria-pressed', 'true');
      animation = requestAnimationFrame(advance);
    },
    { signal },
  );
  for (const button of leaf.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    button.addEventListener(
      'click',
      () => {
        pinned = button.dataset.mode === 'fixed';
        paint();
      },
      { signal },
    );
  }
  element('[data-reset]').addEventListener(
    'click',
    () => {
      target = 'Mars';
      pair = { start: FIRST_MARS, end: LAST_MARS };
      pinned = false;
      progress = 1;
      rebuild();
    },
    { signal },
  );
  element('[data-match]').addEventListener('click', useAtlas, { signal });
  element('[data-closeview]').addEventListener(
    'click',
    () => {
      closeView = !closeView;
      rebuild();
    },
    { signal },
  );
  transfer.addEventListener('click', transferSights, { signal });
  window.addEventListener('resize', stopTransfer, { signal });
  element('[data-apply]').addEventListener(
    'click',
    () => {
      const chosen = target,
        when = currentTime();
      stop();
      applying = true;
      try {
        actions.pause();
        actions.setPlanet(chosen);
        actions.setTime(when);
      } finally {
        applying = false;
      }
      if (dialog?.open) dialog.close();
    },
    { signal },
  );
  dialog?.addEventListener('close', stop, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal },
  );
  rebuild();
  return {
    update(next) {
      state = { ...next };
      const key = next.planet + '/' + next.time;
      if (applying) {
        atlasKey = key;
        return;
      }
      if (key !== atlasKey) {
        atlasKey = key;
        useAtlas();
      }
    },
    destroy() {
      stop();
      signalController.abort();
      drawing?.dispose();
      leaf.remove();
    },
  };
};
