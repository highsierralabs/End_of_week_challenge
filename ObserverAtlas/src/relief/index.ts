import { DAY, MAX_TIME, MIN_TIME, PLANETS, OPENING_TIME } from '../contracts.ts';
import type { AtlasState, MountLeaf, Planet } from '../contracts.ts';
import { PLATES } from './mechanism.ts';
import type { Pose } from './mechanism.ts';
import type { CameraChoice, ReliefStage } from './stage.ts';
import './relief.css';

const names: Record<Pose, string> = {
  folio: 'Folio',
  wheel: 'Orrery',
  overhead: 'Overhead',
  edge: 'Edge',
  leaf: 'Sky leaf',
};
const fmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
function fallbackPlate(planet: Planet, lift: number) {
  const baseline = 218;
  const items = PLATES.slice()
    .reverse()
    .map((layer) => {
      const y = baseline - (7 - layer.index) * (8 + lift * 13),
        r = layer.rim * 59,
        labelY = 44 + layer.index * 25;
      return `<g><ellipse cx="218" cy="${y + 3}" rx="${r}" ry="${r * 0.12}" fill="#a58b60" stroke="#705b39"/>
      <ellipse cx="218" cy="${y}" rx="${r}" ry="${r * 0.12}" fill="${layer.ink}" stroke="${planet === layer.body ? '#8f382b' : '#665844'}" stroke-width="${planet === layer.body ? 2 : 1}"/>
      <ellipse cx="218" cy="${y - 2}" rx="8" ry="3" fill="#d6b773" stroke="#715a35"/>
      <path d="M${221 + r} ${y}H407L440 ${labelY}h8" fill="none" stroke="#8e794d" stroke-width=".9"/>
      <text x="453" y="${labelY + 5}" fill="#463a2d" font-family="Georgia,serif" font-size="17">${layer.body}</text></g>`;
    })
    .join('');
  return `<svg viewBox="0 0 550 260" role="img" aria-label="Cutaway showing the eight paper layers from the small Mercury wheel above to Neptune below"><path d="M218 19V226" stroke="#9b7942" stroke-width="5"/>${items}</svg>`;
}
export const mountRelief: MountLeaf = (host, astro, actions) => {
  const section = document.createElement('section');
  section.className = 'relief';
  section.dataset.renderer = 'loading';
  section.setAttribute('aria-label', 'The orrery in relief');
  section.innerHTML = `
    <div class="relief-frame">
      <div class="relief-port"></div>
      <div class="relief-loading" role="status"><span>Opening the bound instrument…</span></div>
      <div class="relief-fallback" hidden><div class="relief-diagram"></div><p class="relief-fallback-note"></p><button type="button" class="relief-retry">Retry 3D view</button></div>
      <p class="relief-hint">Drag to orbit · pinch or scroll to magnify</p>
    </div>
    <div class="relief-views">
      <div class="relief-presets" role="group" aria-label="Camera position">${Object.entries(names)
        .map(
          ([key, name]) =>
            `<button type="button" data-pose="${key}" aria-pressed="false">${name}</button>`,
        )
        .join('')}</div>
      <div class="relief-zooms"><button type="button" data-zoom="out" aria-label="Zoom out of the 3D model">−</button><button type="button" data-zoom="in" aria-label="Zoom into the 3D model">+</button></div>
    </div>
    <div class="relief-tools">
      <div class="relief-bench">
        <div class="relief-bench-title"><strong>The paper stack</strong><button type="button" class="relief-lift-toggle">Lift discs</button></div>
        <label class="relief-slider"><span>Separation</span><input class="relief-lift" type="range" min="0" max="100" step="1" value="0"><output>0%</output></label>
        <label class="relief-slider"><span>Leaf angle</span><input class="relief-hinge" type="range" min="4" max="72" value="13"><output>13°</output></label>
      </div>
      <div class="relief-specimen">
        <label><span>Inspect a wheel</span><select class="relief-planet">${PLANETS.map((p) => `<option>${p}</option>`).join('')}</select></label>
        <button type="button" class="relief-detail">Look closer ↗</button>
        <p class="relief-reading"></p>
      </div>
      <div class="relief-clock">
        <label><span>Instrument date · UTC</span><input class="relief-date" type="date" min="1800-01-01" max="2050-12-31"></label>
        <div class="relief-playback"><button type="button" data-step="-1" aria-label="Step back one day">‹</button><button type="button" class="relief-play" aria-pressed="false">▶ Run</button><button type="button" data-step="1" aria-label="Step forward one day">›</button></div>
      </div>
    </div>`;
  host.append(section);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    section.querySelector<T>(selector)!;
  const viewport = get('.relief-port'),
    loading = get('.relief-loading'),
    fallback = get('.relief-fallback'),
    hint = get('.relief-hint');
  const liftInput = get<HTMLInputElement>('.relief-lift'),
    hingeInput = get<HTMLInputElement>('.relief-hinge');
  const liftVal = liftInput.nextElementSibling!,
    hingeVal = hingeInput.nextElementSibling!;
  const liftToggle = get<HTMLButtonElement>('.relief-lift-toggle'),
    select = get<HTMLSelectElement>('.relief-planet');
  const date = get<HTMLInputElement>('.relief-date'),
    play = get<HTMLButtonElement>('.relief-play'),
    detail = get<HTMLButtonElement>('.relief-detail');
  const abort = new AbortController(),
    { signal } = abort;
  let stage: ReliefStage | undefined,
    pending: AbortController | undefined,
    lift = 0,
    hinge = 13;
  let state: Readonly<AtlasState> = {
    time: OPENING_TIME,
    planet: 'Mars',
    view: 'all',
    rate: 5,
    playing: false,
  };
  let playing = false,
    frame = 0,
    from = 0,
    destroyed = false,
    lastDay = NaN,
    lastSelection = '',
    lastDiagram = '';
  let liftFrame = 0;
  function camera(choice: CameraChoice) {
    section.dataset.pose = choice;
    for (const b of section.querySelectorAll<HTMLButtonElement>('[data-pose]'))
      b.setAttribute('aria-pressed', String(b.dataset.pose === choice));
    detail.setAttribute('aria-pressed', String(choice === 'detail'));
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
    frame = 0;
    from = 0;
    play.textContent = '▶ Run';
    play.setAttribute('aria-pressed', 'false');
  }
  function refresh() {
    if (destroyed) return;
    const day = Math.floor(state.time / DAY),
      p = state.planet;
    if (day !== lastDay) {
      date.value = new Date(state.time).toISOString().slice(0, 10);
      date.title = fmt.format(state.time);
      lastDay = day;
    }
    if (p !== lastSelection) {
      select.value = p;
      lastSelection = p;
    }
    const layer = PLATES[PLANETS.indexOf(p)],
      pos = astro.orbit(p, state.time);
    const read = 'Disc ' + layer.ordinal + ' · ' + pos.lon.toFixed(1) + '° heliocentric longitude';
    if (get('.relief-reading').textContent !== read) get('.relief-reading').textContent = read;
    liftInput.value = String(Math.round(100 * lift));
    liftVal.textContent = liftInput.value + '%';
    hingeInput.value = String(hinge);
    hingeVal.textContent = hinge + '°';
    liftToggle.textContent = lift > 0.52 ? 'Assemble' : 'Lift discs';
    stage?.update(state, lift, hinge);
    if (!fallback.hidden) {
      const key = p + '/' + Math.round(lift * 100);
      if (key !== lastDiagram) {
        get('.relief-diagram').innerHTML = fallbackPlate(p, lift);
        lastDiagram = key;
      }
    }
  }
  function fallbackTo(reason: string) {
    if (destroyed) return;
    stop();
    stage?.dispose();
    stage = undefined;
    section.dataset.renderer = 'fallback';
    loading.hidden = true;
    fallback.hidden = false;
    hint.hidden = true;
    get('.relief-fallback-note').textContent =
      reason + ' The cutaway shows each wheel in assembly order.';
    for (const b of section.querySelectorAll<HTMLButtonElement>(
      '[data-pose],[data-zoom],.relief-detail',
    ))
      b.disabled = true;
    hingeInput.disabled = true;
    lastDiagram = '';
    refresh();
  }
  async function load() {
    pending?.abort();
    pending = new AbortController();
    const controller = pending;
    section.dataset.renderer = 'loading';
    fallback.hidden = true;
    loading.hidden = false;
    hint.hidden = true;
    try {
      const m = await import('./stage.ts');
      if (controller.signal.aborted || destroyed) return;
      const fresh = await m.createStage(
        viewport,
        astro,
        {
          select: (p) => actions.setPlanet(p),
          camera,
          lost: () => fallbackTo('Graphics context lost.'),
        },
        controller.signal,
      );
      if (controller.signal.aborted || destroyed) {
        fresh.dispose();
        return;
      }
      stage = fresh;
      section.dataset.renderer = 'ready';
      loading.hidden = true;
      hint.hidden = false;
      for (const b of section.querySelectorAll<HTMLButtonElement>(
        '[data-pose],[data-zoom],.relief-detail',
      ))
        b.disabled = false;
      hingeInput.disabled = false;
      refresh();
    } catch {
      if (!controller.signal.aborted && !destroyed) fallbackTo('The WebGL2 model could not open.');
    }
  }
  function setLift(v: number, animate = false) {
    cancelAnimationFrame(liftFrame);
    liftFrame = 0;
    if (!animate || matchMedia('(prefers-reduced-motion:reduce)').matches) {
      lift = v;
      refresh();
      return;
    }
    const start = performance.now(),
      a = lift;
    function raise(t: number) {
      if (destroyed) return;
      const s = Math.min(1, (t - start) / 620);
      lift = a + (v - a) * s * s * (3 - 2 * s);
      refresh();
      if (s < 1) liftFrame = requestAnimationFrame(raise);
      else liftFrame = 0;
    }
    liftFrame = requestAnimationFrame(raise);
  }
  function tick(t: number) {
    if (!playing || destroyed) return;
    if (document.hidden) {
      stop();
      return;
    }
    if (from && t - from < 43) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (from) {
      const time = Math.min(MAX_TIME, state.time + (Math.min(170, t - from) * DAY * 18) / 1000);
      actions.setTime(time);
      if (time >= MAX_TIME) {
        stop();
        return;
      }
    }
    from = t;
    frame = requestAnimationFrame(tick);
  }
  liftInput.addEventListener('input', () => setLift(Number(liftInput.value) / 100), { signal });
  hingeInput.addEventListener(
    'input',
    () => {
      hinge = Number(hingeInput.value);
      refresh();
    },
    { signal },
  );
  liftToggle.addEventListener('click', () => setLift(lift > 0.52 ? 0 : 1, true), { signal });
  section
    .querySelectorAll<HTMLButtonElement>('[data-pose]')
    .forEach((b) =>
      b.addEventListener('click', () => stage?.pose(b.dataset.pose as Pose), { signal }),
    );
  section.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) =>
    b.addEventListener('click', () => stage?.zoom(b.dataset.zoom === 'in' ? 0.78 : 1.28), {
      signal,
    }),
  );
  detail.addEventListener('click', () => stage?.pose('detail'), { signal });
  select.addEventListener('change', () => actions.setPlanet(select.value as Planet), { signal });
  function changeDate() {
    if (!date.value || !date.validity.valid) return;
    const t = Date.parse(date.value + 'T00:00:00Z');
    if (Number.isFinite(t) && t >= MIN_TIME && t <= MAX_TIME && t !== state.time) {
      stop();
      actions.pause();
      actions.setTime(t);
    }
  }
  date.addEventListener('input', changeDate, { signal });
  date.addEventListener('change', changeDate, { signal });
  section.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        stop();
        actions.pause();
        actions.setTime(
          Math.min(MAX_TIME, Math.max(MIN_TIME, state.time + Number(b.dataset.step) * DAY)),
        );
      },
      { signal },
    ),
  );
  play.title = 'Advance eighteen days per second';
  play.addEventListener(
    'click',
    () => {
      if (playing) {
        stop();
        return;
      }
      if (state.time >= MAX_TIME) return;
      actions.pause();
      playing = true;
      from = 0;
      play.textContent = 'Ⅱ Pause';
      play.setAttribute('aria-pressed', 'true');
      frame = requestAnimationFrame(tick);
    },
    { signal },
  );
  get('.relief-retry').addEventListener('click', load, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal },
  );
  refresh();
  void load();
  return {
    update(next) {
      state = next;
      refresh();
    },
    destroy() {
      destroyed = true;
      stop();
      cancelAnimationFrame(liftFrame);
      pending?.abort();
      stage?.dispose();
      abort.abort();
      section.remove();
    },
  };
};
