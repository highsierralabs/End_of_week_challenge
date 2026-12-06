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
  const e = t.external;
  const externalRows = e.ok + e.differs + e.order;
  mount('tally').replaceChildren(
    h('span', null, h('strong', null, `${rows.length} rows. `),
      `${externalRows} compare with published values, benchmarks or an independent estimate: ${e.ok} agree, ${e.order} come out at the same order of magnitude, ${e.differs} differ. `,
      `${t.implementation.ok + t.implementation.differs} are implementation checks (four lookups of values in the PDG range table the model was built from, and one recomputation of Hebbeker and Timmermans\u2019 own altitude formula): ${t.implementation.ok} pass, which shows that the code does what it says and is not evidence about the muons. `,
      `${t.referenceFree} are reference-free: values this build derives, with nothing published to compare them with.`),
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
    type Sum = ReturnType<typeof summarizeRecovery>;
    const shows = (s: Sum): string => {
      if (!s.runs) return '\u2026';
      const parts: string[] = [];
      if (s.withSpot) parts.push(`${s.withSpot} of ${s.runs} with an emptier spot`);
      if (s.denseSpots) parts.push(`${s.denseSpots} with a dense spot (nothing dense is hidden)`);
      if (s.streakRuns) {
        parts.push(`${s.streakRuns} with no spot: bright voxels extending ${meters(s.extentMedianM)} along the line of sight (projected extent, median), the strongest ${meters(s.offsetMedianM)} off the line`);
      }
      if (s.emptyRuns) parts.push(`${s.emptyRuns} with no spot and no bright voxel (an empty reconstruction)`);
      return parts.join('; ');
    };
    const table = dataTable(
      `What the 3D picture shows of a ball of air of radius ${VOID_RADIUS_M} m (${DAYS} days per telescope). The distances are over the runs that offered an emptier spot only`,
      [
        { header: 'Viewpoints', cell: (s: Sum) => `${s.viewpoints} viewpoint${s.viewpoints > 1 ? 's' : ''}` },
        { header: 'Runs', numeric: true, cell: (s) => `${s.runs}` },
        { header: 'What the picture shows', cell: shows },
        { header: 'Median distance of the spot (spot runs)', numeric: true, cell: (s) => (s.withSpot ? `${meters(s.medianM)} (n = ${s.withSpot})` : '\u2014') },
        { header: 'Worst (spot runs)', numeric: true, cell: (s) => (s.withSpot ? meters(s.worstM) : '\u2014') },
        {
          header: `Spot within ${VOID_RADIUS_M} m of the center, of all runs`,
          numeric: true,
          cell: (s) => (s.runs ? `${s.inside} of ${s.runs} (95 % lower bound ${pct(s.insideLowerBound)}, nominal)` : '\u2026'),
        },
        {
          header: 'Sight lines: crossing point from the center (median), and their closest-approach residual (rms, median)',
          numeric: true,
          cell: (s) => (s.viewpoints < 2 ? 'cannot cross' : s.withCrossing ? `${meters(s.crossingMedianM)}; ${meters(s.crossingRmsMedianM)}` : '\u2026'),
        },
      ],
      sums.map((s, i) => ({ ...s, viewpoints: i + 1 })),
      0,
      true,
    );
    tableHost.replaceChildren(scrollRegion('Void recovery by number of viewpoints', table));

    const rows = Array.from({ length: seeds }, (_, i) => i + 1);
    const cell = (k: 1 | 2 | 3, seed: number): string => {
      const r = results[k].find((x) => x.seed === seed);
      if (!r) return '\u2026';
      if (r.spotM !== null) return meters(r.spotM);
      if (r.denseSpot) return 'a dense spot';
      return r.extentM === null || r.offsetM === null ? 'no spot, empty picture' : `no spot (extent ${meters(r.extentM)}, strongest ${meters(r.offsetM)} off)`;
    };
    detailHost.replaceChildren(dataDetails('Every seed', dataTable(
      'Distance of the emptier 3D spot from the true center, or what the picture shows instead, by seed',
      [
        { header: 'Seed', cell: (seed: number) => `${seed}` },
        { header: '1 viewpoint', numeric: true, cell: (seed) => cell(1, seed) },
        { header: '2 viewpoints', numeric: true, cell: (seed) => cell(2, seed) },
        { header: '3 viewpoints', numeric: true, cell: (seed) => cell(3, seed) },
      ],
      rows,
    )));

    const [one, two, three] = sums as [Sum, Sum, Sum];
    if (one.runs > 0 && two.withSpot > 0 && three.withSpot > 0) {
      const streakText = one.streakRuns === one.runs
        ? `; each picture has bright voxels (those above half the strongest) that project over about ${meters(one.extentMedianM)} of the line of sight to the ball, and the strongest voxel lies ${meters(one.offsetMedianM)} from that line (medians). That extent counts every bright voxel, connected or not, so it is a rough measure of the streak. It shows the direction of the ball and not how far away it is. `
        : '. ';
      const text = [
        one.withSpot === 0
          ? `With one viewpoint no emptier spot was offered in ${one.runs} runs${streakText}`
          : `With one viewpoint an emptier spot was offered in ${one.withSpot} of ${one.runs} runs, at a median ${meters(one.medianM)} from the center. `,
        `Over the runs that offered one, the spot is ${meters(two.medianM)} from the true center with two viewpoints (${two.withSpot} of ${two.runs} runs) and ${meters(three.medianM)} with three (${three.withSpot} of ${three.runs}), medians; the ball's radius is ${VOID_RADIUS_M} m. `,
        two.worstM <= VOID_RADIUS_M && three.worstM <= VOID_RADIUS_M
          ? `Every such spot so far lands inside the ball: ${two.inside} of ${two.runs} runs with two viewpoints and ${three.inside} of ${three.runs} with three. Those are small numbers of runs, and the nominal 95 % lower bounds on the share of recoveries are ${pct(two.insideLowerBound)} and ${pct(three.insideLowerBound)}. `
          : 'Some spots land outside the ball. ',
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
        // a seed is committed only when all three runs of it have succeeded: a failure in the middle leaves no half seed
        const got: Partial<Record<1 | 2 | 3, RunResult>> = {};
        for (const k of [1, 2, 3] as const) {
          status.textContent = `Seed ${seed}, ${k} viewpoint${k > 1 ? 's' : ''} (${done + 1} of ${total}) in ${runner.where === 'worker' ? 'a background worker' : 'the page'}…`;
          got[k] = await runner.run({ seed, viewpoints: k, hidden: true });
          done++;
          progress.value = done;
        }
        for (const k of [1, 2, 3] as const) results[k].push(got[k]!);
        seeds = seed;
        render();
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
    const interval = (r: { low: number; high: number }): string => `Wilson interval, nominal 95 % for a fixed number of runs: ${pct(r.low)} to ${pct(r.high)}`;
    tiles.replaceChildren(
      stat('Runs', `${s.runs}`, `3 telescopes, ${DAYS} days each, nothing hidden; one run is one trial`),
      stat('Chance blip: a region with a score of 4 or more', s.runs ? `${s.withBlip} of ${s.runs} runs` : '\u2026',
        s.runs ? `${pct(s.withBlip / s.runs)}; ${interval(s.blipRate)}. A blip is a region of either sign in any of the three 1,600-bin radiographs, counted once per run` : undefined),
      stat('3D spot offered', s.runs ? `${s.withSpot} of ${s.runs} runs` : '\u2026',
        s.runs
          ? (s.spotZeroBound !== null
            ? `none seen: exact one-sided 95 % upper bound on the rate ${pct(s.spotZeroBound)} (1 \u2212 0.05^(1/${s.runs})); for comparison the ${interval(s.spotRate)}`
            : `${pct(s.withSpot / s.runs)}; ${interval(s.spotRate)}`)
          : undefined),
      stat('Largest smoothed score in any bin', s.runs ? sig(s.worstSigma, 3) : '\u2026', 'over all radiographs, in the units called sigma on this page'),
    );
    if (!s.runs) return;
    text.replaceChildren(
      h('p', null,
        `A chance blip with a score of 4 or more showed in ${pct(s.withBlip / s.runs)} of the runs: a radiograph has 1600 bins and is looked at everywhere, so a score of 4 is a hint and not a find. `,
        s.withSpot === 0
          ? `The 3D picture offered a spot in none of ${s.runs} runs. For a number of runs fixed in advance, that bounds the rate of a false spot below ${pct(s.spotZeroBound ?? 0)} at 95 % (exact, one-sided). Adding seeds again and again until the bound looks small has no such guarantee.`
          : `The 3D picture offered a false spot in ${s.withSpot} of ${s.runs} runs (${pct(s.withSpot / s.runs)}). The intervals are nominal and hold for a number of runs fixed in advance.`,
      ),
      h('p', { class: 'note' },
        `The rule for offering a spot is the analysis code's: the counts must prefer it by a score of ${SPOT_SIGMA}, and at least two telescopes, ${MIN_PARALLAX_DEG} degrees or more apart, must each see it alone at a score of ${SEEN_SIGMA}. A single telescope never offers one. The score of ${SPOT_SIGMA} is reached after searching for the best candidate, so it is not a calibrated significance; the thresholds are decision rules, and this experiment is how their false-alarm rate was looked at. It can still happen now and then.`,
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
