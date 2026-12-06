// validation.html (plan T08): the physics against published numbers, computed in the visitor's
// browser by the modules the game uses. The deterministic rows are computed in a few milliseconds;
// the two experiments (a hidden void, and nothing hidden) run through the engine in background
// workers and fill their tables as each seed finishes, so the page stays responsive.
import { MIN_PARALLAX_DEG, SEEN_SIGMA, SPOT_SIGMA } from '../analysis';
import type { Engine } from '../contracts';
import { createWorkerEngine } from '../engine/client';
import { createLocalEngine } from '../engine/local';
import { pyramidReport, rockRows, skyRows, tally, weatherRows, weatherTable, type CheckRow } from './checks';
import { checksTable, clear, dataDetails, dataTable, h, mount, scrollRegion, stat, type Child } from './dom';
import { minus, sig } from './format';
import {
  DAYS, VOID_RADIUS_M, runOnce, summarizeNull, summarizeRecovery, type RunResult,
} from './scenarios';

/* ------------------------------------------------------------------------------------------ */
/* Engines                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/** A worker engine where the browser allows it, otherwise the engine on this thread. */
function makeEngine(): { engine: Engine; where: 'worker' | 'page' } {
  try {
    return { engine: createWorkerEngine(), where: 'worker' };
  } catch {
    return { engine: createLocalEngine(), where: 'page' };
  }
}

/** Runs one seed; if the worker dies, says so once and carries on with the engine on this thread. */
class Runner {
  private current = makeEngine();
  where: 'worker' | 'page' = this.current.where;
  note = '';

  /** Gives the page a turn: after this, input and drawing that were waiting have been handled. */
  private readonly breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  async run(options: Omit<Parameters<typeof runOnce>[1], 'pause'>): Promise<RunResult> {
    try {
      return await runOnce(this.current.engine, { ...options, pause: this.current.where === 'page' ? this.breathe : undefined });
    } catch (error) {
      if (this.current.where === 'page') throw error;
      this.note = `The background worker failed (${(error as Error).message}); continuing on the page's own thread.`;
      this.current.engine.dispose();
      this.current = { engine: createLocalEngine(), where: 'page' };
      this.where = 'page';
      return runOnce(this.current.engine, { ...options, pause: this.breathe });
    }
  }

