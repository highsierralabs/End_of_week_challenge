import { waitForSheet } from '../edition/leaf.ts';
import type { AtlasState } from '../contracts.ts';
import { contents, tours, type Plate, type Stop } from './itineraries.ts';
import './reader.css';
type Controls = {
  get: () => Readonly<AtlasState>;
  place: (s: Pick<AtlasState, 'time' | 'planet' | 'view'>) => void;
  unfold: () => void;
};
const rom = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
];
const locations: Record<Plate, string[]> = {
  globe: ['openRegister', 'openGlobe'],
  returns: ['expandChart', 'openReturns'],
  saturn: ['show-cabinet', 'openSaturn'],
  notebook: ['openPress', 'openNotebook'],
  wheel: [],
  field: ['expandChart'],
  sights: ['openSights'],
  register: ['openRegister'],
  relief: ['openRelief'],
  almanac: ['openAlmanac'],
  eyepiece: ['show-cabinet', 'openEyepiece'],
  transit: ['show-cabinet', 'openTransit'],
  walk: ['show-cabinet', 'openScaleWalk'],
  cabinet: ['show-cabinet'],
  planes: ['show-cabinet'],
  proportions: ['show-cabinet'],
  press: ['openPress'],
  kit: ['openPress', 'openKit'],
};
export function bindReader(c: Controls) {
  const reader = document.querySelector<HTMLDialogElement>('#reader')!,
    get = (id: string) => document.getElementById(id)!;
  const handling = reader.querySelector<HTMLElement>('.reader-copy')!,
    area = document.createElement('div');
  area.className = 'rd';
  reader.insertBefore(area, handling);
  reader.classList.add('reader-edition');
  handling.classList.add('rd-handling');
  area.innerHTML = `<div class="rd-tabs" aria-label="Parts of the reader’s guide"><button data-tab="contents">Contents</button><button data-tab="observations">Guided observations</button><button data-tab="handling">Using the atlas</button></div>
 <section data-panel="contents"><div class="rd-intro"><div><small>For the first-time observer</small><h3>One date, two views</h3><p>Start on 8 December 2022. Find Mars on the wheel, then look for it from Earth on the facing page.</p><span class="rd-lesson"></span></div><img loading="lazy" src="./art/telescope.webp" alt=""></div><div class="rd-list"></div></section>
 <section data-panel="observations"><div class="rd-heading"><small>Observations I–III</small><h3>Experiments at the table</h3><p>Each route opens three working plates. Try the observation, then unfold the reading. You can return to your starting date at any time.</p></div><div class="rd-tours"></div></section>`;
  const lesson = get('lesson');
  lesson.textContent = 'Set the Mars observation ↗';
  area.querySelector('.rd-lesson')!.append(lesson);
  const list = area.querySelector('.rd-list')!;
  for (const [i, [key, title, desc, section]] of contents.entries()) {
    if (section) {
      const header = document.createElement('h4');
      header.textContent = section;
      list.append(header);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.plate = key;
    b.innerHTML =
      '<small>' +
      rom[i] +
      '</small><span><strong>' +
      title +
      '</strong><em>' +
      desc +
      '</em></span><i aria-hidden="true">↗</i>';
    list.append(b);
  }
  for (const [i, t] of tours.entries()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.tour = String(i);
    b.innerHTML =
      '<img loading="lazy" src="./miniatures/' +
      t.image +
      '.webp" alt=""><span><small>' +
      t.subject +
      '</small><strong>' +
      t.title +
      '</strong><em>Three observations &nbsp;↗</em></span>';
    area.querySelector('.rd-tours')!.append(b);
  }
  function tab(key: string) {
    for (const b of area.querySelectorAll<HTMLButtonElement>('[data-tab]'))
      b.setAttribute('aria-pressed', String(b.dataset.tab === key));
    for (const p of area.querySelectorAll<HTMLElement>('[data-panel]'))
      p.hidden = p.dataset.panel !== key;
    handling.hidden = key !== 'handling';
  }
  tab('contents');
  const ribbon = document.createElement('aside');
  ribbon.className = 'rd-bookmark';
  ribbon.setAttribute('aria-label', 'Guided observation');
  ribbon.hidden = true;
  let saved: AtlasState | null = null,
    which = 0,
    step = 0,
    busy = false;
  function placeRibbon() {
    if (!saved) return;
    const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).filter(
      (d) => d !== reader,
    );
    const focused = document.activeElement?.closest<HTMLDialogElement>('dialog[open]');
    const dlg = (focused && focused !== reader ? focused : null) ?? dialogs.at(-1);
    if (dlg) {
      const h = dlg.querySelector(':scope > header');
      if (h) h.after(ribbon);
      else dlg.prepend(ribbon);
    } else get('instrument').before(ribbon);
  }
  function draw() {
    if (!saved) return;
    const t = tours[which],
      p = t.stops[step];
    placeRibbon();
    ribbon.hidden = false;
    ribbon.innerHTML =
      '<div class="rd-ribbon-text"><small>Observation ' +
      (step + 1) +
      ' of ' +
      t.stops.length +
      ' &nbsp;·&nbsp; ' +
      t.subject +
      '</small><h3 tabindex="-1">' +
      p.title +
      '</h3><p>' +
      p.try +
      '</p><details><summary>Unfold the reading</summary><p>' +
      p.reading +
      '</p></details></div><div class="rd-ribbon-actions"><button type="button" data-move="back" ' +
      (!step ? 'disabled' : '') +
      '>‹ Back</button><button type="button" data-move="forward">' +
      (step < t.stops.length - 1 ? 'Next plate ›' : 'Finish') +
      '</button><button type="button" data-move="leave">Return to my date</button></div>';
    ribbon.querySelector('h3')!.focus({ preventScroll: true });
    ribbon.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
  async function closePlates() {
    const opened = Array.from(
      document.querySelectorAll<HTMLDialogElement>('dialog[open]'),
    ).reverse();
    await Promise.all(
      opened.map(
        (d) =>
          new Promise<void>((r) => {
            d.addEventListener('close', () => r(), { once: true });
            d.close();
          }),
      ),
    );
  }
  async function visit(key: Plate, stop?: Stop) {
    await closePlates();
    if (stop?.day && stop.planet)
      c.place({ time: Date.parse(stop.day + 'T00:00:00Z'), planet: stop.planet, view: 'all' });
    c.unfold();
    for (const id of locations[key]) {
      get(id)?.click();
      await waitForSheet(document.activeElement?.closest('dialog') ?? null);
    }
    if (key === 'wheel') {
      get('instrument').focus({ preventScroll: true });
      get('instrument').scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    if (key === 'planes' || key === 'proportions' || key === 'cabinet') {
      document
        .querySelector<HTMLButtonElement>(
          '[data-study="' +
            { planes: 'inclination', proportions: 'scale', cabinet: 'phase' }[key] +
            '"]',
        )
        ?.click();
    }
    if (stop?.control) document.querySelector<HTMLButtonElement>(stop.control)?.click();
    if (stop && key === 'eyepiece')
      document.querySelector<HTMLButtonElement>('[data-field="80"]')?.click();
    if (stop && key === 'proportions') {
      for (const [selector, value] of [
        ['[aria-label="Cabinet specimen"]', 'Jupiter'],
        ['[data-measure]', 'Earth'],
      ]) {
        const select = document.querySelector<HTMLSelectElement>(selector);
        if (select) {
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
  }
  async function showStep() {
    const p = tours[which].stops[step];
    await visit(p.plate, p);
    draw();
  }
  async function run(f: () => Promise<void>) {
    if (busy) return;
    busy = true;
    try {
      await f();
    } finally {
      busy = false;
    }
  }
  async function finish() {
    const start = saved;
    saved = null;
    ribbon.hidden = true;
    ribbon.remove();
    await closePlates();
    if (start) c.place(start);
    get('guide').click();
    tab('observations');
    area.querySelector<HTMLButtonElement>('[data-tour="' + which + '"]')?.focus();
  }
  area.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.tab) {
      tab(b.dataset.tab);
      return;
    }
    if (b.dataset.plate) {
      void run(async () => {
        saved = null;
        ribbon.remove();
        await visit(b.dataset.plate as Plate);
      });
      return;
    }
    if (b.dataset.tour !== undefined) {
      void run(async () => {
        if (!saved) saved = { ...c.get() };
        which = Number(b.dataset.tour);
        step = 0;
        await showStep();
      });
    }
  });
  ribbon.addEventListener('click', (event) => {
    const move = (event.target as Element).closest<HTMLButtonElement>('[data-move]')?.dataset.move;
    if (!saved || !move) return;
    void run(async () => {
      if (move === 'leave' || (move === 'forward' && step === tours[which].stops.length - 1)) {
        await finish();
        return;
      }
      step += move === 'back' ? -1 : 1;
      await showStep();
    });
  });
  document.addEventListener(
    'close',
    () => {
      if (!busy && saved) {
        placeRibbon();
      }
    },
    true,
  );
}
