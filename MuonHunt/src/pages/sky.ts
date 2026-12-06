// sky.html (plan T08): the muon sky drawn from the game's own physics, then the observatory record.
// Everything is computed when the page opens and drawn on canvas; each chart has a text alternative
// and a table of the numbers behind it.
import { MIN_MOMENTUM_GEV } from '../contracts';
import {
  MIN_DETECTABLE_OPACITY, equivalentAltitudeShiftM, integralIntensity, pressureAnomalies, verticalSpectrum,
} from '../physics';
import { queenOverhead } from './checks';
import { ACCENT, Chart, DOME_LIMIT_DEG, DomeChart, RAMP, REFERENCE, withAlpha, type ChartSpec, type DomeSeries, type XY } from './charts';
import { MODEL_SCALE_HEIGHT_M, skyBarometricCoefficient } from './crystal';
import { crystalSection } from './crystalview';
import { canvas, dataDetails, dataTable, figure, h, legend, mount, stat } from './dom';
import { minus, sci, sig, signed, superscript } from './format';
import {
  CASCADE_EXCLUDED, CREDIT, OBSERVATORY_MUON_SIMULATION, PUBLISHED_FIT, fitObservatory, missingDates, observatoryDays, observatoryMeta,
  type ObservatoryDay,
} from './observatory';
import { lineAt } from './stats';
import {
  HEBBEKER_TIMMERMANS, altitudeFactorAll, altitudeFactorAllAt, altitudeFactorCurve, angularShape, angularShapeAll,
  REYNA_RANGE, cosineExponent, limestoneMetres, linSpace, opacityOfLimestone, reynaLimitGeV, spectrumAt, spectrumCurve, survivalAt,
  survivalCurve,
} from './skydata';

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** The data table beside a chart: rows of [x, ...values]. */
function sampleTable(caption: string, xHeader: string, names: readonly string[], rows: readonly (readonly (string | number)[])[]): HTMLElement {
  return dataTable(
    caption,
    [
      { header: xHeader, cell: (r: readonly (string | number)[]) => String(r[0]) },
      ...names.map((name, i) => ({ header: name, numeric: true, cell: (r: readonly (string | number)[]) => String(r[i + 1]) })),
    ],
    rows,
  );
}

/** Value of a sampled curve at x by linear interpolation in the log of x. */
function at(points: readonly XY[], x: number, logY = false): number {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!;
    const [x1, y1] = points[i]!;
    if (x <= x1 || i === points.length - 1) {
      const f = (x - x0) / (x1 - x0 || 1);
      return logY ? Math.exp(Math.log(y0) + f * (Math.log(y1) - Math.log(y0))) : y0 + f * (y1 - y0);
    }
  }
  return NaN;
}

/* ------------------------------------------------------------------------------------------ */
/* 1. The spectrum                                                                              */
/* ------------------------------------------------------------------------------------------ */

