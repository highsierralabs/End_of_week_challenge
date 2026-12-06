// Stand-ins for the store, the scene and the audio, so the wiring can be tested in Node: the store
// is real signals with nothing behind them; the scene and the audio write down what they are told.
import { signal } from '@preact/signals';
import { vi } from 'vitest';
import type {
  AudioApi, Body, ClaimDraft, ExposureState, GameStore, LevelDef, LevelResult, Peak, Placement, ReconResult,
  SceneApi, SceneEvent, SiteDef, Sound, ViewOptions,
} from '../../src/contracts';

export const siteOf = (id: SiteDef['id'], name = id): SiteDef => ({
  id, name, blurb: '', altitudeM: 0, known: [], pads: [], analysis: { min: [-1, 0, -1], max: [1, 2, 1], voxelM: 1 },
  view: { target: [0, 0, 0], distance: 10, azimuthDeg: 0, elevationDeg: 10 },
});

export const levelOf = (id: string, siteId: SiteDef['id'], pads: string[] = []): LevelDef => ({
  id, order: 1, title: id, siteId, briefing: [], goal: '', hints: [], lesson: '', secrets: [], pads, maxDetectors: 1,
  sizes: ['standard'], parDetectorDays: 3, weather: false, barometer: { toggle: false, offByDefault: false },
  meter: 'live', answer: { kind: 'nothing' },
});

export const body = (id: string, x = 0): Body => ({ id, material: 'air', shape: { kind: 'box', center: [x, 1, 0], size: [1, 1, 1] } });

export const placement = (id: string, padId: string | null = 'p1'): Placement =>
  ({ id, padId, position: [0, 0, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard' });

export const peak = (sigma: number, u = 0.1): Peak =>
  ({ detectorId: 'A', origin: [0, 0, 0], direction: [0, 1, 0], sigma, sign: 1, u, v: 0 });

export const exposureOf = (peaks: Peak[] = []): ExposureState =>
  ({ day: 1, detectorDays: 1, muons: 10, pressureAnomalyHpa: 0, images: [], peaks });

export const resultOf = (patch: Partial<LevelResult> = {}): LevelResult =>
  ({ correct: true, precise: true, stars: 3, distanceM: 0, detectorDays: 3, parDetectorDays: 3, claimSigma: 9, message: '', ...patch });

export function fakeStore() {
  const view = signal<ViewOptions>({
    imageMode: 'sigma', imageDetector: null, showRecon: false, reconThreshold: 0.35, reconSlice: null,
    showBeams: true, barometer: true, muted: false,
  });
  const signals = {
    screen: signal<GameStore['screen']['value']>('title'),
    level: signal<LevelDef | null>(null),
    site: signal<SiteDef | null>(null),
    placements: signal<Placement[]>([]),
    selected: signal<string | null>(null),
    exposure: signal<ExposureState | null>(null),
    running: signal(false),
    recon: signal<ReconResult | null>(null),
    view,
    claim: signal<ClaimDraft | null>(null),
    result: signal<LevelResult | null>(null),
    revealed: signal<Body[] | null>(null),
  };
  const actions = {
    addDetector: vi.fn(),
    select: vi.fn(),
    updateClaim: vi.fn(),
  };
  return { ...signals, actions, store: { ...signals, actions } as unknown as GameStore };
}

export function fakeScene(options: { resetView?: boolean } = {}) {
  const calls: string[] = [];
  const log = (name: string) => (...args: unknown[]): void => {
    calls.push(`${name}${args.length ? ' ' : ''}${args.map(String).join(',')}`);
  };
  let handler: ((event: SceneEvent) => void) | null = null;
  const spies = {
    setSite: vi.fn((site: SiteDef, pads: string[]) => log('setSite')(site.id, pads.join('+'))),
    setMode: vi.fn((mode: string) => log('setMode')(mode)),
    setDetectors: vi.fn((list: Placement[], selected: string | null) => log('setDetectors')(list.map((p) => p.id).join('+'), selected)),
    setExposing: vi.fn((on: boolean) => log('setExposing')(on)),
    setPeaks: vi.fn((peaks: Peak[], visible: boolean) => log('setPeaks')(peaks.length, visible)),
    setRecon: vi.fn((recon: ReconResult | null, view: { visible: boolean }) => log('setRecon')(recon ? 'picture' : 'none', view.visible)),
    setClaim: vi.fn((marker: { sign: string; center: number[] } | null, draggable: boolean) => log('setClaim')(marker ? marker.sign : 'none', draggable)),
    flyTo: vi.fn((_pose: unknown, _ms: number) => Promise.resolve()),
    resetView: vi.fn((_ms?: number) => Promise.resolve()),
    reveal: vi.fn((bodies: Body[] | null) => {
      log('reveal')(bodies ? bodies.map((b) => b.id).join('+') || 'empty' : 'null');
      return Promise.resolve();
    }),
  };
  const { resetView: _resetView, ...rest } = spies;
  const scene = {
    ...(options.resetView ? spies : rest),
    setInsets: vi.fn(),
    on: vi.fn((h: (event: SceneEvent) => void) => {
      handler = h;
      return () => {
        handler = null;
      };
    }),
    stats: vi.fn(() => ({ frames: 0, frameMs: 16 })),
    resize: vi.fn(),
    dispose: vi.fn(),
  };
  return {
    scene: scene as unknown as SceneApi,
    spies,
    calls,
    emit: (event: SceneEvent) => handler?.(event),
    hasHandler: () => handler !== null,
  };
}

export function fakeAudio() {
  const played: Sound[] = [];
  const audio = {
    unlock: vi.fn(),
    setMuted: vi.fn(),
    tick: vi.fn(),
    play: vi.fn((sound: Sound) => {
      played.push(sound);
    }),
    ambience: vi.fn(),
    dispose: vi.fn(),
  };
  return { audio: audio as unknown as AudioApi, spy: audio, played };
}

/** A clock the test turns by hand. */
export function fakeLater() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    later(fn: () => void, ms: number): () => void {
      const id = nextId++;
      pending.set(id, { at: now + ms, fn });
      return () => {
        pending.delete(id);
      };
    },
    advance(ms: number): void {
      const until = now + ms;
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = until;
    },
    count: () => pending.size,
  };
}