  dispose(): void {
    this.current.engine.dispose();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* The rows that do not need the engine                                                         */
/* ------------------------------------------------------------------------------------------ */

function weatherGrid(): HTMLElement {
  const t = weatherTable();
  const names = ['At sea level', 'At 60 m (the pyramid)', 'At 1539 m (the observatory)'];
  const table = dataTable(
    'The model’s barometric coefficient for vertical muons: change of the rate per hPa of station pressure (% per hPa)',
    [
      { header: 'Rock overhead', cell: (d: { label: string; values: number[] }) => d.label },
      ...names.map((name, i) => ({ header: name, numeric: true, cell: (d: { label: string; values: number[] }) => minus(d.values[i]!, 2) })),
    ],
    t.depths.map((d, i) => ({ label: d.label, values: t.values[i]! })),
    0,
    true,
  );
  return h('div', null,
    h('h3', null, 'The same coefficient behind rock'),
    scrollRegion('Barometric coefficient by rock overhead and altitude', table),
    h('p', { class: 'note' },
      'The magnitude falls with depth because the muons that get through thick rock have high energy, where the altitude law has a long length scale. ',
      'For those muons Hebbeker and Timmermans expect little correlation with ground pressure and a temperature effect instead (a coefficient of 0.5 at a 70 GeV/c threshold); the model has no temperature effect.',
    ));
}

function renderStatic(): CheckRow[] {
  const sky = skyRows();
  const rock = rockRows();
  const weather = weatherRows();
  const pyramid = pyramidReport();

  mount('sky-table').replaceChildren(checksTable('The sky: published values against ours', sky));
  mount('rock-table').replaceChildren(checksTable('Rock: the PDG range table and how the model reads it', rock));
  mount('weather-table').replaceChildren(checksTable('Weather: pressure and the muon rate', weather));
  mount('weather-grid').replaceChildren(weatherGrid());
  mount('pyramid-table').replaceChildren(checksTable('The 2017 pyramid: tracks counted by the films against what the model expects', pyramid.rows));
  mount('pyramid-reasons').replaceChildren(...pyramid.reasons.map((r) => h('li', null, r)));
  return [...sky, ...rock, ...weather, ...pyramid.rows];
}

function renderTally(rows: readonly CheckRow[]): void {
  const t = tally(rows);
  const differing = rows.filter((r) => r.verdict === 'differs');
  const links: Child[] = [];
  differing.forEach((r, i) => {
    if (i) links.push(', ');
    links.push(h('a', { href: `#row-${r.id}` }, r.short));
  });
  mount('tally').replaceChildren(
    h('span', null, h('strong', null, `${rows.length} comparisons: `), `${t.ok} agree, ${t.differs} differ, ${t.info} have no published value.`),
    differing.length ? h('span', { class: 'note' }, 'Differences: ', ...links, '.') : '',
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Live: a hidden void                                                                          */
/* ------------------------------------------------------------------------------------------ */

const RECOVERY_BATCH = 10;
const NULL_BATCH = 60;

const meters = (x: number): string => (Number.isFinite(x) ? `${x.toFixed(1)} m` : '—');

function recoverySection(): void {
  const root = mount('recovery-live');
  const runner = new Runner();
  const results: Record<1 | 2 | 3, RunResult[]> = { 1: [], 2: [], 3: [] };
  let seeds = 0;
  let busy = false;

  const progress = h('progress', { max: 1, value: 0, 'aria-label': 'Progress of the void-recovery runs' });
  const status = h('span', { class: 'status', 'aria-live': 'off' }, 'Starting…');
  const more = h('button', { class: 'btn', type: 'button', disabled: true }, `Run ${RECOVERY_BATCH} more seeds`);
  const tableHost = h('div');
  const detailHost = h('div');
  const summary = h('p', { class: 'callout' });
  summary.hidden = true;
  root.replaceChildren(h('div', { class: 'runbar' }, progress, status, more), tableHost, summary, detailHost);

  function render(): void {
    const sums = ([1, 2, 3] as const).map((k) => summarizeRecovery(results[k]));
    const table = dataTable(
      `What the 3D picture shows of a ball of air of radius ${VOID_RADIUS_M} m: a spot, and its distance from the true center, or no spot (${DAYS} days per telescope)`,
      [
        { header: 'Viewpoints', cell: (s: ReturnType<typeof summarizeRecovery>) => `${s.viewpoints} viewpoint${s.viewpoints > 1 ? 's' : ''}` },
        { header: 'Spot offered', numeric: true, cell: (s) => (s.runs ? `${s.withSpot} of ${s.runs}` : '…') },
        {
          header: 'What the picture shows',
          cell: (s) => (!s.runs ? '…' : s.withSpot === 0
            ? `no spot offered: a streak along the line of sight, ${meters(s.streakLengthMedianM)} long, its strongest voxel ${meters(s.streakOffsetMedianM)} off the line (medians)`
            : 'a spot'),
        },
        { header: 'Median distance of the spot', numeric: true, cell: (s) => (s.withSpot ? meters(s.medianM) : '—') },
        { header: 'Worst', numeric: true, cell: (s) => (s.withSpot ? meters(s.worstM) : '—') },
        { header: `Within ${VOID_RADIUS_M} m (inside the ball)`, numeric: true, cell: (s) => (s.withSpot ? `${s.inside} of ${s.runs}` : '—') },
        { header: 'Sight lines cross: median miss', numeric: true, cell: (s) => (s.viewpoints < 2 ? 'cannot cross' : s.withCrossing ? meters(s.crossingMedianM) : '…') },
      ],
      sums.map((s, i) => ({ ...s, viewpoints: i + 1 })),
      0,
      true,
    );
    tableHost.replaceChildren(scrollRegion('Void recovery by number of viewpoints', table));

    const rows = Array.from({ length: seeds }, (_, i) => i + 1);
    const cell = (k: 1 | 2 | 3, seed: number): string => {
      const r = results[k].find((x) => x.seed === seed);
      if (!r) return '…';
      if (r.spotM !== null) return meters(r.spotM);
      return r.streakLengthM === null || r.streakOffsetM === null ? 'no spot' : `no spot (streak ${meters(r.streakLengthM)}, ${meters(r.streakOffsetM)} off)`;
    };
    detailHost.replaceChildren(dataDetails('Every seed', dataTable(
      'Distance of the 3D spot from the true center, or what the picture shows instead, by seed',
      [
        { header: 'Seed', cell: (seed: number) => `${seed}` },
        { header: '1 viewpoint', numeric: true, cell: (seed) => cell(1, seed) },
        { header: '2 viewpoints', numeric: true, cell: (seed) => cell(2, seed) },
        { header: '3 viewpoints', numeric: true, cell: (seed) => cell(3, seed) },
      ],
      rows,
    )));

    const [one, two, three] = sums as [typeof sums[0], typeof sums[0], typeof sums[0]];
    if (one.runs > 0 && two.withSpot > 0 && three.withSpot > 0) {
      const text = [
        one.withSpot === 0
          ? `With one viewpoint no spot is offered in ${one.runs} runs. The picture is a streak along the line of sight to the ball, about ${meters(one.streakLengthMedianM)} long (the voxels above half the strongest, median over runs), and its strongest voxel is ${meters(one.streakOffsetMedianM)} from that line: it shows the direction of the ball and not how far away it is. `
          : `With one viewpoint a spot was offered in ${one.withSpot} of ${one.runs} runs, at a median ${meters(one.medianM)} from the center. `,
        `The spot is ${meters(two.medianM)} from the true center with two viewpoints and ${meters(three.medianM)} with three, medians (the ball's radius is ${VOID_RADIUS_M} m). `,
        two.worstM <= VOID_RADIUS_M && three.worstM <= VOID_RADIUS_M
          ? 'With two or three viewpoints every spot so far lands inside the ball. '
          : 'With two or three viewpoints some spots land outside the ball. ',
        'This is a big void (10 m across) in a model whose rock is known exactly, so it shows the method can work, not how well a real survey would.',
      ].join('');
      summary.textContent = text;
      summary.hidden = false;
    }
  }

  async function runBatch(count: number): Promise<void> {
    if (busy) return;
    busy = true;
    more.disabled = true;
    status.setAttribute('aria-live', 'off');
    const first = seeds + 1;
    const total = count * 3;
    let done = 0;
    progress.max = total;
    progress.value = 0;
    try {
      for (let seed = first; seed < first + count; seed++) {
        for (const k of [1, 2, 3] as const) {
          status.textContent = `Seed ${seed}, ${k} viewpoint${k > 1 ? 's' : ''} (${done + 1} of ${total}) in ${runner.where === 'worker' ? 'a background worker' : 'the page'}…`;
          results[k].push(await runner.run({ seed, viewpoints: k, hidden: true }));
          done++;
          progress.value = done;
          seeds = seed;
          render();
        }
      }
      status.setAttribute('aria-live', 'polite'); // announce the end, not every seed
      status.textContent = `Done: ${seeds} seeds. ${runner.note}`.trim();
    } catch (error) {
      status.textContent = `The runs stopped: ${(error as Error).message}`;
    } finally {
      busy = false;
      more.disabled = false;
    }
  }

  more.addEventListener('click', () => void runBatch(RECOVERY_BATCH));
  render();
  addEventListener('pagehide', () => runner.dispose());
  void runBatch(RECOVERY_BATCH);
}

/* ------------------------------------------------------------------------------------------ */
/* Live: nothing hidden                                                                         */
/* ------------------------------------------------------------------------------------------ */

const pct = (x: number): string => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)} %`;

function nullSection(): void {
  const root = mount('nothing-live');
  const runner = new Runner();
  const results: RunResult[] = [];
  let busy = false;

  const progress = h('progress', { max: 1, value: 0, 'aria-label': 'Progress of the nothing-hidden runs' });
  const status = h('span', { class: 'status', 'aria-live': 'off' }, 'Starting…');
  const more = h('button', { class: 'btn', type: 'button', disabled: true }, `Run ${NULL_BATCH} more seeds`);
  const tiles = h('dl', { class: 'stats' });
  const text = h('div');
  root.replaceChildren(h('div', { class: 'runbar' }, progress, status, more), tiles, text);

  function render(): void {
    const s = summarizeNull(results);
    tiles.replaceChildren(
      stat('Seeds run', `${s.runs}`, `3 telescopes, ${DAYS} days each, nothing hidden`),
      stat('Radiograph blip, 4 sigma or more', s.runs ? `${s.withBlip} of ${s.runs}` : '…',
        s.runs ? `${pct(s.withBlip / s.runs)}; 95 % interval ${pct(s.blipRate.low)} to ${pct(s.blipRate.high)}` : undefined),
      stat('3D spot offered', s.runs ? `${s.withSpot} of ${s.runs}` : '…',
        s.runs ? `${pct(s.withSpot / s.runs)}; 95 % interval ${pct(s.spotRate.low)} to ${pct(s.spotRate.high)}` : undefined),
      stat('Largest smoothed sigma in any bin', s.runs ? sig(s.worstSigma, 3) : '…', 'over all radiographs'),
    );
    if (!s.runs) return;
    text.replaceChildren(
      h('p', null,
        `A chance blip of 4 sigma or more showed in ${pct(s.withBlip / s.runs)} of the runs: a radiograph has 1600 bins and the picture is looked at everywhere, so 4 sigma is a hint, not a find. `,
        s.withSpot === 0
          ? `The 3D picture offered a spot in none of ${s.runs} runs, so the rate of a false spot is below ${pct(s.spotRate.high)} at 95 % confidence. More seeds narrow that bound.`
          : `The 3D picture offered a false spot in ${s.withSpot} of ${s.runs} runs (${pct(s.withSpot / s.runs)}).`,
      ),
      h('p', { class: 'note' },
        `The rule for offering a spot is the analysis code's: the counts must prefer it by ${SPOT_SIGMA} sigma, and at least two telescopes, ${MIN_PARALLAX_DEG} degrees or more apart, must each see it alone at ${SEEN_SIGMA} sigma. A single telescope never offers one. The 5 sigma is reached after searching for the best candidate, so this test is what says how often chance gets there; it can still happen now and then.`,
      ),
    );
  }

  async function runBatch(count: number): Promise<void> {
    if (busy) return;
    busy = true;
    more.disabled = true;
    status.setAttribute('aria-live', 'off');
    const first = results.length + 1;
    progress.max = count;
    progress.value = 0;
    try {
      for (let seed = first; seed < first + count; seed++) {
        status.textContent = `Seed ${seed} (${seed - first + 1} of ${count}) in ${runner.where === 'worker' ? 'a background worker' : 'the page'}…`;
        results.push(await runner.run({ seed, viewpoints: 3, hidden: false }));
        progress.value = seed - first + 1;
        render();
      }
      status.setAttribute('aria-live', 'polite'); // announce the end, not every seed
      status.textContent = `Done: ${results.length} seeds. ${runner.note}`.trim();
    } catch (error) {
      status.textContent = `The runs stopped: ${(error as Error).message}`;
    } finally {
      busy = false;
      more.disabled = false;
    }
  }

  more.addEventListener('click', () => void runBatch(NULL_BATCH));
  render();
  addEventListener('pagehide', () => runner.dispose());
  void runBatch(NULL_BATCH);
}

/* ------------------------------------------------------------------------------------------ */

function main(): void {
  const tallyEl = mount('tally');
  clear(tallyEl);
  tallyEl.textContent = 'Computing the rows…';
  // let the page paint first: the rows take a moment
  requestAnimationFrame(() => setTimeout(() => {
    const rows = renderStatic();
    renderTally(rows);
    recoverySection();
    nullSection();
  }, 0));
}

main();