function spectrumFigure(): void {
  const zeniths = [0, 45, 60];
  const colors = [RAMP[0], RAMP[1], RAMP[2]];
  const curves = zeniths.map((z) => spectrumCurve(z, 1, 1e4, 120));
  const names = zeniths.map((z) => (z === 0 ? 'straight up' : `${z}° from vertical`));
  const limits = zeniths.map((z) => reynaLimitGeV(z));
  const c = canvas();
  const unit = `m${superscript(-2)} s${superscript(-1)} sr${superscript(-1)} (GeV/c)${superscript(-1)}`;
  const flatUnit = `m${superscript(-2)} s${superscript(-1)} sr${superscript(-1)} (GeV/c)^1.7`;

  /** The chart as plain intensity, or with the fall flattened by multiplying by p^2.7. */
  const specFor = (flat: boolean): ChartSpec => {
    const w = (p: number): number => (flat ? p ** 2.7 : 1);
    const series: ChartSpec['series'] = [
      ...zeniths.map((z, i) => ({
        type: 'line' as const,
        name: names[i]!,
        color: colors[i]!,
        points: curves[i]!.map(([p, v]) => [p, v * w(p)] as XY),
        label: flat ? undefined : z === 0 ? 'straight up' : `${z}°`,
        labelAt: 'start' as const,
        // beyond Reyna's stated upper limit, 2000 GeV/c divided by cos(zenith), the curve is dashed
        extrapolated: (p: number) => p > limits[i]!,
      })),
      {
        type: 'points',
        name: 'Hebbeker and Timmermans, straight up',
        color: REFERENCE,
        hollow: true,
        radius: 5,
        points: HEBBEKER_TIMMERMANS.map((d) => [d.p, d.flux * w(d.p)] as XY),
        errors: HEBBEKER_TIMMERMANS.map((d) => d.error * w(d.p)),
        describe: (i) => {
          const d = HEBBEKER_TIMMERMANS[i]!;
          return [`${d.p} GeV/c, straight up`, `published ${flat ? sig(d.flux * w(d.p), 3) : sci(d.flux, 3)} ± ${flat ? sig(d.error * w(d.p), 2) : sci(d.error, 2)} (1σ)`];
        },
      },
    ];
    return {
      x: { min: 1, max: 1e4, log: true, title: 'Muon momentum (GeV/c)' },
      y: flat
        ? { min: 0, max: 1200, title: 'Intensity × p^2.7', format: (v) => String(v) }
        : { min: 1e-10, max: 1e2, log: true, title: 'Intensity, per m² s sr GeV/c' },
      series,
      aspect: 2,
      minHeight: 280,
      rightMargin: 14,
      hover: 'x',
      readoutX: (v) => `${sig(v, 3)} GeV/c`,
      readoutY: (v) => (flat ? sig(v, 3) : sci(v, 3)),
    };
  };

  const altFor = (flat: boolean): string => (flat
    ? 'Chart of the sea-level muon intensity multiplied by momentum to the power 2.7, against momentum from 1 to 10,000 GeV/c on a logarithmic axis, with a linear vertical axis from 0 to 1200. For three angles from vertical the curves rise to a broad maximum between about 30 and 80 GeV/c and fall again, lower at slanting angles; each is dashed beyond Reyna\'s stated limit of 2000/cos(zenith) GeV/c. Three published points with error bars lie below the straight-up curve.'
    : 'Log-log chart of the sea-level muon intensity against momentum from 1 to 10,000 GeV/c, for three angles from vertical. The curves fall steeply with momentum and lie lower for slanting directions at low momentum; each is dashed beyond Reyna\'s stated limit of 2000/cos(zenith) GeV/c. Three published points with 1 sigma error bars, too small to see on this scale, lie just below the straight-up curve: ours is 7 to 25 percent above them.');
  c.setAttribute('aria-label', altFor(false));

  const sample = [1, 2, 3, 5, 10, 20, 30, 50, 100, 200, 300, 500, 1000, 2000];
  /** The table of the active chart: the curves, then the published points with their errors, in the chart's units. */
  const dataFor = (flat: boolean): HTMLElement => {
    const w = (p: number): number => (flat ? p ** 2.7 : 1);
    const fmt = (v: number): string => (flat ? sig(v, 3) : sci(v, 3));
    const u = flat ? `intensity × p^2.7, ${flatUnit}` : `intensity, ${unit}`;
    return h('div', null,
      sampleTable(`Sea-level muon ${u}`, 'Momentum (GeV/c)', ['straight up', '45°', '60°'], sample.map((p) => [p, ...zeniths.map((z) => fmt(spectrumAt(p, z) * w(p)))])),
      sampleTable(
        `The published points (Hebbeker and Timmermans, vertical, 1σ errors) and ours straight up, in the same units`,
        'Momentum (GeV/c)',
        ['published ± error', 'ours', 'ours / published'],
        HEBBEKER_TIMMERMANS.map((d) => [d.p, `${fmt(d.flux * w(d.p))} ± ${flat ? sig(d.error * w(d.p), 2) : sci(d.error, 2)}`, fmt(spectrumAt(d.p, 0) * w(d.p)), sig(spectrumAt(d.p, 0) / d.flux, 3)]),
      ),
      h('p', { class: 'note' }, `Reyna's stated upper limit is 2000/cosθ GeV/c: ${sig(limits[0]!, 4)} straight up, ${sig(limits[1]!, 4)} at 45° and ${sig(limits[2]!, 4)} at 60°. The curves are dashed beyond it.`),
    );
  };
  const dataHost = h('div', { class: 'data-host' }, dataDetails('The numbers behind this chart', dataFor(false)));
  const modeNote = h('p', { class: 'note' }, `Axes: logarithmic in both directions. Units: ${unit}.`);

  const buttons = [false, true].map((flat) => h('button', {
    type: 'button',
    class: 'seg-btn',
    'aria-pressed': String(!flat),
    onclick: () => {
      for (const [i, b] of buttons.entries()) b.setAttribute('aria-pressed', String((i === 1) === flat));
      chart.update(specFor(flat));
      c.setAttribute('aria-label', altFor(flat));
      dataHost.replaceChildren(dataDetails('The numbers behind this chart', dataFor(flat)));
      modeNote.textContent = flat
        ? `Axes: logarithmic momentum, linear intensity × p^2.7. Units: ${flatUnit}.`
        : `Axes: logarithmic in both directions. Units: ${unit}.`;
    },
  }, flat ? 'Flattened: intensity × p^2.7 (log momentum, linear scale)' : 'Intensity (log-log)'));
  const chart = (() => {
    const fig = figure({
      id: 'fig-spectrum',
      title: 'How many muons, at each momentum',
      alt: altFor(false),
      canvases: [c],
      legend: legend([
        { name: 'straight up', color: RAMP[0] },
        { name: '45° from vertical', color: RAMP[1] },
        { name: '60° from vertical', color: RAMP[2] },
        { name: 'published, straight up (1σ)', color: REFERENCE, marker: 'ring' },
      ]),
      caption: [
        h('p', null,
          `Sea-level muon intensity per unit momentum: D. Reyna's fit (hep-ph/0604145), the same function the game draws its muons from, stated for momenta from ${REYNA_RANGE.minGeV} GeV/c up to ${REYNA_RANGE.maxGeVTimesCos}/cosθ GeV/c; each curve is dashed beyond its own limit (${sig(limits[0]!, 4)}, ${sig(limits[1]!, 4)} and ${sig(limits[2]!, 4)} GeV/c). Rings with bars are the vertical points of Hebbeker and Timmermans (hep-ph/0102042) at 10, 100 and 1000 GeV/c, with their 1σ errors; our curve passes 7 to 25 % above them (Validation page). `,
          `Between 10 and 1000 GeV/c the intensity falls by a factor of ${sci(verticalSpectrum(10) / verticalSpectrum(1000), 2)}. `,
          `Integrated from ${MIN_MOMENTUM_GEV} GeV/c up, straight up, it is ${sig(integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 600), 3)} muons per m² per second per steradian. The game counts only above ${MIN_MOMENTUM_GEV} GeV/c, the left edge of the chart. `,
          'The fall is so steep that the curves lie on top of each other at high momentum, and the published error bars are too small to see on a log-log scale; the flattened view multiplies by p^2.7 (with a linear vertical axis) to show the differences and the bars.'),
        modeNote,
      ],
      data: dataHost,
    });
    mount('spectrum-fig').replaceChildren(
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Vertical axis of the spectrum chart' }, ...buttons),
      fig,
    );
    return new Chart(c, specFor(false));
  })();
}

