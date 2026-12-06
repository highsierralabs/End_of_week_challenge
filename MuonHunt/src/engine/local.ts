// The exposure engine on the calling thread (plan T02; the Engine contract). The worker runs this
// same engine; tests use it directly.
//
// Counting is seeded and drawn day by day: the muons of one detector on one day come from their
// own stream, keyed by the seed, the detector (id, place, aim and size) and the day number. So
// the counts do not depend on how an exposure is split into calls or watched.
//
// `day` is the number of days simulated since the last configure or reset. `detectorDays` is the
// exposure spent since then, summed over detectors: removing or moving a detector does not give
// it back. `muons` is what the detectors now placed have counted.
import { detectorGeometry, expectation, type DetectorGeometry, type Expectation } from '../analysis/expectation';
import { hypothesisTest, type DetectorData } from '../analysis/hypothesis';
import { findPeaks } from '../analysis/peaks';
import { reconstruct } from '../analysis/reconstruct';
import { significanceMap } from '../analysis/significance';
import {
  DAY_S,
  type DetectorImage, type Engine, type EngineConfig, type ExposeOptions, type ExposureState, type Peak, type Placement,
} from '../contracts';
import {
  createFluxTable, createRng, equivalentAltitudeShiftM, hashSeed, poisson, pressureAnomalies,
  type FluxTable,
} from '../physics';

/** Fewer counts than this in a bin say too little to quote a thickness. */
const MIN_COUNTS_FOR_THICKNESS = 10;
/** Time between progress reports of a watched exposure, ms (at most 20 a second). */
const PROGRESS_MS = 50;
/** Days simulated between chances to stop, in an exposure that is not watched. */
const DAYS_PER_SLICE = 100;

interface Station {
  key: string;
  placement: Placement;
  geom: DetectorGeometry;
  reference: Expectation;
  truth: Expectation;
  seed: number;
  days: number;
  total: number;
  counts: Float64Array;
  /** expected for the known structure, with the weather of the days counted */
  corrected: Float64Array;
  /** the same without the weather */
  plain: Float64Array;
  /** the altitude shift (m) that each day counted put on the rates, in order */
  shifts: number[];
}

interface Experiment {
  config: EngineConfig;
  table: FluxTable;
  anomalies: number[];
  startOffset: number;
}

const stationKey = (p: Placement): string => JSON.stringify([p.id, ...p.position, p.azimuthDeg, p.tiltDeg, p.size]);

