// Small made-up sites and levels for the store tests, and a fake engine that records what it is
// asked. Nothing here comes from src/sites: the store is tested against its own data.
import type {
  Body, DetectorImage, Engine, EngineConfig, ExposeOptions, ExposureState, Hypothesis,
  HypothesisResult, LevelDef, Placement, ReconResult, SiteDef, SiteId, StoreDeps,
} from '../../src/contracts';

export const ROCK: Body = {
  id: 'rock', material: 'limestone', shape: { kind: 'box', center: [0, 10, 0], size: [40, 20, 40] },
};
export const HALL: Body = {
  id: 'hall', material: 'air', shape: { kind: 'box', center: [0, 1.1, 0], size: [10, 2.2, 3] },
};

export const SITE: SiteDef = {
  id: 'block',
  name: 'Test rock',
  blurb: 'A box of rock.',
  altitudeM: 100,
  known: [ROCK, HALL],
  pads: [
    { id: 'p1', label: 'Hall, middle', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, kind: 'passage' },
    { id: 'p2', label: 'Hall, east', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10, kind: 'passage' },
    { id: 'p3', label: 'Yard', position: [0, 0.2, 14], azimuthDeg: 270, tiltDeg: 55, kind: 'ground' },
  ],
  analysis: { min: [-10, 3, -10], max: [10, 15, 10], voxelM: 1 },
  view: { target: [0, 8, 0], distance: 50, azimuthDeg: 30, elevationDeg: 20 },
};

export const SITES = {
  block: SITE,
  pyramid: { ...SITE, id: 'pyramid', name: 'Other rock' },
  cone: { ...SITE, id: 'cone', name: 'Cone' },
  mine: { ...SITE, id: 'mine', name: 'Mine' },
  vault: { ...SITE, id: 'vault', name: 'Vault' },
} as Record<SiteId, SiteDef>;

export const ROOM: Body = {
  id: 'room', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] },
};
export const ORE: Body = {
  id: 'ore', material: 'ore', shape: { kind: 'ellipsoid', center: [-5, 8, 5], radii: [2, 2, 2] },
};

export function level(patch: Partial<LevelDef> = {}): LevelDef {
  return {
    id: 'one',
    order: 1,
    title: 'One',
    siteId: 'block',
    briefing: ['Look.'],
    goal: 'Find the room.',
    hints: ['a', 'b', 'c'],
    lesson: 'Direction.',
    secrets: [ROOM],
    pads: ['p1', 'p2'],
    maxDetectors: 2,
    sizes: ['small', 'standard'],
    parDetectorDays: 10,
    weather: false,
    barometer: { toggle: false, offByDefault: false },
    meter: 'live',
    answer: { kind: 'locate', targetId: 'room', sign: 'void', toleranceM: 1.5, preciseM: 1.5 },
    ...patch,
  };
}