/* ------------------------------------------------------------------------------------------ */
/* 2. The zenith angle                                                                          */
/* ------------------------------------------------------------------------------------------ */

function zenithFigure(): void {
  // drawn in this order: the thick curve of all the muons above 1 GeV/c underneath, the thin ones over it
  const series: DomeSeries[] = [
    { name: 'all above 1 GeV/c', color: ACCENT, width: 4, points: angularShapeAll() },
    {
      name: 'cos²θ',
      color: REFERENCE,
      width: 1.5,
      dash: [2, 4],
      points: Array.from({ length: 86 }, (_, t) => [t, Math.cos(rad(t)) ** 2] as XY),
    },
    { name: '3 GeV/c', color: RAMP[0], points: angularShape(3) },
    { name: '10 GeV/c', color: RAMP[1], points: angularShape(10) },
    { name: '100 GeV/c', color: RAMP[2], points: angularShape(100) },
  ];
  const c = canvas();
  const n3 = cosineExponent(3, 60);
  const n10 = cosineExponent(10, 60);
  const n100 = cosineExponent(100, 60);
  const byName = (n: string): DomeSeries => series.find((s) => s.name === n)!;
  const rel60 = ['3 GeV/c', '10 GeV/c', '100 GeV/c', 'all above 1 GeV/c'].map((n) => at(byName(n).points, 60));
  const aboveLimit = integralIntensity(REYNA_RANGE.maxGeVTimesCos, 1, 0, 300) / integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 300);
  const cornerDeg = (Math.atan(1.25 * Math.SQRT2) * 180) / Math.PI;
  const fig = figure({
    id: 'fig-zenith',
    title: 'Incident muon intensity by angle from straight up',
    alt: `Half-circle chart of the incident muon intensity by angle from straight up, relative to straight up, drawn to ${DOME_LIMIT_DEG} degrees. Muons of 3 GeV/c fall to ${rel60[0]!.toFixed(2)} at 60 degrees, 10 GeV/c to ${rel60[1]!.toFixed(2)}, and 100 GeV/c stays near ${rel60[2]!.toFixed(2)}. All muons above 1 GeV/c fall to ${rel60[3]!.toFixed(2)}, close to the cosine-squared curve. This is the intensity of the sky, not the counts of a telescope.`,
    canvases: [c],
    legend: legend([
      { name: '3 GeV/c', color: RAMP[0] },
      { name: '10 GeV/c', color: RAMP[1] },
      { name: '100 GeV/c', color: RAMP[2] },
      { name: 'all above 1 GeV/c, incident', color: ACCENT },
      { name: 'cos²θ', color: REFERENCE, dash: true },
    ]),
    caption: [
      h('p', null,
        'The incident muon intensity per unit area across the direction and per unit solid angle, as a fraction of straight up (the radius). It is the sky, not the counts of a telescope: a telescope also weights each direction by the area it presents, and the game’s telescopes accept directions out to ',
        `${sig(cornerDeg, 3)}° from their axis at the corners of the planes (arctan of 1.25 × √2). The center of the half circle is only where the curves meet. `,
        `Slow muons come mostly from overhead: near 3 GeV/c the intensity goes as cosⁿθ with n = ${sig(n3, 3)}, the textbook cos²θ. At 10 GeV/c n = ${sig(n10, 2)}, and at 100 GeV/c n = ${sig(n100, 1)}: those muons come almost as often from 60° as from overhead. `,
        'A muon from a slanting direction has crossed more air, and in that air the slow ones decay or stop while the fast ones do not. Over every muon above 1 GeV/c, the mix is close to cos²θ.'),
      h('p', { class: 'note' },
        `Limits of the curves: they end at ${DOME_LIMIT_DEG}°, and the band from there to the 90° horizon is not drawn. Reyna’s fit is stated for momenta from 1 GeV/c up to 2000/cosθ GeV/c; the surface data behind it are at 0°, 30°, 60°, 75°, 80° and 89° only (his table 1), so the angles between are interpolated by his cos³θ scaling, and the data are sparse at steep angles. The all-muons curve sums to 10⁶ GeV/c, above his limit; the share of the straight-up intensity above 2000 GeV/c is ${sci(aboveLimit, 2)}.`),
    ],
    data: dataDetails('The numbers behind this chart', sampleTable(
      'Incident intensity relative to straight up, by angle from vertical',
      'Angle (degrees)',
      series.map((s) => s.name),
      [0, 15, 30, 45, 60, 75, 85].map((t) => [t, ...series.map((s) => at(s.points, t).toFixed(3))]),
    )),
  });
  mount('zenith-fig').replaceChildren(fig);
  new DomeChart(c, { series, rMax: 1.1 });
}

/* ------------------------------------------------------------------------------------------ */
/* 3. Rock                                                                                      */
/* ------------------------------------------------------------------------------------------ */