export function createLocalEngine(): Engine {
  let experiment: Experiment | null = null;
  let stations: Station[] = [];
  let day = 0;
  let detectorDays = 0;
  let barometer = true;
  let running: (() => void) | null = null;
  let disposed = false;
  const tables = new Map<number, FluxTable>();

  function current(): Experiment {
    if (disposed) throw new Error('engine disposed');
    if (!experiment) throw new Error('engine not configured');
    return experiment;
  }

  function anomalyOn(x: Experiment, d: number): number {
    return x.config.weather ? x.anomalies[(x.startOffset + d) % x.anomalies.length]! : 0;
  }

  function newStation(x: Experiment, placement: Placement): Station {
    const geom = detectorGeometry(placement);
    const known = x.config.site.known;
    const reference = expectation(geom, known, x.table);
    const truth = x.config.secrets.length ? expectation(geom, [...known, ...x.config.secrets], x.table) : reference;
    const bins = geom.bins * geom.bins;
    const key = stationKey(placement);
    return {
      key, placement, geom, reference, truth,
      seed: hashSeed(x.config.seed, key),
      days: 0,
      total: 0,
      counts: new Float64Array(bins),
      corrected: new Float64Array(bins),
      plain: new Float64Array(bins),
      shifts: [],
    };
  }

  function simulateDay(x: Experiment): void {
    const shift = equivalentAltitudeShiftM(anomalyOn(x, day), x.config.site.altitudeM);
    for (const station of stations) {
      const { truth, reference, counts, corrected, plain } = station;
      const rng = createRng(hashSeed(station.seed, day));
      for (let i = 0; i < counts.length; i++) {
        const rate = truth.rate[i]!;
        if (rate > 0) {
          const n = poisson(shift === 0 ? rate : rate * Math.exp(truth.sensitivity[i]! * shift), rng);
          counts[i]! += n;
          station.total += n;
        }
        const known = reference.rate[i]!;
        if (known > 0) {
          plain[i]! += known;
          corrected[i]! += shift === 0 ? known : known * Math.exp(reference.sensitivity[i]! * shift);
        }
      }
      station.days++;
      station.shifts.push(shift);
    }
    day++;
    detectorDays += stations.length;
  }

  const expectedOf = (s: Station): Float64Array => (barometer ? s.corrected : s.plain);

  function image(x: Experiment, station: Station): { image: DetectorImage; peaks: Peak[] } {
    const { geom, reference, counts } = station;
    const expected = expectedOf(station);
    const size = geom.bins * geom.bins;
    const sigma = significanceMap(counts, expected, geom.bins);
    const opacity = new Float32Array(size);
    const impliedOpacity = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      // A bin shows a thickness if any of its samples is above the horizon, however low its
      // centre: those samples are what counted. The thickness is read from their summed flux.
      const seen = geom.visibleAcceptance[i]! > 0;
      opacity[i] = seen ? reference.opacity[i]! : NaN;
      impliedOpacity[i] = seen && counts[i]! >= MIN_COUNTS_FOR_THICKNESS && expected[i]! > 0
        // the intensity the counts imply: the known one, scaled by counted over expected
        ? x.table.opacityFor(geom.cosVisible[i]!, (reference.rate[i]! / (geom.visibleAcceptance[i]! * DAY_S)) * (counts[i]! / expected[i]!))
        : NaN;
    }
    return {
      image: {
        detectorId: station.placement.id,
        bins: geom.bins,
        uMax: geom.uMax,
        days: station.days,
        // The exact total, in a double. The per-bin counts below are single precision (the
        // contract's type), which holds whole numbers only up to 2^24 = 16.7 million per bin: over
        // a year of the thinnest rock a bin can pass that, and the bins then add to a little less
        // or more than this total.
        total: station.total,
        counts: Float32Array.from(counts),
        expected: Float32Array.from(expected),
        sigma,
        opacity,
        impliedOpacity,
      },
      peaks: station.days > 0 ? findPeaks(geom, sigma) : [],
    };
  }

  function snapshot(): ExposureState {
    const x = current();
    const seen = stations.map((s) => image(x, s));
    return {
      day,
      detectorDays,
      muons: stations.reduce((sum, s) => sum + s.total, 0),
      pressureAnomalyHpa: day > 0 ? anomalyOn(x, day - 1) : 0,
      images: seen.map((s) => s.image),
      peaks: seen.flatMap((s) => s.peaks).sort((a, b) => b.sigma - a.sigma),
    };
  }

  function data(): DetectorData[] {
    return stations
      .filter((s) => s.days > 0)
      .map((s) => ({
        geom: s.geom,
        reference: s.reference,
        counts: s.counts,
        expected: expectedOf(s),
        // the expectation carries the weather of the days counted only with the barometer on
        ...(barometer ? { shifts: s.shifts } : { days: s.days }),
      }));
  }

  /** Finish a running exposure where it stands. */
  function halt(): void {
    running?.();
  }

  return {
    async configure(config) {
      if (disposed) throw new Error('engine disposed');
      halt();
      const copy = structuredClone(config);
      let table = tables.get(copy.site.altitudeM);
      if (!table) {
        table = createFluxTable(copy.site.altitudeM);
        tables.set(copy.site.altitudeM, table);
      }
      const anomalies = pressureAnomalies();
      experiment = { config: copy, table, anomalies, startOffset: hashSeed(copy.seed, 'weather') % anomalies.length };
      barometer = copy.barometer;
      stations = [];
      day = 0;
      detectorDays = 0;
    },

    async setPlacements(placements) {
      const x = current();
      const ids = new Set<string>();
      for (const p of placements) {
        // Ids name the detectors, and the draws of a detector come from its id: two with one id
        // would count the same muons twice. Refused before anything changes.
        if (ids.has(p.id)) throw new Error(`two detectors have the id "${p.id}"`);
        ids.add(p.id);
      }
      halt();
      const before = new Map(stations.map((s) => [s.key, s]));
      stations = placements.map((p) => {
        const placement = structuredClone(p);
        const key = stationKey(placement);
        const kept = before.get(key);
        if (!kept) return newStation(x, placement);
        before.delete(key); // listed twice, the second is a new detector with its own counters
        kept.placement = placement;
        return kept;
      });
      return snapshot();
    },

    async expose(days: number, options: ExposeOptions = {}) {
      const x = current();
      halt();
      const wanted = Number.isFinite(days) ? Math.max(0, Math.round(days)) : 0;
      const duration = options.durationMs ?? 0;
      return new Promise<ExposureState>((resolve, reject) => {
        let done = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;
        // `running` says which exposure owns the engine; an exposure that was ended by another
        // (a callback of it started a new one) must leave that one's claim alone.
        const end = (): void => {
          clearTimeout(timer);
          if (running === finish) running = null;
        };
        const finish = (): void => {
          end();
          resolve(snapshot());
        };
        running = finish;
        const advance = (target: number): void => {
          while (done < target) {
            simulateDay(x);
            done++;
          }
        };
        const start = performance.now();
        const step = (): void => {
          try {
            if (duration > 0) {
              const share = Math.min(1, (performance.now() - start) / duration);
              const target = share >= 1 ? wanted : Math.floor(wanted * share);
              if (target > done) {
                advance(target);
                options.onProgress?.(snapshot());
              }
            } else {
              advance(Math.min(wanted, done + DAYS_PER_SLICE));
            }
            // onProgress may have called stop()
            if (running !== finish) return;
            if (done >= wanted) finish();
            else timer = setTimeout(step, duration > 0 ? PROGRESS_MS : 0);
          } catch (error) {
            end();
            reject(error as Error);
          }
        };
        step();
      });
    },

    stop: halt,

    async setBarometer(on) {
      current();
      barometer = on;
      return snapshot();
    },

    async hypothesis(h) {
      const x = current();
      return hypothesisTest(data(), x.config.site.known, h, x.table);
    },

    async reconstruct() {
      const x = current();
      return reconstruct(data(), x.config.site.known, x.config.site.analysis, x.table);
    },

    async reset() {
      current();
      halt();
      day = 0;
      detectorDays = 0;
      for (const s of stations) {
        s.days = 0;
        s.total = 0;
        s.counts.fill(0);
        s.corrected.fill(0);
        s.plain.fill(0);
        s.shifts = [];
      }
      return snapshot();
    },

    dispose() {
      halt();
      disposed = true;
      experiment = null;
      stations = [];
      tables.clear();
    },
  };
}
