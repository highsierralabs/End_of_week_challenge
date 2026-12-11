import type {
  AtlasActions,
  AtlasState,
  Astronomy,
  Leaf,
  Planet,
  Sight,
  Star,
} from '../contracts.ts';
import { DAY, MIN_TIME, MAX_TIME } from '../contracts.ts';
import { entry, figures } from './figures.ts';
import { symbols } from '../register-map/geometry.ts';
import { mountRegionMap, region, regionName } from '../register-map/index.ts';
import './register.css';
const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});
const numeral = [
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
];
export function mountRegister(host: HTMLElement, astro: Astronomy, actions: AtlasActions): Leaf {
  host.innerHTML = `<section class="rg"><div class="rg-tools"><label>Leaf <select data-rg="choose" aria-label="Constellation to read"></select></label><button data-rg="index" aria-expanded="false">Index of figures</button><button data-rg="return">Return to this planet’s sky</button></div><div class="rg-index" hidden></div><div class="rg-spread"><article class="rg-emblem"><small data-rg="plate"></small><h3 data-rg="name"></h3><i data-rg="en"></i><img data-rg="figure" alt=""><p data-rg="text"></p><span>✦</span><div class="rg-actual" data-rg="actual"></div></article><article class="rg-field"><div data-rg="sky"></div><div class="rg-star"><label>Find a named star <select data-rg="star" aria-label="Find a named star"></select></label><output data-rg="reading"></output></div></article></div><div class="rg-cross"><div><small>Passage of <span data-rg="world"></span></small><span data-rg="date"></span></div><div><button data-rg="earlier">‹ Previous boundary</button><button data-rg="later">Next boundary ›</button></div><button class="rg-use" data-rg="use">Set this date on the orrery ↗</button></div><div class="rg-message" role="status"></div><details class="rg-method"><summary>How to read this plate</summary><p>The engraved figure identifies a traditional constellation. Its modern region has a measured boundary on the chart. The brass rim of the orrery divides longitude into twelve equal sectors. A planet’s constellation is found from the actual direction of sight from Earth. Fixed stars use catalogue positions for J2000. The ecliptic is the reference plane of Earth’s orbit.</p><p>The region outlines use the same B1875 boundary convention as the position lookup in Astronomy Engine. Boundary times are model results; a short excursion between search samples can be missed. <a href="https://www.iau.org/IAU/Astronomy-FAQs/Constellations.aspx" target="_blank" rel="noreferrer">IAU constellation definitions</a>.</p></details></section>`;
  const at = <T extends HTMLElement = HTMLElement>(k: string) =>
    host.querySelector<T>('[data-rg="' + k + '"]')!;
  const choose = at<HTMLSelectElement>('choose'),
    starSelect = at<HTMLSelectElement>('star'),
    index = host.querySelector<HTMLDivElement>('.rg-index')!,
    message = host.querySelector<HTMLElement>('.rg-message')!;
  for (const [sym, name] of figures) {
    choose.add(new Option(name, sym));
    const b = document.createElement('button');
    b.dataset.symbol = sym;
    const image = document.createElement('img');
    image.src = './figures/' + sym + '.webp';
    image.loading = 'lazy';
    image.alt = '';
    b.append(image, document.createTextNode(name));
    index.append(b);
  }
  const rest = document.createElement('optgroup');
  rest.label = 'Further measured regions';
  for (const sym of [...symbols].sort((a, b) => regionName(a).localeCompare(regionName(b))))
    if (!figures.some((f) => f[0] === sym)) rest.append(new Option(regionName(sym), sym));
  choose.append(rest);
  let s: Readonly<AtlasState> | null = null,
    world: Planet = 'Mars',
    time = 0,
    sym = 'Tau',
    selected: Star | null = null,
    catalog: Star[] = [],
    working: Worker | undefined,
    revision = 0,
    previous = '',
    dead = false;
  const map = mountRegionMap(at('sky'), astro, (st) => {
    selected = st;
    updateReading();
    const idx = st ? catalog.indexOf(st) : -1;
    starSelect.value = String(idx);
  });
  function updateReading() {
    at('reading').textContent = selected
      ? `${selected.name || 'Catalogue star'} · mag ${selected.mag.toFixed(2)} · RA ${(selected.ra / 15).toFixed(2)}h · Dec ${selected.dec.toFixed(2)}°`
      : 'Choose a star by name or on the chart.';
  }
  function cancel() {
    working?.terminate();
    working = undefined;
    revision++;
    for (const k of ['earlier', 'later']) at<HTMLButtonElement>(k).disabled = false;
  }
  function observed(): Sight | null {
    return astro.sight(world, time);
  }
  function show(newSymbol: string, focus?: Star | null) {
    sym = newSymbol;
    if (!Array.from(choose.options).some((o) => o.value === sym))
      choose.add(new Option(regionName(sym), sym));
    choose.value = sym;
    const f = entry(sym);
    const n = figures.findIndex((a) => a[0] === sym);
    at('plate').textContent =
      n >= 0 ? 'Fig. ' + numeral[n] + ' · Imagines cæli' : 'Supplementary leaf';
    at('name').textContent = f?.[1] ?? regionName(sym);
    at('en').textContent = f?.[2] ?? 'A constellation of the measured sky';
    const img = at<HTMLImageElement>('figure');
    img.src = f ? './figures/' + sym + '.webp' : './art/armillary.webp';
    img.alt = f ? 'Engraved emblem of ' + f[1] : '';
    at('text').textContent =
      f?.[3] ?? 'Use the coordinate grid and named stars to read this region.';
    selected = focus ?? null;
    catalog = astro.stars
      .filter((st) => st.group === sym && st.name)
      .sort((a, b) => a.mag - b.mag || a.name.localeCompare(b.name));
    starSelect.replaceChildren(new Option('Select a star', '-1'));
    catalog.forEach((st, i) =>
      starSelect.add(new Option(st.name + ' · ' + st.mag.toFixed(1), String(i))),
    );
    if (selected) starSelect.value = String(catalog.indexOf(selected));
    const sight = observed(),
      actual = sight ? region(sight.ra, sight.dec) : null;
    let actualText =
      world === 'Earth' ? 'Earth is the observer.' : world + ' is in ' + actual!.name + '.';
    if (actual?.symbol === sym) actualText += ' Look for its mark on this sheet.';
    at('actual').textContent = actualText;
    at('world').textContent = world;
    at('date').textContent = when.format(time) + ' UTC';
    for (const k of ['earlier', 'later', 'use'])
      at<HTMLButtonElement>(k).disabled =
        !sight || (k === 'earlier' && time <= MIN_TIME) || (k === 'later' && time >= MAX_TIME);
    at<HTMLButtonElement>('return').disabled = !actual || actual.symbol === sym;
    map.show(sym, sight, world, selected);
    updateReading();
  }
  const land = () => {
    const p = observed();
    return p ? region(p.ra, p.dec).symbol : 'Tau';
  };
  function indexShown(v: boolean) {
    index.hidden = !v;
    at('index').setAttribute('aria-expanded', String(v));
    at('index').textContent = v ? 'Close figure index' : 'Index of figures';
  }
  function browse(v: string) {
    cancel();
    message.textContent = '';
    indexShown(false);
    show(v);
  }
  choose.addEventListener('change', () => browse(choose.value));
  at('index').onclick = () => indexShown(Boolean(index.hidden));
  index.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-symbol]');
    if (b?.dataset.symbol) {
      browse(b.dataset.symbol);
      choose.focus();
    }
  };
  starSelect.addEventListener('change', () => {
    selected = catalog[Number(starSelect.value)] ?? null;
    map.show(sym, observed(), world, selected);
    updateReading();
  });
  at('return').onclick = () => browse(land());
  at('use').onclick = () => {
    actions.pause();
    actions.setPlanet(world);
    actions.setTime(time);
    host.closest('dialog')?.close();
  };
  async function crossing(direction: 1 | -1) {
    if (!s || world === 'Earth') return;
    cancel();
    const seq = revision;
    for (const k of ['earlier', 'later']) at<HTMLButtonElement>(k).disabled = true;
    message.textContent = 'Searching the dated positions…';
    const done = (v: { time: number; from: string; to: string } | null) => {
      if (dead || seq !== revision) return;
      cancel();
      if (!v) {
        show(sym);
        message.textContent = 'No crossing found inside the search interval and atlas dates.';
        return;
      }
      time = Math.max(MIN_TIME, Math.min(MAX_TIME, v.time));
      show(land());
      const label = (v: string) => entry(v)?.[1] ?? regionName(v);
      message.textContent = `${world} crosses from ${label(v.from)} into ${label(v.to)} near ${when.format(time)} UTC.`;
    };
    const fail = () => {
      if (dead || seq !== revision) return;
      cancel();
      show(sym);
      message.textContent = 'The crossing calculation could not finish. The map remains available.';
    };
    try {
      working = new Worker(new URL('./crossing.worker.ts', import.meta.url), { type: 'module' });
      working.onmessage = (ev) => (ev.data.error ? fail() : done(ev.data.result));
      working.onerror = fail;
      working.postMessage({ world, time, direction });
    } catch {
      fail();
    }
  }
  at('earlier').onclick = () => void crossing(-1);
  at('later').onclick = () => void crossing(1);
  return {
    update(next) {
      if (dead) return;
      s = { ...next };
      const key = next.planet + '/' + Math.round(next.time);
      if (key === previous) return;
      previous = key;
      world = next.planet;
      time = next.time;
      cancel();
      message.textContent = '';
      show(land());
    },
    destroy() {
      dead = true;
      cancel();
      map.destroy();
      host.replaceChildren();
    },
  };
}