function rockFigure(): void {
  const zeniths = [0, 45, 60];
  const colors = [RAMP[0], RAMP[1], RAMP[2]];
  const curves = zeniths.map((z) => survivalCurve(z, 120, 0, 250));
  const floor = 10 ** Math.floor(Math.log10(Math.min(...curves.map((cv) => cv[cv.length - 1]![1]))));
  const queen = queenOverhead();
  const queenSurvival = survivalAt(0, queen);
  const metres = [1, 10, 100, 1000];
  const c = canvas();
  const sample = [500, 1000, 2200, 5000, 10000, 22000, 50000, 100000, 220000, 600000];
  const fig = figure({
    id: 'fig-rock',
    title: 'How much gets through rock',
    alt: `Log-log chart of the fraction of muons above 1 GeV/c that survive a thickness of rock, from 250 to 600,000 grams per square centimeter, for three directions. The fraction is 1 up to about 500 and then falls steeply. Behind the rock straight above the Queen's Chamber of the game's pyramid, ${(queenSurvival * 100).toFixed(1)} percent of vertical muons survive.`,
    canvases: [c],
    legend: legend([
      { name: 'straight up', color: RAMP[0] },
      { name: 'along 45°', color: RAMP[1] },
      { name: 'along 60°', color: RAMP[2] },
    ]),
    caption: [
      h('p', null,
        'Of the muons above 1 GeV/c, the fraction that cross a given thickness of rock along their path (opacity, in g/cm², the density times the length); the second row of labels gives the same thickness in meters of limestone at 2.2 g/cm³. ',
        `A muon crosses rock only if it has the energy: ${sig(MIN_DETECTABLE_OPACITY, 3)} g/cm² (${sig(limestoneMetres(MIN_DETECTABLE_OPACITY), 2)} m of limestone) stops none of the muons the telescope counts, so the curve is flat there. `,
        `Straight up through the ${sig(queen, 3)} g/cm² above the Queen's Chamber pad of the game's pyramid (${sig(limestoneMetres(queen), 3)} m of limestone-equivalent), ${sig(queenSurvival * 100, 2)} % survive. `,
        'The 2017 paper says that only about 1 % of muons reach its detectors; that figure averages over all the directions the films see (Validation page). Slanting directions let more through at the same opacity because the muons there are more energetic (previous chart).'),
    ],
    data: dataDetails('The numbers behind this chart', sampleTable(
      'Fraction of muons above 1 GeV/c that survive, by opacity along the path',
      'Opacity (g/cm²)',
      ['straight up', '45°', '60°', 'limestone (m)'],
      sample.map((x) => [x, ...zeniths.map((z) => sci(survivalAt(z, x), 3)), sig(limestoneMetres(x), 3)]),
    )),
  });
  mount('rock-fig').replaceChildren(fig);
  new Chart(c, {
    x: { min: 250, max: 6e5, log: true, title: 'Rock along the path, g/cm²' },
    y: { min: floor, max: 1, log: true, title: 'Fraction of muons that survive' },
    extraX: { title: 'meters of limestone', ticks: metres.map((m) => ({ value: opacityOfLimestone(m), label: `${m} m` })) },
    series: [
      { type: 'region', from: 250, to: MIN_DETECTABLE_OPACITY, label: 'all get through' },
      { type: 'rule', axis: 'x', value: queen, label: "Queen's Chamber, straight up", side: 'left' },
      ...zeniths.map((z, i) => ({
        type: 'line' as const,
        name: z === 0 ? 'straight up' : `along ${z}°`,
        color: colors[i]!,
        points: curves[i]!,
        label: z === 0 ? 'straight up' : `${z}°`,
      })),
    ],
    aspect: 2,
    minHeight: 300,
    rightMargin: 78,
    hover: 'x',
    readoutX: (v) => `${sig(v, 3)} g/cm² (${sig(limestoneMetres(v), 3)} m of limestone)`,
    readoutY: (v) => `${sig(v * 100, 3)} %`,
  });
}

/* ------------------------------------------------------------------------------------------ */
/* 4. Altitude                                                                                  */
/* ------------------------------------------------------------------------------------------ */

function altitudeFigure(): void {
  const momenta = [3, 10, 100];
  const colors = [RAMP[0], RAMP[1], RAMP[2]];
  const curves = momenta.map((p) => altitudeFactorCurve(p, 3000, 31));
  const all = altitudeFactorAll(3000, 16);
  const top = Math.max(...curves.map((cv) => cv[cv.length - 1]![1]), all[all.length - 1]![1]);
  const yMax = Math.ceil(top * 10) / 10;
  const shiftTenHpa = -equivalentAltitudeShiftM(10, 1539);
  const c = canvas();
  const heights = [0, 500, 1000, 1539, 2000, 3000];
  const fig = figure({
    id: 'fig-altitude',
    title: 'Higher up, more muons',
    alt: `Chart of the muon intensity relative to sea level against altitude from 0 to 3000 meters, for 3, 10 and 100 GeV/c muons and for all muons above 1 GeV/c, all of them straight up. Slow muons gain most: at 1539 meters the factor is ${sig(altitudeFactorAllAt(1539), 3)} for all muons above 1 GeV/c, and ${sig(Math.exp(1539 / (4900 + 750 * 100)), 3)} for 100 GeV/c. Dashed parts are outside the range the formula was stated for: Hebbeker and Timmermans give it for the vertical flux of muons above about 10 GeV/c and below about 1000 meters.`,
    canvases: [c],
    legend: legend([
      { name: '3 GeV/c', color: RAMP[0] },
      { name: '10 GeV/c', color: RAMP[1] },
      { name: '100 GeV/c', color: RAMP[2] },
      { name: 'all above 1 GeV/c', color: ACCENT },
    ]),
    caption: [
      h('p', null,
        'The intensity relative to sea level, e', h('sup', null, 'h/L'), ', with L = 4900 m + 750 m × p/GeV (Hebbeker and Timmermans, hep-ph/0102042). Less air overhead means more muons, and more so for slow ones. ',
        'They give the law for the vertical flux of muons above about 10 GeV/c and below about 1000 m. The game applies it at every zenith angle; dashed lines and the shaded band are where these curves go beyond that range, which is most of what a telescope counts. All the curves here are straight up, including the one for all muons above 1 GeV/c. ',
        `The game also uses it for the weather: a pressure rise of 10 hPa at the observatory (1539 m) is treated as going down ${sig(shiftTenHpa, 3)} m, with the 8400 m scale height of the atmosphere.`),
    ],
    data: dataDetails('The numbers behind this chart', sampleTable(
      'Muon intensity relative to sea level, by altitude',
      'Altitude (m)',
      [...momenta.map((p) => `${p} GeV/c`), 'all above 1 GeV/c'],
      heights.map((hm) => [hm, ...momenta.map((p) => Math.exp(hm / (4900 + 750 * p)).toFixed(3)), altitudeFactorAllAt(hm).toFixed(3)]),
    )),
  });
  mount('altitude-fig').replaceChildren(fig);
  new Chart(c, {
    x: { min: 0, max: 3000, title: 'Altitude above sea level (m)' },
    y: { min: 1, max: yMax, title: 'Intensity relative to sea level' },
    series: [
      { type: 'region', from: 1000, to: 3000, label: 'beyond the stated 1000 m' },
      { type: 'rule', axis: 'x', value: 60, label: 'pyramid, 60 m', side: 'right', at: 'top' },
      { type: 'rule', axis: 'x', value: 1539, label: 'observatory, 1539 m', side: 'right', at: 'top' },
      ...momenta.map((p, i) => ({
        type: 'line' as const,
        name: `${p} GeV/c`,
        color: colors[i]!,
        points: curves[i]!,
        label: `${p} GeV/c`,
        extrapolated: (x: number) => p < 10 || x > 1000,
      })),
      { type: 'line', name: 'all above 1 GeV/c', color: ACCENT, width: 3, points: all, label: 'all > 1 GeV/c', extrapolated: () => true },
    ],
    aspect: 2.1,
    minHeight: 260,
    rightMargin: 84,
    hover: 'x',
    readoutX: (v) => `${Math.round(v)} m`,
    readoutY: (v) => `× ${sig(v, 3)}`,
  });
}

