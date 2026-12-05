// Plan T30 Rev 4: an attempt is judged only from its own load's snapshots (the third review's
// finding: an in-flight snapshot of the previous scene decided a newly launched mission), and the
// controller offers the day's challenge, keeps its best score and never marks it as a mission.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { emptyScene, type Scene } from '../../src/contracts/scene';
import { type EditCommand, type SimSnapshot } from '../../src/contracts/sim';
import { type AppServices } from '../../src/contracts/ui';
import { createController } from '../../src/missions/controller';
import { DAILY_ID, DAILY_KEY, dailyFor } from '../../src/missions/daily';
import { MISSIONS } from '../../src/missions/list';
import { PROGRESS_KEY } from '../../src/missions/progress';
import { TDE_SYSTEM_ID, type TdeExtra } from '../../src/sim/systems/tde/protocol';
import { snap } from './fake';

function memory() {
  const data: Record<string, string> = {};
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
}

function fakeApp(first: SimSnapshot | null) {
  const snapshot = signal<SimSnapshot | null>(first);
  const history = signal({ undoCount: 0 });
  const loaded = signal<Scene>(emptyScene());
  const app = {
    snapshot, history, loaded,
    has: () => true,
    format: (v: number) => String(v),
    caption: () => undefined,
    loadScene: (s: Scene) => { loaded.value = s; },
    setWarp: () => undefined,
    setPaused: () => undefined,
    undo: () => { history.value = { undoCount: 0 }; },
    edit: (_l: string, _c: EditCommand) => { history.value = { undoCount: history.peek().undoCount + 1 }; },
    openNote: () => undefined,
  } as unknown as AppServices;
  return { app, snapshot };
}

const swallow = MISSIONS.find((m) => m.id === 'swallowed-whole')!;
/** A snapshot of a hole and a star like the Sun's scene at time t and revision rev; the star moving out, torn apart if `torn`. */
function starScene(t: number, rev: number, torn: boolean): SimSnapshot {
  const extra: TdeExtra = {
    scene: 1, resolving: [], fluid: false, heard: true,
    encounters: torn ? [{ bodyId: 'star', heavyId: 'hole', tidalRadius: 1, periapsis: 0.5, beta: 2, fate: 'disrupted', state: 'passed', t: 0 }] : [],
  };
  const s = snap(t, [{ id: 'hole', kind: 'blackhole', mass: 1.5e8, pos: [0, 0, 0] }, { id: 'star', kind: 'star', mass: 1, pos: [1e9, 0, 0], vel: [0.01, 0, 0] }], [], { [TDE_SYSTEM_ID]: extra });
  return { ...s, rev };
}

describe('an attempt bound to its own load', () => {
  it('ignores a snapshot of the previous scene still on its way (the review\'s repro)', () => {
    const { app, snapshot } = fakeApp(starScene(0.5, 7, true));
    const c = createController(app, MISSIONS, memory());
    c.choose(swallow.id);
    c.setLever('mass', 1.5e8);
    c.launch();
    // The advance in flight when the load was sent: same body ids, an outbound torn-apart star.
    snapshot.value = starScene(1, 7, true);
    // The load's own answer, at the scene's start, a newer revision; then the first advance.
    snapshot.value = starScene(0, 8, false);
    snapshot.value = starScene(10, 8, false);
    expect(c.view.value).toBe('play');
    expect(c.status.value?.state).toBe('running');
    expect(c.status.value?.goals[0]!.met).toBe(false);
  });

  it('lets a newer load answer replace a start that was really the old scene\'s, before anything is judged', () => {
    const { app, snapshot } = fakeApp(starScene(0.5, 7, false));
    const c = createController(app, MISSIONS, memory());
    c.choose(swallow.id);
    c.launch();
    // An old snapshot that happens to sit at the start time with a newer revision than the page had seen.
    snapshot.value = starScene(0, 8, true);
    snapshot.value = starScene(0, 9, false);
    snapshot.value = starScene(5, 9, false);
    expect(c.status.value?.state).toBe('running');
    // And once started, a snapshot older than the start is not shown to the goals.
    snapshot.value = starScene(6, 8, true);
    expect(c.status.value?.state).toBe('running');
  });
});

describe('the daily challenge in the controller', () => {
  /** The first day of December 2026 whose challenge is the kick. */
  const kickDay = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`).find((k) => dailyFor(k).template === 'kick')!;

  it('is offered for today, keeps its best score, and leaves the missions\' marks alone', () => {
    const { app, snapshot } = fakeApp(null);
    const store = memory();
    const c = createController(app, MISSIONS, store, { today: () => kickDay });
    const d = c.daily.value!;
    expect(d.key).toBe(kickDay);
    c.choose(DAILY_ID);
    expect(c.mission.value?.title).toBe(dailyFor(kickDay).mission.title);
    expect(c.next()).toBeNull();
    c.launch();
    const pair = (t: number, rev: number, kick = 0) => {
      const s = snap(t, [{ id: 'primary', kind: 'blackhole', mass: 30, pos: [10, 0, 0] }, { id: 'secondary', kind: 'blackhole', mass: 30, pos: [-10, 0, 0] }],
        kick > 0 ? [{ type: 'remnant', t, id: 'primary', from: ['primary', 'secondary'], info: { mass: 57, chi: [0, 0, 0.7], kick: [0, 0, kick], radiated: 3, outsideCalibration: false, modelled: true } }] : []);
      return { ...s, rev };
    };
    snapshot.value = pair(0, 1);
    snapshot.value = pair(1, 1);
    // A kick of 0.02 c, about 5,996 km/s.
    snapshot.value = pair(2, 1, 0.02);
    expect(c.status.value?.state).toBe('won');
    expect(c.status.value?.score).toBeCloseTo(0.02 * 299792.458, 3);
    expect(c.dailyBests.value[kickDay]).toBeCloseTo(5995.85, 1);
    expect(JSON.parse(store.data[DAILY_KEY]!).best[kickDay]).toBeCloseTo(5995.85, 1);
    expect(store.data[PROGRESS_KEY]).toBeUndefined();
  });
});
