import {
  OPENING_TIME,
  PLANETS,
  portrait,
  type AtlasState,
  type MountLeaf,
  type Planet,
} from '../contracts.ts';
import {
  calculate,
  commonFrame,
  interpolate,
  type Operation,
  type Passage,
  type Request,
  type Reply,
} from './model.ts';
import { days, fieldH, fieldW, num, pickBead, sheet, yearRange } from './drawing.ts';
import { atMidnight } from '../paperkit/geometry.ts';
import './style.css';

type Side = 0 | 1;
const sides: Side[] = [0, 1],
  names = ['First tracing', 'Second tracing'];
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const seeds = [OPENING_TIME, Date.UTC(2025, 0, 16)];
const dateField = (t: number) => iso(t);
const distance = (n: number) => num(n, 3) + ' au';
export const mountReturns: MountLeaf = (host, astro, actions) => {
  let state: Readonly<AtlasState> | undefined,
    dead = false,
    overlay = host.clientWidth > 0 && host.clientWidth < 680,
    fraction = 0.5;
  const subjects: Planet[] = ['Mars', 'Mars'],
    passes: (Passage | null)[] = [null, null],
    requests = [0, 0],
    loading = [false, false],
    notes = ['', ''];
  const abort = new AbortController(),
    events = { signal: abort.signal };
  let worker: Worker | undefined;
  const outstanding = new Map<Side, Request>();
  host.innerHTML = `<section class="rc"><p class="rc-lead">Align two passages at their first westward turn. Both tracings keep the same angular scale and their true ecliptic latitudes.</p>
    <div class="rc-bench"><div role="group" aria-label="Arrange the tracings"><button type="button" data-layout="facing" aria-pressed="true">Facing leaves</button><button type="button" data-layout="over" aria-pressed="false">Lay tracings together</button></div><button type="button" class="rc-reset">Restore the Mars pair</button></div>
    <div class="rc-transfer"><label for="rc-progress">Move the tracing beads</label><input id="rc-progress" type="range" min="0" max="100" step="1" value="50"><output class="rc-percent">50%</output><p>Drag along a trail or use the slider. Both beads follow the same fraction of their own westward passage.</p></div>
    <div class="rc-overlay" hidden></div><div class="rc-spread">${sides
      .map(
        (
          s,
        ) => `<article class="rc-leaf" data-side="${s}" aria-label="${names[s]}"><header><img width="52" height="52" alt="" src="${portrait('Mars')}"><div><p class="rc-eyebrow">${names[s]}</p><h3>Finding the stations…</h3></div></header><div class="rc-pickers"><label>World <select aria-label="${names[s]} world">${PLANETS.map((p) => '<option ' + (p === 'Mars' ? 'selected' : '') + '>' + p + '</option>').join('')}</select></label><form><label>Near <input type="date" aria-label="${names[s]} search date" value="${iso(seeds[s])}" min="1800-01-01" max="2050-12-31" required></label><button type="submit">Find</button></form></div>
    <div class="rc-field"></div><div class="rc-data"></div><div class="rc-turn"><button type="button" data-nav="earlier" aria-label="Earlier passage for ${names[s].toLowerCase()}">‹ Earlier passage</button><button type="button" data-nav="later" aria-label="Later passage for ${names[s].toLowerCase()}">Later passage ›</button></div>
    <div class="rc-dates"></div><button type="button" class="rc-use">Use the atlas sight</button><p class="rc-message" role="status"></p></article>`,
      )
      .join('')}</div>
    <div class="rc-key"><span><b>◇</b> Turns west</span><span><b>○</b> Turns east</span><span><i></i> Westward passage</span><span><i class="rc-dash"></i> Eastward shoulders</span></div>
    <p class="rc-finding"></p><details class="rc-method"><summary>How the tracings are registered</summary><p>Each first station sits on a local zero meridian. Longitude increases eastward to the left. Latitude keeps its actual J2000 value, with north up. Both axes and both leaves use the same degrees per division of length. Bringing the tracings together compares shapes observed in different parts of the sky.</p><p>A station occurs when apparent geocentric ecliptic longitude changes direction. Latitude can still be changing at that instant. The dotted extensions follow each planet for another 60% of its passage duration on either side, within the atlas date range. The sweep measures longitude. Earth supplies the viewpoint throughout.</p></details></section>`;
  const q = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = host) =>
    el.querySelector<T>(s)!;
  q('.rc-transfer').after(q('.rc-key'));
  const leaf = (s: Side) => q<HTMLElement>('[data-side="' + s + '"]');
  function draw() {
    const series = sides.flatMap((s) => (passes[s] ? [{ passage: passes[s]!, side: s }] : []));
    const frame = commonFrame(
        series.map((p) => p.passage),
        fieldW,
        fieldH,
      ),
      together = overlay && series.length === 2;
    const over = q('.rc-overlay');
    over.hidden = !together;
    over.innerHTML = together
      ? '<div class="rc-overlay-key">' +
        series
          .map(
            ({ passage, side }) =>
              '<span data-ink="' +
              side +
              '">' +
              names[side] +
              ' · ' +
              passage.planet +
              ' ' +
              yearRange(passage) +
              '</span>',
          )
          .join('') +
        '</div>' +
        sheet(series, frame, fraction, 'both')
      : '';
    for (const s of sides) {
      const p = passes[s],
        el = leaf(s),
        field = q('.rc-field', el);
      field.hidden = together;
      if (p) {
        field.innerHTML = together
          ? ''
          : sheet([{ passage: p, side: s }], frame, fraction, 'leaf' + s);
        const pos = interpolate(p, fraction);
        q('.rc-data', el).innerHTML =
          '<div><strong>' +
          num(p.days, 1) +
          '</strong><span>days westward</span></div><div><strong>' +
          num(p.sweep) +
          '°</strong><span>longitude swept</span></div><p class="rc-beadline">Bead · ' +
          days(pos.time) +
          ' · ' +
          num(Math.abs(pos.lat)) +
          '° ' +
          (pos.lat >= 0 ? 'N' : 'S') +
          '</p>';
      } else {
        field.innerHTML =
          '<p class="rc-empty">' +
          (subjects[s] === 'Earth'
            ? 'The observer stands on Earth. Choose another world to trace its motion against the sky.'
            : loading[s]
              ? 'Laying out the passage…'
              : 'No complete passage on this leaf.') +
          '</p>';
        q('.rc-data', el).replaceChildren();
      }
    }
    q('.rc-percent').textContent = Math.round(fraction * 100) + '%';
    q<HTMLInputElement>('#rc-progress').setAttribute(
      'aria-valuetext',
      Math.round(fraction * 100) + ' percent of both westward passages',
    );
  }
  function render() {
    draw();
    for (const s of sides) {
      const el = leaf(s),
        p = passes[s],
        subject = subjects[s];
      q<HTMLSelectElement>('select', el).value = subject;
      q<HTMLImageElement>('img', el).src = portrait(subject);
      q('h3', el).textContent = p
        ? p.planet + ' · ' + yearRange(p)
        : subject === 'Earth'
          ? 'The observing Earth'
          : subject + ' · locating stations';
      q('.rc-dates', el).innerHTML = p
        ? '<div class="rc-meridian">First meridian · ' +
          num(p.first.lon) +
          '° J2000 longitude</div><p>Open on the atlas · UTC</p>' +
          (
            [
              ['first', 'First station', p.first],
              ['mid', 'Midpoint', p.mid],
              ['last', 'Last station', p.last],
            ] as const
          )
            .map(
              ([when, label, point]) =>
                '<button type="button" data-open="' +
                when +
                '"><span>' +
                label +
                '</span><strong>' +
                days(point.time) +
                '</strong><i aria-hidden="true">↗</i></button>',
            )
            .join('')
        : '';
      q<HTMLButtonElement>('[data-nav=earlier]', el).disabled = loading[s] || !p?.earlier;
      q<HTMLButtonElement>('[data-nav=later]', el).disabled = loading[s] || !p?.later;
      q('.rc-message', el).textContent = notes[s];
      el.setAttribute('aria-busy', String(loading[s]));
    }
    const [a, b] = passes;
    if (a && b) {
      const duration = b.days - a.days,
        delta = b.sweep - a.sweep;
      const evidence =
        a.planet === b.planet && Math.abs(a.first.time - b.first.time) < 3600000
          ? 'These are two impressions of the same passage.'
          : 'The second passage lasts ' +
            num(Math.abs(duration), 1) +
            ' days ' +
            (duration >= 0 ? 'longer' : 'less') +
            ' and sweeps ' +
            num(Math.abs(delta), 2) +
            '° ' +
            (delta >= 0 ? 'farther west' : 'less far west') +
            '.';
      const relation = (p: Passage) =>
        ['Mercury', 'Venus'].includes(p.planet)
          ? p.planet + ' overtakes Earth'
          : 'Earth overtakes ' + p.planet;
      const geometric =
        a.planet === b.planet
          ? relation(a) + ' on both passages'
          : relation(a) + ' in the first tracing and ' + relation(b) + ' in the second';
      q('.rc-finding').innerHTML =
        '<strong>' +
        evidence +
        '</strong> ' +
        geometric +
        '. A planet’s bearing changes as it moves across our line of sight. At the two midpoints, the westward components of this motion were ' +
        num(a.midTransverse) +
        ' and ' +
        num(b.midTransverse) +
        ' km/s. Seen from ' +
        distance(a.mid.range) +
        ' and ' +
        distance(b.mid.range) +
        ', these gave longitude rates of ' +
        num(a.midWestRate, 3) +
        '° and ' +
        num(b.midWestRate, 3) +
        '° per day.';
    } else
      q('.rc-finding').textContent = 'Choose two observable planets to compare their passages.';
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-layout]'))
      b.setAttribute('aria-pressed', String((b.dataset.layout === 'over') === overlay));
  }
  function received(reply: Reply) {
    const s = reply.side;
    if (dead || requests[s] !== reply.id) return;
    outstanding.delete(s);
    loading[s] = false;
    if (reply.passage) {
      passes[s] = reply.passage;
      q<HTMLInputElement>('input[type=date]', leaf(s)).value = dateField(reply.passage.mid.time);
      notes[s] = '';
    } else notes[s] = reply.error ?? 'No further complete passage lies inside the atlas dates.';
    render();
  }
  function fallback(r: Request) {
    window.setTimeout(() => {
      if (dead || requests[r.side] !== r.id) return;
      try {
        received({
          id: r.id,
          side: r.side,
          passage: calculate(astro.sight, r.planet, r.time, r.operation),
        });
      } catch {
        received({
          id: r.id,
          side: r.side,
          passage: null,
          error: 'The ephemeris could not complete this search.',
        });
      }
    }, 0);
  }
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<Reply>) => received(e.data), events);
    worker.addEventListener(
      'error',
      (e) => {
        e.preventDefault();
        worker?.terminate();
        worker = undefined;
        for (const r of outstanding.values()) fallback(r);
      },
      events,
    );
  } catch {
    worker = undefined;
  }
  function request(s: Side, subject: Planet, time: number, op: Operation) {
    const id = ++requests[s];
    if (subject !== subjects[s] || op === 'near') passes[s] = null;
    subjects[s] = subject;
    outstanding.delete(s);
    if (subject === 'Earth') {
      passes[s] = null;
      loading[s] = false;
      notes[s] = '';
      render();
      return;
    }
    const r: Request = { id, side: s, planet: subject, time, operation: op };
    outstanding.set(s, r);
    loading[s] = true;
    notes[s] = 'Finding the stations…';
    render();
    if (worker) worker.postMessage(r);
    else fallback(r);
  }
  function searchDate(s: Side) {
    return atMidnight(q<HTMLInputElement>('input[type=date]', leaf(s)).value);
  }
  host.addEventListener(
    'change',
    (e) => {
      const target = e.target as HTMLSelectElement;
      if (!target.matches('.rc select')) return;
      const s = Number(target.closest<HTMLElement>('[data-side]')!.dataset.side) as Side;
      request(s, target.value as Planet, searchDate(s) ?? passes[s]?.mid.time ?? seeds[s], 'near');
    },
    events,
  );
  host.addEventListener(
    'submit',
    (e) => {
      const form = e.target as HTMLFormElement;
      if (!form.matches('.rc form')) return;
      e.preventDefault();
      const s = Number(form.closest<HTMLElement>('[data-side]')!.dataset.side) as Side;
      const time = searchDate(s);
      if (time === null) {
        notes[s] = 'Enter a date between 1800-01-01 and 2050-12-31.';
        render();
        return;
      }
      request(s, subjects[s], time, 'near');
    },
    events,
  );
  host.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.layout) {
        overlay = b.dataset.layout === 'over';
        render();
        return;
      }
      if (b.matches('.rc-reset')) {
        fraction = 0.5;
        q<HTMLInputElement>('#rc-progress').value = '50';
        for (const s of sides) request(s, 'Mars', seeds[s], 'near');
        return;
      }
      const el = b.closest<HTMLElement>('[data-side]');
      if (!el) return;
      const s = Number(el.dataset.side) as Side,
        p = passes[s];
      if (b.matches('.rc-use') && state) {
        request(s, state.planet, state.time, 'near');
        return;
      }
      if (b.dataset.nav && p) {
        const op = b.dataset.nav as 'earlier' | 'later';
        request(s, subjects[s], op === 'earlier' ? p.first.time : p.last.time, op);
        return;
      }
      if (b.dataset.open && p) {
        const t = p[b.dataset.open as 'first' | 'mid' | 'last'].time;
        actions.pause();
        actions.setPlanet(p.planet);
        actions.setTime(t);
        host.closest('dialog')?.close();
      }
    },
    events,
  );
  q<HTMLInputElement>('#rc-progress').addEventListener(
    'input',
    (e) => {
      fraction = (e.target as HTMLInputElement).valueAsNumber / 100;
      draw();
    },
    events,
  );
  let drag: { id: number; box: DOMRect; tracings: Passage[] } | undefined;
  function trace(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const all = passes.filter((p): p is Passage => !!p),
      frame = commonFrame(all, fieldW, fieldH);
    const x = ((e.clientX - drag.box.left) / drag.box.width) * 430,
      y = ((e.clientY - drag.box.top) / drag.box.height) * 202;
    const percent = Math.round(pickBead(drag.tracings, frame, x, y) * 100);
    if (percent === Math.round(fraction * 100)) return;
    fraction = percent / 100;
    q<HTMLInputElement>('#rc-progress').value = String(percent);
    draw();
  }
  host.addEventListener(
    'pointerdown',
    (e) => {
      const svg = (e.target as Element).closest<SVGSVGElement>('.rc-plot');
      if (!svg || !e.isPrimary || e.button !== 0) return;
      const side = svg.closest<HTMLElement>('[data-side]')?.dataset.side;
      const tracings = (side === undefined ? passes : [passes[Number(side)]]).filter(
        (p): p is Passage => !!p,
      );
      drag = { id: e.pointerId, box: svg.getBoundingClientRect(), tracings };
      host.setPointerCapture(e.pointerId);
      trace(e);
    },
    events,
  );
  host.addEventListener('pointermove', trace, events);
  host.addEventListener(
    'lostpointercapture',
    () => {
      drag = undefined;
    },
    events,
  );
  for (const s of sides) request(s, 'Mars', seeds[s], 'near');
  return {
    update(s) {
      state = s;
    },
    destroy() {
      dead = true;
      abort.abort();
      worker?.terminate();
      outstanding.clear();
      host.replaceChildren();
    },
  };
};