/* ------------------------------------------------------------------------------------------ */
/* 5. The observatory                                                                           */
/* ------------------------------------------------------------------------------------------ */

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const longDate = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]!} ${d.getUTCFullYear()}`;
};

type TableDay = ObservatoryDay | { date: string; missing: true };

function observatoryFigures(days: readonly ObservatoryDay[]): void {
  const meta = observatoryMeta();
  const first = Date.parse(`${meta.first}T00:00:00Z`);
  const lastDay = days[days.length - 1]!.day;
  const gaps = missingDates(days);
  const gapDays = gaps.map((g) => Math.round((Date.parse(`${g}T00:00:00Z`) - first) / 86_400_000));
  const monthStarts: { value: number; label: string }[] = [];
  for (let m = 5; m <= 10; m++) {
    const value = Math.round((Date.UTC(2026, m, 1) - first) / 86_400_000);
    if (value > 0 && value < lastDay) monthStarts.push({ value, label: MONTHS[m]! });
  }
  const dateOf = (day: number): string => new Date(first + Math.round(day) * 86_400_000).toISOString().slice(0, 10);
  const fmtDay = (v: number): string => monthStarts.find((t) => t.value === v)?.label ?? '';

  const used = days.filter((d) => d.used);
  const yLo = Math.floor((Math.min(...days.map((d) => d.rateCps)) - 0.0005) * 1000) / 1000;
  const yHi = Math.ceil((Math.max(...days.map((d) => d.rateCps)) + 0.0005) * 1000) / 1000;
  const pLo = Math.floor(Math.min(...days.map((d) => d.pressureHpa)) / 5) * 5 - 2;
  const pHi = Math.ceil(Math.max(...days.map((d) => d.pressureHpa)) / 5) * 5 + 2;

  const rateCanvas = canvas();
  const pressureCanvas = canvas();
  const fitted = fitObservatory(days);
  const dayLabel = (d: ObservatoryDay): string => (d.used ? '' : d.settling ? ' (settling week, not in the fit)' : ' (low coverage, not in the fit)');
  const over = days.filter((d) => d.coverage > 1);
  const maxCoverage = Math.max(...days.map((d) => d.coverage));
  const gapNote = gaps.length
    ? `${gaps.map(longDate).join(' and ')} ${gaps.length > 1 ? 'have' : 'has'} no record in either series: the lines are broken there. The game’s weather replay indexes the records, so it steps over the gap too.`
    : '';
  const gapRules = gaps.map((g, i) => ({ type: 'rule' as const, axis: 'x' as const, value: gapDays[i]!, label: `no record: ${longDate(g).slice(0, -5)}`, side: 'right' as const, at: 'top' as const }));

  // the table: every record, with the missing dates in their places
  const tableRows: TableDay[] = [...days];
  for (const g of gaps) {
    const at = tableRows.findIndex((d) => d.date > g);
    tableRows.splice(at < 0 ? tableRows.length : at, 0, { date: g, missing: true });
  }
  const real = (d: TableDay): d is ObservatoryDay => !('missing' in d);

  const recordFig = figure({
    id: 'fig-record',
    title: 'Daily overflow rate and station pressure, 20 May to 26 November 2026',
    alt: `Two stacked charts of the same ${days.length} daily records over ${days.length + gaps.length} UTC dates; ${gaps.map(longDate).join(' and ')} has no record, and the lines are broken there. Top: the daily rate of the observatory's overflow channel, about 0.07 counts per second, wandering by a few percent. Bottom: the daily mean station pressure, between ${sig(Math.min(...days.map((d) => d.pressureHpa)), 4)} and ${sig(Math.max(...days.map((d) => d.pressureHpa)), 4)} hectopascals. The rate tends to be low when the pressure is high.`,
    canvases: [rateCanvas, pressureCanvas],
    legend: legend([
      { name: 'overflow rate (counts per second, 1σ bars)', color: ACCENT, marker: 'dot' },
      { name: 'days left out of the fit', color: ACCENT, marker: 'ring' },
      { name: 'station pressure (hPa)', color: RAMP[2] },
    ]),
    caption: [
      h('p', null,
        `${days.length} daily records, over ${days.length + gaps.length} UTC dates, from the ${CREDIT} (${meta.altitudeM} m above sea level, northern Nevada). ${gapNote} `,
        `Hollow rings mark ${days.length - used.length} days left out of the fit: the settling flag (20 to 29 May inclusive, which includes days before the 22 May accumulator reset), and days where the counter’s accumulation time was under 90 % of the UTC day. `,
        'Two charts, one time axis: the rate dips when the pressure is high.'),
    ],
    data: dataDetails('All the records, as a table', dataTable(
      `Daily mean station pressure and overflow rate. Accumulation is the counter's accumulation time per UTC day as a share of the day, not a calibrated live fraction: ${over.length} of the ${days.length} values exceed 1, up to ${maxCoverage}.`,
      [
        { header: 'Date (UTC)', cell: (d: TableDay) => d.date },
        { header: 'Pressure (hPa)', numeric: true, cell: (d) => (real(d) ? d.pressureHpa.toFixed(2) : '—') },
        { header: 'Rate (counts/s)', numeric: true, cell: (d) => (real(d) ? d.rateCps.toFixed(5) : '—') },
        { header: '1σ (counts/s)', numeric: true, cell: (d) => (real(d) ? d.errCps.toFixed(5) : '—') },
        { header: 'Accumulation (share of the UTC day)', numeric: true, cell: (d) => (real(d) ? `${(d.coverage * 100).toFixed(1)} %` : '—') },
        { header: 'In the fit', cell: (d) => (!real(d) ? 'no record' : d.used ? 'yes' : d.settling ? 'no, settling flag' : 'no, accumulation under 90 %') },
      ],
      tableRows,
    )),
  });
  mount('record-fig').replaceChildren(recordFig);

  const xAxis = { min: 0, max: lastDay, title: 'Date, 2026 (UTC)', ticks: monthStarts.map((t) => t.value), format: fmtDay };
  new Chart(rateCanvas, {
    x: { ...xAxis, title: '' },
    y: { min: yLo, max: yHi, title: 'Rate (counts/s)', format: (v) => v.toFixed(3) },
    hideXLabels: true,
    series: [
      ...gapRules,
      { type: 'line', name: 'rate (counts/s)', color: withAlpha(ACCENT, 0.7), width: 1.25, breakGap: 1.5, points: days.map((d) => [d.day, d.rateCps] as XY) },
      {
        type: 'points', name: 'in the fit', color: ACCENT, radius: 2.5,
        points: days.filter((d) => d.used).map((d) => [d.day, d.rateCps] as XY),
        errors: days.filter((d) => d.used).map((d) => d.errCps),
      },
      { type: 'points', name: 'left out', color: ACCENT, hollow: true, radius: 3.5, points: days.filter((d) => !d.used).map((d) => [d.day, d.rateCps] as XY) },
    ],
    aspect: 4.2,
    minHeight: 170,
    hover: 'x',
    readoutX: (v) => dateOf(v),
    readoutY: (v) => `${v.toFixed(5)} counts/s`,
  });
  new Chart(pressureCanvas, {
    x: xAxis,
    y: { min: pLo, max: pHi, title: 'Pressure (hPa)', format: (v) => String(v) },
    series: [
      ...gapRules,
      { type: 'line', name: 'pressure (hPa)', color: RAMP[2], width: 2, breakGap: 1.5, points: days.map((d) => [d.day, d.pressureHpa] as XY) },
    ],
    aspect: 4.2,
    minHeight: 190,
    hover: 'x',
    readoutX: (v) => dateOf(v),
    readoutY: (v) => `${v.toFixed(1)} hPa`,
  });

  // the scatter and the fit
  const f = fitted.fit;
  const xMin = pLo;
  const xMax = pHi;
  const meanP = fitted.meanPressureHpa;
  const anchor = lineAt(f, meanP).y;
  // the orange band is the formal 1σ error of the fitted line (counting errors only, not scaled), sampled across the pressure range
  const grid = linSpace(xMin, xMax, 41);
  const bandPoints = grid.map((x) => {
    const { y, error } = lineAt(f, x);
    return [x, y - error, y + error] as const;
  });
  // the ivory band lies between two muon-only estimates, drawn through the common anchor at the mean pressure
  const gameModel = skyBarometricCoefficient();
  const simulation = OBSERVATORY_MUON_SIMULATION.coefficient;
  const slopeLine = (coefficient: number, x: number): number => anchor * (1 + (coefficient / 100) * (x - meanP));
  const wedge = [xMin, meanP, xMax].map((x) => {
    const a = slopeLine(gameModel, x);
    const b = slopeLine(simulation, x);
    return [x, Math.min(a, b), Math.max(a, b)] as const;
  });
  const scatterCanvas = canvas();
  const tablePressures = [835, 840, 845, meanP, 855, 860];
  const scatterFig = figure({
    id: 'fig-scatter',
    title: 'Rate against pressure, with the weighted fit',
    alt: `Scatter of the daily overflow rate against the daily station pressure for ${days.length} days, with a straight line fitted to ${fitted.days} of them. The line slopes down by ${minus(fitted.coefficient, 3)} percent per hectopascal and passes through ${anchor.toFixed(5)} counts per second at the mean pressure of ${meanP.toFixed(1)} hectopascals, where its formal one-sigma error is ${lineAt(f, meanP).error.toFixed(5)}. A grey band lies between two muon-only estimates, ${gameModel.toFixed(3)} percent per hectopascal for the game's model and ${simulation} for the observatory's own simulation, drawn through the same point; they are different observables. The fitted line is steeper than both.`,
    canvases: [scatterCanvas],
    legend: legend([
      { name: 'days in the fit (1σ bars)', color: RAMP[1], marker: 'dot' },
      { name: 'days left out', color: RAMP[1], marker: 'ring' },
      { name: 'weighted fit, ±1σ formal (counting errors only)', color: ACCENT },
      { name: `between two muon-only estimates (different observables): the game’s model ${minus(gameModel, 3)} and the observatory’s simulation ${minus(simulation, 3)} % per hPa`, color: REFERENCE, marker: 'area' },
    ]),
    caption: [
      h('p', null,
        'Each dot is a day. The orange line is the weighted least-squares fit (weights 1/σ² from counting statistics) and the shaded orange band is its formal 1σ error, from the counting errors alone and not scaled by √(χ²/dof); it is narrowest at the mean pressure, where the line is best known. ',
        'The ivory band lies between two muon-only estimates, drawn through the same rate at the mean pressure, where the three lines meet: the game’s model of the incident muon intensity, which reads a pressure change as a change of altitude (an assumed scale height of 8400 m) and applies the altitude law, and the observatory’s own simulation of its shielded crystal’s rate. Both are estimates, not measurements.'),
    ],
    data: dataDetails('The plotted lines, as a table', dataTable(
      'The fitted line with its formal 1σ error, and the two muon-only estimates drawn through the common point, in counts per second',
      [
        { header: 'Pressure (hPa)', cell: (x: number) => (x === meanP ? `${x.toFixed(1)} (mean)` : x.toFixed(1)) },
        { header: 'Fitted line ± formal 1σ', numeric: true, cell: (x) => `${lineAt(f, x).y.toFixed(5)} ± ${lineAt(f, x).error.toFixed(5)}` },
        { header: `Game’s model (${minus(gameModel, 3)} %/hPa)`, numeric: true, cell: (x) => slopeLine(gameModel, x).toFixed(5) },
        { header: `Observatory’s simulation (${minus(simulation, 3)} %/hPa)`, numeric: true, cell: (x) => slopeLine(simulation, x).toFixed(5) },
      ],
      tablePressures,
    )),
  });
  mount('scatter-fig').replaceChildren(scatterFig);
  new Chart(scatterCanvas, {
    x: { min: xMin, max: xMax, title: 'Station pressure (hPa)' },
    y: { min: yLo, max: yHi, title: 'Rate (counts/s)', format: (v) => v.toFixed(3) },
    series: [
      { type: 'band', name: 'muon-only estimates', color: REFERENCE, points: wedge },
      { type: 'band', name: 'fit error', color: ACCENT, points: bandPoints },
      { type: 'line', name: 'fit', color: ACCENT, width: 2, points: [xMin, xMax].map((x) => [x, lineAt(f, x).y] as XY) },
      {
        type: 'points', name: 'left out', color: RAMP[1], hollow: true, radius: 4,
        points: days.filter((d) => !d.used).map((d) => [d.pressureHpa, d.rateCps] as XY),
        describe: (i) => {
          const d = days.filter((x) => !x.used)[i]!;
          return [d.date + dayLabel(d), `${d.pressureHpa.toFixed(1)} hPa`, `${d.rateCps.toFixed(5)} ± ${d.errCps.toFixed(5)} counts/s`];
        },
      },
      {
        type: 'points', name: 'in the fit', color: RAMP[1], radius: 3,
        points: used.map((d) => [d.pressureHpa, d.rateCps] as XY),
        errors: used.map((d) => d.errCps),
        describe: (i) => {
          const d = used[i]!;
          return [d.date, `${d.pressureHpa.toFixed(1)} hPa`, `${d.rateCps.toFixed(5)} ± ${d.errCps.toFixed(5)} counts/s`];
        },
      },
    ],
    aspect: 2,
    minHeight: 300,
    hover: 'nearest',
  });
}

