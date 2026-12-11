import { OPENING_TIME, portrait, type MountLeaf } from '../contracts.ts';
import {
  buildWalk,
  dateStamp,
  earthBead,
  length,
  numbers,
  settingValue,
  significant,
  windowSpan,
  worlds,
  type Anchor,
  type Lens,
  type Setting,
  type World,
} from './model.ts';
import { tape, windlass } from './engrave.ts';
import { fieldSheet } from './field.ts';
import './style.css';

export const mountScaleWalk: MountLeaf = (host, astro, actions) => {
  let time = OPENING_TIME,
    linked: World | undefined,
    world: World = 'Earth',
    setting: Setting = { ...earthBead };
  let walk = buildWalk(astro, time, setting),
    step = 0.75,
    lens: Lens = 'route',
    centre = (walk.low + walk.high) / 2;
  let caliperSpan = walk.stations[3].diameter * 4,
    angle = 0;
  const f = new AbortController(),
    options = { signal: f.signal };
  host.innerHTML = `<section class="sw"><div class="sw-mast"><div class="sw-flower" aria-hidden="true">✥</div><h3>Unreel the solar system</h3><output class="sw-date"></output></div>
    <p class="sw-intro"></p>
    <div class="sw-presets" role="group" aria-label="Choose a model scale"><button type="button" data-preset="earth">A 1 mm Earth</button><button type="button" data-preset="2">2 m table</button><button type="button" data-preset="20">20 m room</button><button type="button" data-preset="100">100 m field</button></div>
    <form class="sw-settings"><label>Set by <select name="anchor"><option value="earth">Earth bead · mm</option><option value="route">Neptune mark · m</option></select></label><label>Measure <input type="number" name="measure" min="0" step="any" required value="1" /></label><button>Set scale</button><output class="sw-error" role="status"></output></form>
    <div class="sw-board"><div class="sw-boardhead"><span>Surveyor’s winding tape</span><output class="sw-reading"></output></div><div class="sw-works"><div class="sw-reelbox"><button type="button" class="sw-reel" aria-label="Wind the surveyor’s reel; use left and right arrow keys" title="Drag around the spool or use the arrow keys">${windlass()}</button><span>Turn to wind</span></div><div class="sw-tape"></div></div>
    <div class="sw-tools"><div role="group" aria-label="Ruler view"><button type="button" data-lens="route">Whole route</button><button type="button" data-lens="inner">Inner worlds</button><button type="button" data-lens="disc">Fit disc</button></div><label class="sw-wind">Wind tape <input type="range" min="0" max="10000" value="5000" aria-label="Wind tape along route" /></label></div></div>
    <p class="sw-note">Each flag places a Sun-to-planet radius on one straight tape. The coloured discs share the ruler’s scale. Choose a station and fit its disc to read the caliper.</p>
    <div class="sw-stop"><img width="68" height="68" alt="" /><div><p class="sw-kicker">Selected station</p><h4 class="sw-name"></h4><p class="sw-detail"></p></div><div class="sw-shift"><button type="button" class="sw-prev" aria-label="Previous world">‹</button><button type="button" class="sw-next" aria-label="Next world">›</button></div></div>
    <div class="sw-ledger"><div class="sw-ledgerhead"><div><p class="sw-kicker">From the Sun’s centre</p><h4>The field itinerary</h4></div><label>My step <input name="step" type="number" min=".1" max="2" step=".01" value=".75" /> m</label></div><p>Place the Sun at zero. Walk in a straight line and plant each flag at its measured mark. Steps estimate the gap since the last flag.</p>
    <table><thead><tr><th scope="col">Station</th><th scope="col">From Sun</th><th scope="col">Last gap</th><th scope="col">Steps</th><th scope="col">Diameter</th></tr></thead><tbody></tbody></table><p class="sw-longwalk"></p>
    <div class="sw-fieldfoot"><div><strong>Carry the field sheet</strong><p>Print at 100% on A4 or Letter. Use the 50 mm rule to check the bead gauge.</p></div><div class="sw-file-actions"><button type="button" class="sw-print" disabled>Print field sheet</button><button type="button" class="sw-save">Save field sheet · SVG</button></div></div><output class="sw-status" role="status"></output></div>
    <details class="sw-method"><summary>How to read the measures</summary><p>The atlas folds each planet’s dated Sun-centre radius onto one straight tape. The gap between two flags measures their difference in radius. The planets occupy different directions in space. Planet widths use volume-equivalent mean diameters and omit rings. The Sun uses the IAU nominal diameter.</p><p class="sw-scale"></p><p><a href="https://ssd.jpl.nasa.gov/planets/phys_par.html" target="_blank" rel="noreferrer">JPL planetary measures</a> · <a href="https://ssd.jpl.nasa.gov/astro_par.html" target="_blank" rel="noreferrer">Astronomical unit</a> · <a href="https://arxiv.org/abs/1510.07674" target="_blank" rel="noreferrer">IAU nominal Sun</a></p></details></section>`;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const station = () => walk.stations[worlds.indexOf(world)];
  const span = () => windowSpan(walk, lens, caliperSpan);
  const board = q('.sw-tape'),
    reel = q<HTMLButtonElement>('.sw-reel'),
    range = q<HTMLInputElement>('.sw-wind input');
  const anchor = q<HTMLSelectElement>('[name=anchor]'),
    measure = q<HTMLInputElement>('[name=measure]'),
    stepBox = q<HTMLInputElement>('[name=step]');
  const press = document.createElement('iframe');
  press.className = 'sw-press';
  press.title = 'Printable scale-walk field sheet';
  press.setAttribute('aria-hidden', 'true');
  press.tabIndex = -1;
  press.addEventListener(
    'load',
    () => {
      if (press.contentDocument?.body) q<HTMLButtonElement>('.sw-print').disabled = false;
    },
    options,
  );
  press.srcdoc =
    '<!doctype html><html lang="en"><head><title>The Scale Walk · Field sheet</title><style>@page{size:auto;margin:8mm}html,body{margin:0;padding:0}svg{display:block;margin:0 auto;width:190mm;height:249mm;print-color-adjust:exact}</style></head><body></body></html>';
  host.append(press);
  function meter() {
    const width = Math.max(165, Math.floor(board.clientWidth));
    board.innerHTML = tape(walk, width, centre, span(), world, lens);
    q('.sw-boardhead span').textContent =
      lens === 'disc' ? 'Caliper · offsets from ' + world : 'Surveyor’s winding tape';
    q('.sw-reading').textContent = 'Index · ' + length(centre, 5);
    range.value = String(Math.round((centre / walk.end) * 10000));
    range.setAttribute('aria-valuetext', length(centre, 5) + ' from the Sun');
    reel.style.setProperty('--sw-angle', angle + 'deg');
  }
  function render() {
    const s = station();
    q('.sw-date').textContent = dateStamp(time) + ' UTC';
    q('.sw-intro').innerHTML =
      'With Earth <strong>' +
      length(walk.stations[3].diameter, 4) +
      '</strong> across, place a <strong>' +
      length(walk.stations[0].diameter, 4) +
      '</strong> Sun at the start, then carry Neptune <strong>' +
      length(walk.end, 5) +
      '</strong> down the tape.';
    q('.sw-longwalk').textContent =
      'The last stretch alone covers ' +
      length(walk.stations[8].gap, 4) +
      ' — ' +
      significant(walk.stations[8].gap / walk.stations[4].mark, 3) +
      ' times the entire walk from the Sun to Mars.';
    q('.sw-name').textContent = s.world + ' · ' + length(s.diameter, 4) + ' across';
    q('.sw-detail').textContent =
      s.world === 'Sun'
        ? 'Set its centre at the zero mark.'
        : length(s.mark, 5) + ' from the Sun on foot · ' + significant(s.au, 6) + ' au in the sky.';
    q<HTMLImageElement>('.sw-stop img').src = portrait(world);
    q<HTMLButtonElement>('.sw-prev').disabled = world === 'Sun';
    q<HTMLButtonElement>('.sw-next').disabled = world === 'Neptune';
    q('.sw-scale').textContent =
      'Model scale 1 ∶ ' +
      significant(1 / walk.scale, 6) +
      '. The date follows the atlas in UTC. A closer ruler view magnifies every length equally.';
    host
      .querySelectorAll<HTMLButtonElement>('[data-lens]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lens === lens)));
    host
      .querySelectorAll<HTMLButtonElement>('[data-preset]')
      .forEach((b) =>
        b.setAttribute(
          'aria-pressed',
          String(
            b.dataset.preset === 'earth'
              ? setting.anchor === 'earth' && setting.value === 1
              : setting.anchor === 'route' && Number(b.dataset.preset) === setting.value,
          ),
        ),
      );
    q('tbody').innerHTML = walk.stations
      .map(
        (v, i) =>
          `<tr data-world="${v.world}" data-mark="${v.mark}" data-diameter="${v.diameter}"><th scope="row"><button type="button" aria-pressed="${v.world === world}"><small>${numbers[i]}</small>${v.world}</button></th><td>${length(v.mark, 5)}</td><td>${length(v.gap, 4)}</td><td>${i ? significant(Math.round(v.gap / step), 6) : '—'}</td><td>${length(v.diameter, 4)}</td></tr>`,
      )
      .join('');
    meter();
  }
  function fit(which: Lens) {
    lens = which;
    if (which === 'disc') {
      caliperSpan = station().diameter * Math.max(3, board.clientWidth / 76);
      centre = station().mark;
    } else centre = (walk.low + (which === 'route' ? walk.high : walk.stations[4].mark)) / 2;
  }
  function select(v: World) {
    world = v;
    if (lens === 'disc') centre = station().mark;
    render();
    if (v !== 'Sun' && v !== linked) actions.setPlanet(v);
  }
  function move(m: number) {
    const next = Math.min(walk.end, Math.max(0, m));
    angle = (angle + ((next - centre) / span()) * 360) % 360;
    centre = next;
    meter();
  }
  function rescale(value: Setting) {
    const old = walk;
    setting = value;
    walk = buildWalk(astro, time, setting);
    centre = (centre / old.end) * walk.end;
    caliperSpan *= walk.scale / old.scale;
    if (lens !== 'disc') fit(lens);
    else centre = station().mark;
    anchor.value = setting.anchor;
    measure.value = String(Number(setting.value.toPrecision(12)));
    q('.sw-error').textContent = '';
    render();
  }
  function formUnits() {
    measure.value = String(Number(settingValue(walk, anchor.value as Anchor).toPrecision(12)));
    q('.sw-error').textContent = '';
  }
  anchor.addEventListener('change', formUnits, options);
  q<HTMLFormElement>('form').addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      const value = measure.valueAsNumber;
      const endpoint = (value / settingValue(walk, anchor.value as Anchor)) * walk.end;
      if (
        !Number.isFinite(endpoint) ||
        endpoint < 0.01 * (1 - 1e-9) ||
        endpoint > 1e6 * (1 + 1e-9)
      ) {
        q('.sw-error').textContent =
          'Choose a scale that puts Neptune between 1 cm and 1,000 km from the Sun.';
        return;
      }
      rescale({ anchor: anchor.value as Anchor, value });
    },
    options,
  );
  stepBox.addEventListener(
    'input',
    () => {
      if (stepBox.validity.valid && Number.isFinite(stepBox.valueAsNumber)) {
        step = stepBox.valueAsNumber;
        render();
      }
    },
    options,
  );
  stepBox.addEventListener(
    'blur',
    () => {
      stepBox.value = String(step);
    },
    options,
  );
  host.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element,
        b = target.closest<HTMLButtonElement>('button');
      const flag = target.closest<SVGElement>('[data-station]')?.dataset.station as
        World | undefined;
      if (flag) {
        select(flag);
        return;
      }
      if (!b) return;
      if (b.dataset.preset) {
        rescale(
          b.dataset.preset === 'earth'
            ? { ...earthBead }
            : { anchor: 'route', value: Number(b.dataset.preset) },
        );
        return;
      }
      if (b.dataset.lens) {
        fit(b.dataset.lens as Lens);
        render();
        return;
      }
      const row = b.closest<HTMLTableRowElement>('[data-world]');
      if (row) {
        select(row.dataset.world as World);
        q<HTMLButtonElement>('tr[data-world="' + world + '"] button').focus({
          preventScroll: true,
        });
        return;
      }
      if (b.matches('.sw-prev,.sw-next')) {
        select(
          worlds[
            Math.min(8, Math.max(0, worlds.indexOf(world) + (b.matches('.sw-next') ? 1 : -1)))
          ],
        );
        return;
      }
      if (b.matches('.sw-print') && press.contentDocument?.body && press.contentWindow) {
        press.contentDocument.body.innerHTML = fieldSheet(walk, time, step);
        try {
          press.contentWindow.focus();
          press.contentWindow.print();
          q('.sw-status').textContent =
            'Field sheet prepared. Check the 50 mm rule after printing.';
        } catch {
          q('.sw-status').textContent = 'Save the SVG field sheet and print it at 100% size.';
        }
        return;
      }
      if (b.matches('.sw-save')) {
        const url = URL.createObjectURL(
          new Blob([fieldSheet(walk, time, step)], { type: 'image/svg+xml;charset=utf-8' }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = 'scale-walk-' + dateStamp(time).replace(/[: ]/g, '-') + '.svg';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        q('.sw-status').textContent =
          'Field sheet saved for ' + dateStamp(time) + '. Print at 100% size.';
      }
    },
    options,
  );
  range.addEventListener('input', () => move((range.valueAsNumber / 10000) * walk.end), options);
  reel.addEventListener(
    'keydown',
    (e) => {
      const values: Record<string, number> = {
        ArrowLeft: -1,
        ArrowDown: -1,
        ArrowRight: 1,
        ArrowUp: 1,
      };
      if (e.key in values) {
        e.preventDefault();
        move(centre + (values[e.key] * span()) / 24);
      }
    },
    options,
  );
  let lastAngle: number | undefined,
    dragTravel = 0;
  function degrees(e: PointerEvent) {
    const box = reel.getBoundingClientRect();
    return (
      (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) *
        180) /
      Math.PI
    );
  }
  reel.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      dragTravel = 0;
      lastAngle = degrees(e);
      reel.setPointerCapture(e.pointerId);
    },
    options,
  );
  reel.addEventListener(
    'pointermove',
    (e) => {
      if (lastAngle === undefined || !reel.hasPointerCapture(e.pointerId)) return;
      const a = degrees(e),
        delta = ((a - lastAngle + 540) % 360) - 180;
      lastAngle = a;
      dragTravel += Math.abs(delta);
      move(centre + (delta / 360) * span());
    },
    options,
  );
  reel.addEventListener(
    'click',
    (e) => {
      if (e.detail === 0 || dragTravel < 2) move(centre + span() / 24);
    },
    options,
  );
  reel.addEventListener(
    'lostpointercapture',
    () => {
      lastAngle = undefined;
    },
    options,
  );
  const observer = new ResizeObserver(() => meter());
  observer.observe(board);
  render();
  return {
    update(state) {
      if (time === state.time && linked === state.planet) return;
      const changedDate = time !== state.time,
        changedBody = linked !== state.planet;
      if (changedDate) {
        time = state.time;
        const old = walk;
        walk = buildWalk(astro, time, setting);
        centre = (centre / old.end) * walk.end;
        caliperSpan *= walk.scale / old.scale;
        if (lens !== 'disc') fit(lens);
      }
      if (changedBody) {
        world = state.planet;
        linked = state.planet;
      }
      if (lens === 'disc') centre = station().mark;
      if (document.activeElement !== measure) formUnits();
      render();
    },
    destroy() {
      f.abort();
      observer.disconnect();
      host.replaceChildren();
    },
  };
};