export const LEVEL_ONE = level();
export const LEVEL_TWO = level({ id: 'two', order: 2, title: 'Two', meter: 'after', maxDetectors: 1 });
export const LEVEL_NOTHING = level({
  id: 'nothing', order: 3, title: 'Nothing', secrets: [], answer: { kind: 'nothing' },
  weather: true, barometer: { toggle: true, offByDefault: true },
});
export const LEVEL_CHOOSE = level({
  id: 'choose', order: 4, title: 'Choose',
  answer: { kind: 'choose', question: 'Which?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], correct: 'b' },
});
export const LEVELS = [LEVEL_ONE, LEVEL_TWO, LEVEL_NOTHING, LEVEL_CHOOSE];

const BINS = 4;

function image(p: Placement, days: number): DetectorImage {
  const n = BINS * BINS;
  const fill = (v: number): Float32Array => new Float32Array(n).fill(v);
  return {
    detectorId: p.id, bins: BINS, uMax: 1.25, days, total: 1000 * days,
    counts: fill(10 * days), expected: fill(10 * days), sigma: fill(0), opacity: fill(50), impliedOpacity: fill(50),
  };
}

export interface Call { name: string; args: unknown[] }

/** An engine that counts 1000 muons per telescope-day, records every call, and (with `manual`)
 *  holds an exposure open until the test lets it finish, so races can be set up. */
export class FakeEngine implements Engine {
  calls: Call[] = [];
  config: EngineConfig | null = null;
  placements: Placement[] = [];
  day = 0;
  barometer = true;
  manual = false;
  fail: string | null = null;
  hypothesisSigma = 5;
  /** the exposure now holding the queue, if any */
  open: { days: number; options: ExposeOptions | undefined; finish: (reachedDays: number) => void } | null = null;
  active = 0;
  maxActive = 0;

  private log(name: string, ...args: unknown[]): void {
    this.calls.push({ name, args });
  }

  names(): string[] {
    return this.calls.map((c) => c.name);
  }

  /** what the engine reports now (tests that report a day by hand use it) */
  state(): ExposureState {
    return {
      day: this.day,
      detectorDays: this.day * this.placements.length,
      muons: 1000 * this.day * this.placements.length,
      pressureAnomalyHpa: 0,
      images: this.placements.map((p) => image(p, this.day)),
      peaks: [],
    };
  }

  private async busy<T>(work: () => Promise<T> | T): Promise<T> {
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    try {
      await Promise.resolve();
      if (this.fail) throw new Error(this.fail);
      return await work();
    } finally {
      this.active--;
    }
  }

  configure(config: EngineConfig): Promise<void> {
    this.log('configure', config);
    return this.busy(() => {
      this.config = config;
      this.placements = [];
      this.day = 0;
      this.barometer = config.barometer;
    });
  }

  setPlacements(placements: Placement[]): Promise<ExposureState> {
    this.log('setPlacements', placements);
    return this.busy(() => {
      this.placements = placements.map((p) => ({ ...p }));
      return this.state();
    });
  }

  expose(days: number, options?: ExposeOptions): Promise<ExposureState> {
    this.log('expose', days);
    return this.busy(
      () => new Promise<ExposureState>((resolve) => {
        const finish = (reached: number): void => {
          this.day += reached;
          this.open = null;
          resolve(this.state());
        };
        if (!this.manual) {
          // halfway the counters stand at half the days, as the real engine's do
          const half = Math.ceil(days / 2);
          this.day += half;
          options?.onProgress?.(this.state());
          finish(days - half);
          return;
        }
        this.open = { days, options, finish };
      }),
    );
  }

  /** end the held exposure after `reached` simulated days (all of them by default) */
  finish(reached?: number): void {
    this.open?.finish(reached ?? this.open.days);
  }

  /** a stop halves what was asked, as a stand-in for "the state reached" */
  stop(): void {
    this.log('stop');
    if (this.open) this.open.finish(Math.floor(this.open.days / 2));
  }

  setBarometer(on: boolean): Promise<ExposureState> {
    this.log('setBarometer', on);
    return this.busy(() => {
      this.barometer = on;
      return this.state();
    });
  }

  hypothesis(h: Hypothesis): Promise<HypothesisResult> {
    this.log('hypothesis', h);
    return this.busy(() => ({ sigma: this.hypothesisSigma, logLikelihoodRatio: this.hypothesisSigma ** 2 / 2 }));
  }

  reconstruct(): Promise<ReconResult> {
    this.log('reconstruct');
    return this.busy(() => ({
      min: [0, 0, 0], dims: [1, 1, 1], voxelM: 1, delta: new Float32Array(1), coverage: new Float32Array(1),
      voidPeak: null, densePeak: null,
    }));
  }

  reset(): Promise<ExposureState> {
    this.log('reset');
    return this.busy(() => {
      this.day = 0;
      return this.state();
    });
  }

  dispose(): void {
    this.log('dispose');
  }
}

export interface Rig {
  engine: FakeEngine;
  saved: Map<string, string>;
  deps: StoreDeps;
}

export function rig(patch: Partial<StoreDeps> = {}): Rig {
  const engine = new FakeEngine();
  const saved = new Map<string, string>();
  const deps: StoreDeps = {
    engine,
    levels: LEVELS,
    sites: SITES,
    daily: (iso) => level({ id: `daily-${iso}`, order: 0, title: `Daily ${iso}`, pads: [], maxDetectors: 3 }),
    storage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v) },
    today: () => '2026-12-05',
    ...patch,
  };
  return { engine, saved, deps };
}
