import { DAY, MAX_TIME, MIN_TIME, PLANETS, portrait } from '../contracts.ts';
import type { AtlasState, MountLeaf, Planet } from '../contracts.ts';
import { daily, dates, dayAtClock, hours, nearestSample, reckon, signed, times } from './model.ts';
import type { Daily, Position, Reckoning } from './model.ts';
import './almanac.css';

const dateLong = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dateShort = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const timeText = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'UTC',
  hourCycle: 'h23',
});
const thousands = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const cols = [
  ['longitude', 'Longitude', 'Solar longitude', '°'],
  ['radius', 'Radius', 'Solar radius', 'AU'],
  ['ra', 'Right ascension', 'Right ascension', 'h · m'],
  ['dec', 'Declination', 'Declination', '°'],
  ['distance', 'Distance', 'Earth distance', 'AU'],
  ['light', 'Lit disc', 'Illuminated disc', '%'],
  ['drift', 'Sky drift', 'Sky drift', '°/day'],
] as const;
function readings(row: Daily): Record<string, string> {
  const { orbit, sight, drift } = row;
  const result: Record<string, string> = {
    longitude: orbit.lon.toFixed(2) + '°',
    radius: orbit.radius.toFixed(4),
  };
  if (sight && drift !== null) {
    Object.assign(result, {
      ra: hours(sight.ra),
      dec: signed(sight.dec, 2) + '°',
      distance: sight.distance.toFixed(4),
      light: (sight.illuminated * 100).toFixed(1) + '%',
      drift: signed(drift, 3) + '°',
    });
  }
  return result;
}
function angular(p: Position, equatorial: boolean) {
  return (
    (equatorial ? 'α ' + (p.lon / 15).toFixed(6) + 'h' : 'λ ' + p.lon.toFixed(5) + '°') +
    '<br>' +
    (equatorial ? 'δ ' : 'β ') +
    signed(p.lat, 5) +
    '°'
  );
}
const kilometres = (n: number) => thousands.format(Math.abs(n)) + ' km';
const signedKm = (n: number) =>
  (Math.round(Math.abs(n)) === 0 ? '' : n < 0 ? '−' : '+') + kilometres(n);