function fitReport(): void {
  const days = observatoryDays();
  const f = fitObservatory(days);
  const repro = fitObservatory(days, CASCADE_EXCLUDED);
  const [pLow, pHigh] = f.pressureRangeHpa;
  const model = skyBarometricCoefficient(observatoryMeta().altitudeM);
  const sim = OBSERVATORY_MUON_SIMULATION;
  const anomalies = pressureAnomalies();
  const sd = Math.sqrt(anomalies.reduce((s, a) => s + a * a, 0) / anomalies.length);
  const settling = days.filter((d) => d.settling);
  const tiles = h('dl', { class: 'stats' },
    stat('Slope of the rate against pressure (this page)', `${minus(f.coefficient, 3)} %/hPa`, `± ${sig(f.errorScaled, 2)}: the counting error (formal ± ${sig(f.errorFormal, 2)}) times √(χ²/dof) = ${sig(Math.sqrt(f.chi2PerDof), 3)}; ${f.days} days; both errors treat the days as independent`),
    stat('The observatory’s published fit', `${minus(PUBLISHED_FIT.coefficient, 3)} %/hPa`, `± ${PUBLISHED_FIT.error}, ${PUBLISHED_FIT.days} days; leaving five days out of this page’s selection gives ${minus(repro.coefficient, 4)} ± ${sig(repro.errorScaled, 3)} on ${repro.days} days`),
    stat('Muon-only estimates (different observables)', `${minus(model, 3)} and ${minus(sim.coefficient, 3)} %/hPa`, `the game’s model of the incident muon intensity above 1 GeV/c (the altitude law, scale height ${MODEL_SCALE_HEIGHT_M} m assumed) and the observatory’s simulation of its shielded crystal’s rate (± ${sim.error}, its Monte Carlo error)`),
    stat('Days in the fit', `${f.days} of ${days.length}`, `pressure ${sig(pLow, 4)} to ${sig(pHigh, 4)} hPa; χ²/dof ${sig(f.chi2PerDof, 3)}; weighted r = ${signed(f.fit.correlation, 2).replace('+', '')}`),
  );
  mount('fit-stats').replaceChildren(tiles);

  const text = h('div', null,
    h('p', null,
      h('strong', null, `Ours: ${minus(f.coefficient, 3)} ± ${sig(f.errorScaled, 2)} % per hPa, a reproduction of the observatory’s fit with a different selection.`),
      ` The published fit of the same data is ${minus(PUBLISHED_FIT.coefficient, 3)} ± ${PUBLISHED_FIT.error} on ${PUBLISHED_FIT.days} days; the two differ by ${signed(f.differenceFromPublished, 3)} % per hPa. `,
      `Selection here: the days after the settling flag (it marks ${longDate(settling[0]!.date).slice(0, -5)} to ${longDate(settling[settling.length - 1]!.date).slice(0, -5)} inclusive, which includes days before the 22 May accumulator reset) with an accumulation time of at least 90 % of the UTC day: ${f.days} days. `,
      `The published fit also requires 1200 pressure samples in the day, and the file the game ships has no sample counts. The snapshot published with the Cascade build gives five of these days with fewer (${CASCADE_EXCLUDED.map(longDate).map((d) => d.slice(0, -5)).join(', ')}: 685, 1009, 1079, 1198 and 1066 samples); leaving them out gives ${minus(repro.coefficient, 4)} ± ${sig(repro.errorScaled, 3)} on ${repro.days} days, the published value. `,
      `One difference of method: this page takes the fitted rate at the mean pressure, in the denominator of the percentage, as fixed, where the published fit propagates its uncertainty and covariance and floors its error multiplier at one. The formal errors agree to the digits given (${sig(repro.errorFormal, 3)} here, ${PUBLISHED_FIT.errorFormal} published).`),
    h('p', null,
      `There are two kinds of error here. ± ${sig(f.errorFormal, 2)} is the counting error alone (Poisson, weights 1/σ²). ± ${sig(f.errorScaled, 2)} is that times √(χ²/dof) = ${sig(Math.sqrt(f.chi2PerDof), 3)}, because the days scatter about the line more than counting statistics say. Both treat the days as independent. They are not: the standardized residuals of one day and the next correlate by ${signed(f.residualLagOne, 2)} (over ${f.residualPairs} pairs of consecutive days), and a positive correlation between neighbors generally makes the true error larger than one that assumes independence. `,
      `The observatory's notes name atmospheric temperature and the solar cycle as other things that move the rate, and a record of 190 days cannot separate them from pressure. The earlier documented value of ${minus(PUBLISHED_FIT.documented, 2)} differs from this slope by ${signed(f.differenceFromDocumented, 2)} % per hPa.`),
    h('div', { class: 'callout' },
      h('p', null, h('strong', null, 'This is not a muon barometric coefficient.')),
      h('p', null,
        `The observatory's counter is a 14 mm cube (2.744 cm³) of CsI(Tl) in a lead castle, a size the observatory's operator confirmed, and its overflow channel counts any deposit above about 2.78 MeV. That is not a muon count: it takes muons and other particles alike, and the observatory's own notes suggest a substantial part is not muons. `,
        `The slope above, ${minus(f.coefficient, 2)} % per hPa, is steeper than both muon-only estimates, which are different observables: the game's ${minus(model, 3)} (the incident muon intensity above 1 GeV/c from the whole sky) and the observatory's ${minus(sim.coefficient, 3)} ± ${sim.error} (the rate of its shielded crystal; the ± is its Monte Carlo error). The slopes differ by ${signed(f.coefficient - model, 2)} and ${signed(f.coefficient - sim.coefficient, 2)} % per hPa, and no significance is attached to those differences. That is consistent with an overflow channel that also counts deposits that are not muons. It is not a measurement of the muon coefficient.`),
      h('p', null,
        h('strong', null, 'What the game uses: '),
        `only the pressure column of this record, as its weather, replayed as anomalies about the mean (one standard deviation ${sig(sd, 2)} hPa). It does not use the counts. In the game's model the muon rate at this altitude changes by ${minus(model, 2)} % per hPa, ${sig(model / f.coefficient, 2)} times what this counter shows.`),
    ),
  );
  mount('fit-text').replaceChildren(text);

  const meta = observatoryMeta();
  mount('observatory-source').textContent = `Daily aggregates of the ${CREDIT}, Great Basin, northern Nevada, ${meta.altitudeM} m above sea level, ${meta.first} to ${meta.last}.`;
}

/* ------------------------------------------------------------------------------------------ */

function main(): void {
  requestAnimationFrame(() => setTimeout(() => {
    spectrumFigure();
    zenithFigure();
    rockFigure();
    altitudeFigure();
    const days = observatoryDays();
    observatoryFigures(days);
    fitReport();
    // the Monte Carlo takes a few tenths of a second: let the charts show first
    setTimeout(crystalSection, 0);
  }, 0));
}

main();