function comparisonRow(label: string, model: string, ref: string, diff: string) {
  return (
    '<tr class="alm-reading" role="row"><th scope="row" role="rowheader">' +
    label +
    '</th><td role="cell" data-label="Atlas">' +
    model +
    '</td><td role="cell" data-label="JPL">' +
    ref +
    '</td><td role="cell" data-label="Difference">' +
    diff +
    '</td></tr>'
  );
}
function compareTable(bench: Reckoning) {
  function section(label: string, v: Reckoning['orbit'], equatorial: boolean) {
    const offset = kilometres(v.offsetKm);
    return (
      '<tbody role="rowgroup"><tr role="row" class="alm-tally"><th role="columnheader" colspan="4">' +
      label +
      '<span>Full vector offset <b>' +
      offset +
      '</b></span></th></tr>' +
      comparisonRow(
        'Direction',
        angular(v.model, equatorial),
        angular(v.ref, equatorial),
        v.angle.toFixed(2) + '″ apart',
      ) +
      comparisonRow(
        'Distance',
        v.model.range.toFixed(7) + ' AU',
        v.ref.range.toFixed(7) + ' AU',
        signedKm(v.rangeKm),
      )
    );
  }
  let html = section('From the Sun', bench.orbit, false) + '</tbody>';
  if (bench.sight && bench.light) {
    const v = bench.light;
    html +=
      section('From Earth', bench.sight, true) +
      comparisonRow(
        'Illuminated disc',
        v.model.toFixed(6) + '%',
        v.ref.toFixed(6) + '%',
        signed(v.points, 6) + ' pp',
      ) +
      '</tbody>';
  }
  return html;
}
function chart(series: Reckoning[], index: number, compact: boolean) {
  const highest = Math.max(1, ...series.flatMap((v) => [v.orbit.angle, v.sight?.angle ?? 0]));
  const step = highest <= 2 ? 1 : highest <= 8 ? 2 : highest <= 20 ? 5 : 10;
  const ceiling = Math.ceil(highest / step) * step;
  const width = compact ? 342 : 574,
    spacing = compact ? 23 : 40;
  const x = (i: number) => (compact ? 42 : 50) + spacing * i,
    y = (n: number) => 85 - (64 * n) / ceiling;
  let grid = '',
    points = '';
  for (let tick = 0; tick <= ceiling; tick += step) {
    grid +=
      '<path d="M29 ' +
      y(tick) +
      'H' +
      (width - 16) +
      '"/><text x="23" y="' +
      (y(tick) + 4) +
      '">' +
      tick +
      '</text>';
  }
  for (let i = 0; i < series.length; i++) {
    const solar = y(series[i].orbit.angle),
      earth = series[i].sight;
    points +=
      '<g data-alm-sample="' +
      i +
      '"><title>' +
      dateShort.format(times[i]) +
      ', Sun ' +
      series[i].orbit.angle.toFixed(2) +
      ' arcseconds' +
      (earth ? ', Earth ' + earth.angle.toFixed(2) + ' arcseconds' : '') +
      '</title><rect x="' +
      (x(i) - spacing / 2 + 1) +
      '" y="5" width="' +
      (spacing - 2) +
      '" height="95" fill="transparent"/>' +
      '<path d="M' +
      (x(i) - 4) +
      ' 85V' +
      solar +
      '" stroke="#a15135"/><circle cx="' +
      (x(i) - 4) +
      '" cy="' +
      solar +
      '" r="3.3" fill="#ad5b39"/>' +
      (earth
        ? '<path d="M' +
          (x(i) + 4) +
          ' 85V' +
          y(earth.angle) +
          '" stroke="#285269"/><path d="M' +
          (x(i) + 4) +
          ' ' +
          (y(earth.angle) - 4) +
          'l4 4-4 4-4-4z" fill="#285269"/>'
        : '') +
      '</g>';
  }
  return (
    '<svg viewBox="0 0 ' +
    width +
    ' 113" role="img" aria-label="Angular separations at all thirteen reference dates, ' +
    ceiling +
    ' arcseconds full scale." style="display:block;width:100%;height:auto">' +
    '<rect x="' +
    (x(index) - spacing * 0.43) +
    '" y="8" width="' +
    spacing * 0.86 +
    '" height="82" fill="#c6a76b" opacity=".26"/>' +
    '<g fill="#715f43" stroke="#bda97d" stroke-width=".6" text-anchor="end" font-size="13">' +
    grid +
    '</g>' +
    points +
    '<g fill="#715f43" text-anchor="middle" font-size="13"><text x="' +
    x(0) +
    '" y="105">1800</text><text x="' +
    x(4) +
    '" y="105">2000</text><text x="' +
    x(12) +
    '" y="105">2050</text></g></svg>'
  );
}
export const mountAlmanac: MountLeaf = (host, astro, actions) => {
  const dailyHeads = cols
    .map(
      ([key, short, , unit]) =>
        '<th data-column="' + key + '" scope="col">' + short + '<small>' + unit + '</small></th>',
    )
    .join('');
  host.innerHTML =
    '<div class="alm"><nav class="alm-leaves" aria-label="Almanac sheets"><button type="button" data-sheet="daily" aria-pressed="true">Daily ephemeris</button><button type="button" data-sheet="reckon" aria-pressed="false">JPL reckoning</button></nav>' +
    '<section data-alm="daily"><div class="alm-mast"><div><small>Eight planetary positions</small><h3 data-alm="date"></h3><p><time data-alm="clock"></time> · Earth-centred sky, J2000</p></div>' +
    '<div class="alm-turn"><label>Turn to date <input data-alm="day" type="date" min="1800-01-01" max="2050-12-31"></label><div><button data-alm="back" aria-label="−1 day · Previous day">−1 day</button><button data-alm="ahead" aria-label="+1 day · Next day">+1 day</button></div></div></div>' +
    '<label class="alm-compact">Compare all worlds by <select data-alm="column">' +
    cols.map(([k, , l, u]) => '<option value="' + k + '">' + l + ' (' + u + ')</option>').join('') +
    '</select></label>' +
    '<table class="alm-daily"><caption>Choose a world to place it on the orrery.</caption><thead><tr class="alm-groups"><th aria-hidden="true"></th><th scope="colgroup" colspan="2">From the Sun</th><th scope="colgroup" colspan="5">From Earth</th></tr><tr><th scope="col">World</th>' +
    dailyHeads +
    '</tr></thead><tbody data-alm="rows"></tbody></table>' +
    '<details class="alm-notes"><summary>How to read the daily positions</summary><p>Solar longitude runs east along the J2000 ecliptic. Radius and distance are centre-to-centre ranges in astronomical units. Right ascension runs east in hours on the celestial equator. Declination measures degrees north (+) or south (−) of it.</p><p>The lit disc is the fraction of the visible planetary disc in sunlight. Sky drift measures how quickly the apparent ecliptic longitude changes. Positive means eastward and negative means retrograde. The rate compares sightings three hours either side of the clock, within the atlas date range.</p></details></section>' +
    '<section data-alm="reckon" hidden><div class="alm-mast"><div><small>Thirteen reference dates</small><h3>A reckoning with JPL</h3><p>Compare a calculated position with its saved Horizons reading.</p></div><div class="alm-sample-controls"><label>World <select data-alm="planet">' +
    PLANETS.map((p) => '<option>' + p + '</option>').join('') +
    '</select></label><label>Reference date <select data-alm="sample">' +
    dates
      .map((_, i) => '<option value="' + i + '">' + dateShort.format(times[i]) + '</option>')
      .join('') +
    '</select></label></div></div>' +
    '<figure class="alm-plot"><figcaption><span>Angular separation <i>in arcseconds</i></span><span class="alm-key"><b>●</b> Sun <b>◆</b> Earth</span></figcaption><div data-alm="chart"></div><div class="alm-plot-foot"><span>Thirteen dates, equally spaced on paper.</span><span data-alm="selected-date"></span></div></figure>' +
    '<table class="alm-compare" role="table"><caption class="alm-sr">Atlas and JPL readings and their differences</caption><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Reading</th><th scope="col" role="columnheader">Atlas</th><th scope="col" role="columnheader">JPL Horizons</th><th scope="col" role="columnheader">Difference</th></tr></thead></table>' +
    '<p data-alm="observer" class="alm-observer" hidden>Earth supplies the observer for these sky readings.</p><div class="alm-reck-foot"><button type="button" data-alm="adopt">Place this reading on the orrery ↗</button><span data-alm="epoch"></span></div>' +
    '<details class="alm-notes"><summary>Sources, units &amp; limits</summary><p>Horizons supplied geometric vectors from the Sun in the J2000 ecliptic, and light-time and stellar-aberration-corrected vectors from Earth in ICRF. The atlas computes the corresponding directions at the same clock setting with Astronomy Engine.</p><p>Direction difference is the angle between the two vectors. Signed differences subtract Horizons from the atlas reading. Full vector offset measures the distance between the two endpoints in three dimensions. The disc difference uses percentage points (pp). One astronomical unit is 149,597,870.7 km. One arcsecond (″) is 1/3,600 of a degree.</p><p>The comparison covers the thirteen dates shown. Historical Horizons times before 1962 use UT1. Future times use the leap-second information available at retrieval. Refraction and a terrestrial observing site would change a local sky view.</p><p><a href="https://ssd.jpl.nasa.gov/horizons/manual.html" target="_blank" rel="noreferrer">JPL Horizons manual</a> · <a href="https://ssd-api.jpl.nasa.gov/doc/horizons.html" target="_blank" rel="noreferrer">Horizons API</a> · <a href="https://github.com/cosinekitty/astronomy" target="_blank" rel="noreferrer">Astronomy Engine</a></p></details></section></div>';
  const el = <T extends HTMLElement = HTMLElement>(name: string) =>
    host.querySelector<T>('[data-alm="' + name + '"]')!;
  const column = el<HTMLSelectElement>('column'),
    input = el<HTMLInputElement>('day'),
    chooser = el<HTMLSelectElement>('planet'),
    sample = el<HTMLSelectElement>('sample');
  const table = host.querySelector<HTMLTableElement>('.alm-compare')!,
    dailyTable = host.querySelector<HTMLTableElement>('.alm-daily')!;
  let state: Readonly<AtlasState> | null = null,
    sheet = 'daily',
    world: Planet = 'Mars',
    index = 0;
  let readingsFor: Planet | null = null,
    collection: Reckoning[] = [],
    referenceChosen = false,
    renderedTime = NaN,
    renderedWorld: Planet | null = null;
  column.value = 'drift';
  function chooseColumn() {
    for (const cell of dailyTable.querySelectorAll<HTMLElement>('[data-column]'))
      cell.classList.toggle('alm-visible', cell.dataset.column === column.value);
  }
  function rowMarkup(row: Daily, selection: Planet) {
    const data = readings(row),
      active = selection === row.planet ? ' aria-current="true"' : '';
    const cells = cols
      .map(([key]) => {
        const text =
          data[key] ??
          '<span title="Earth is the observer" aria-label="Earth is the observer">—</span>';
        const drift =
          key === 'drift' && row.drift !== null ? (row.drift < 0 ? ' alm-west' : ' alm-east') : '';
        return '<td data-column="' + key + '" class="' + drift + '">' + text + '</td>';
      })
      .join('');
    return (
      '<tr><th scope="row"><button data-world="' +
      row.planet +
      '" title="Place ' +
      row.planet +
      ' on the orrery"' +
      active +
      '><img src="' +
      portrait(row.planet) +
      '" alt=""><span>' +
      row.planet +
      (row.planet === 'Earth' ? ' <small>Observer</small>' : '') +
      '</span><i aria-hidden="true">↗</i></button></th>' +
      cells +
      '</tr>'
    );
  }
  function writeDaily() {
    if (!state || (state.time === renderedTime && state.planet === renderedWorld)) return;
    const { time, planet } = state;
    renderedTime = time;
    renderedWorld = planet;
    el('date').textContent = dateLong.format(time);
    el('clock').textContent = timeText.format(time) + ' UTC';
    el('clock').setAttribute('datetime', new Date(time).toISOString());
    input.value = new Date(time).toISOString().slice(0, 10);
    el<HTMLButtonElement>('back').disabled = time <= MIN_TIME;
    el<HTMLButtonElement>('ahead').disabled = time >= MAX_TIME;
    el('rows').innerHTML = PLANETS.map((p) => rowMarkup(daily(astro, p, time), planet)).join('');
    chooseColumn();
  }
  function writeReckoning() {
    if (readingsFor !== world) {
      collection = times.map((_, i) => reckon(astro, world, i));
      readingsFor = world;
    }
    chooser.value = world;
    sample.value = String(index);
    table.querySelectorAll('tbody').forEach((n) => n.remove());
    table.insertAdjacentHTML('beforeend', compareTable(collection[index]));
    el('chart').innerHTML = chart(collection, index, host.clientWidth < 520);
    el('selected-date').textContent = dateShort.format(times[index]);
    host.querySelector<HTMLElement>('.alm-key')!.innerHTML =
      '<b>●</b> Sun' + (world === 'Earth' ? '' : ' <b>◆</b> Earth');
    el('observer').hidden = world !== 'Earth';
    el('epoch').textContent =
      world +
      ' · ' +
      dateShort.format(times[index]) +
      ' · 00:00 ' +
      (times[index] < Date.UTC(1962, 0, 1) ? 'UT1 reference' : 'UTC');
  }
  function chooseSheet(name: string) {
    sheet = name;
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-sheet]'))
      b.setAttribute('aria-pressed', String(b.dataset.sheet === sheet));
    el('daily').hidden = sheet !== 'daily';
    el('reckon').hidden = sheet !== 'reckon';
    if (!state) return;
    if (sheet === 'daily') writeDaily();
    else {
      if (!referenceChosen) {
        world = state.planet;
        index = nearestSample(state.time);
      }
      writeReckoning();
    }
  }
  function changeDate(time: number) {
    if (!state) return;
    const next = Math.max(MIN_TIME, Math.min(MAX_TIME, time));
    state = { ...state, time: next };
    actions.pause();
    actions.setTime(next);
    writeDaily();
  }
  function adopt(body: Planet, time: number) {
    actions.pause();
    actions.setTime(time);
    actions.setPlanet(body);
    host.closest('dialog')?.close();
  }
  function click(e: MouseEvent) {
    const target = e.target as Element,
      tab = target.closest<HTMLButtonElement>('[data-sheet]'),
      button = target.closest<HTMLButtonElement>('[data-world]');
    if (tab) {
      chooseSheet(tab.dataset.sheet!);
      return;
    }
    if (button && state) {
      adopt(button.dataset.world as Planet, state.time);
      return;
    }
    const mark = target.closest('[data-alm-sample]');
    if (mark) {
      index = Number(mark.getAttribute('data-alm-sample'));
      referenceChosen = true;
      writeReckoning();
    }
  }
  host.addEventListener('click', click);
  let compact = host.clientWidth < 520;
  let chartFrame = 0;
  const resize = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width) return;
    const next = entry.contentRect.width < 520;
    if (next !== compact && sheet === 'reckon' && collection.length) {
      cancelAnimationFrame(chartFrame);
      chartFrame = requestAnimationFrame(() => {
        if (sheet === 'reckon') el('chart').innerHTML = chart(collection, index, compact);
      });
    }
    compact = next;
  });
  resize.observe(host);
  const dialog = host.closest('dialog');
  function closed() {
    referenceChosen = false;
    chooseSheet('daily');
  }
  dialog?.addEventListener('close', closed);
  column.onchange = chooseColumn;
  input.onchange = () => {
    if (!state) return;
    const t = dayAtClock(input.value, state.time);
    if (t !== null && input.validity.valid) changeDate(t);
    else input.value = new Date(state.time).toISOString().slice(0, 10);
  };
  el('back').onclick = () => state && changeDate(state.time - DAY);
  el('ahead').onclick = () => state && changeDate(state.time + DAY);
  chooser.onchange = () => {
    world = chooser.value as Planet;
    referenceChosen = true;
    writeReckoning();
  };
  sample.onchange = () => {
    index = Number(sample.value);
    referenceChosen = true;
    writeReckoning();
  };
  el('adopt').onclick = () => adopt(world, times[index]);
  return {
    update(next) {
      state = { ...next };
      if (sheet === 'daily') writeDaily();
      else if (!referenceChosen) chooseSheet(sheet);
    },
    destroy() {
      resize.disconnect();
      cancelAnimationFrame(chartFrame);
      dialog?.removeEventListener('close', closed);
      host.removeEventListener('click', click);
      state = null;
      host.replaceChildren();
    },
  };
};
