// Rev 6 (visitor QA): the warp follows the scene. After a throw the store suggests a warp that
// shows the closest approach in about 15 s; after a hole's mass is changed by orders of magnitude
// the warp is scaled with the hole's time scale. Always with a note and one-step undo; only
// offered while a guided panel is up.
import { describe, expect, it } from 'vitest';
import { type ScenarioDef } from '../../src/contracts/scenario';
import { emptyScene, type Scene } from '../../src/contracts/scene';
import { SIM_TIME_S } from '../../src/contracts/units';
import { buildStore, type Store } from '../../src/state/store';
import { APPROACH_WALL_S, approachAdvisorOf, holeTimeScaleS, nearestRung, rescaleFactor, warpForApproach } from '../../src/state/warp-advice';
import { FakeClient, tick } from './fake-client';

const ownHole = (mass: number): Scene => ({
  ...emptyScene('Your own black hole'),
  bodies: [{ id: 'hole', kind: 'blackhole', name: 'Black hole', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null }],
  focus: 'hole',
});

const scenarios: readonly ScenarioDef[] = [
  { id: 'own', title: 'own', caption: '', blurb: '', group: 'build', order: 0, needs: [], warp: 1e-3, build: () => ownHole(10) },
];

function make(): { client: FakeClient; store: Store; clock: { ms: number } } {
  const client = new FakeClient();
  const clock = { ms: 0 };
  const store = buildStore(client, { scenarios, storage: null, now: () => clock.ms });
  return { client, store, clock };
}

/** Publish the world `times` times, `stepMs` apart, as the frame loop's answers do. */
function frames(client: FakeClient, clock: { ms: number }, times: number, stepMs = 100): void {
  for (let i = 0; i < times; i++) {
    clock.ms += stepMs;
    client.publish();
  }
}

describe('the warp ladder', () => {
  it('rounds to the nearest 1, 2 or 5 of a decade', () => {
    expect(nearestRung(0.0042)).toBe(0.005);
    expect(nearestRung(3)).toBe(2);
    expect(nearestRung(3.3)).toBe(5);
    expect(nearestRung(7.2)).toBe(10);
    expect(nearestRung(1e12)).toBe(1e9);
  });
});

describe('a throw', () => {
  it('raises the warp when the closest approach would take more than 30 s to come', () => {
    // 2 s of simulation at 1 ms per second is 2,000 s of wall time.
    const s = warpForApproach(2, 1e-3);
    expect(s).not.toBeNull();
    expect(s!.apply).toBe(true);
    expect(s!.warp).toBe(0.1);
    const wall = 2 / s!.warp;
    expect(wall).toBeGreaterThanOrEqual(9);
    expect(wall).toBeLessThanOrEqual(25);
  });

  it('only offers a slower warp when the approach would be over in under 2 s', () => {
    const s = warpForApproach(3600, 1e4);
    expect(s).toEqual({ warp: nearestRung(3600 / APPROACH_WALL_S), apply: false });
  });

  it('leaves a watchable wait alone, and an unknown one', () => {
    expect(warpForApproach(10, 1)).toBeNull();
    expect(warpForApproach(Number.NaN, 1)).toBeNull();
    expect(warpForApproach(0, 1)).toBeNull();
  });
});

describe("a hole's time scale", () => {
  it('is the period of the innermost stable circular orbit', () => {
    // Without spin r_isco = 6M and Omega = M^(1/2) / r^(3/2) (Bardeen, Press and Teukolsky 1972,
    // ApJ 178, 347, eqs 2.21 and 2.16), so the period is 2 pi 6^(3/2) M, about 92.3 M.
    expect(holeTimeScaleS(1, 0)! / SIM_TIME_S).toBeCloseTo(2 * Math.PI * 6 ** 1.5, 6);
    // At a = M the prograde ISCO is at r = M and Omega = 1/(2M) (same equations): period 4 pi M.
    expect(holeTimeScaleS(1, 1)! / SIM_TIME_S).toBeCloseTo(4 * Math.PI, 3);
    // Proportional to the mass at a fixed spin.
    expect(holeTimeScaleS(4e6, 0.5)! / holeTimeScaleS(10, 0.5)!).toBeCloseTo(4e5, 3);
    expect(holeTimeScaleS(0, 0)).toBeNull();
  });

  it('moves the warp only for a change of ten times or more', () => {
    expect(rescaleFactor(1, 9)).toBeNull();
    expect(rescaleFactor(1, 10)).toBe(10);
    expect(rescaleFactor(10, 1)).toBeCloseTo(0.1, 12);
    expect(rescaleFactor(0, 1)).toBeNull();
  });
});

describe('the store', () => {
  it('applies a faster warp after a throw, with Undo, and a set warp clears the note', async () => {
    const { store } = make();
    store.openScenario('own');
    await tick();
    expect(store.time.value.warp).toBe(1e-3);
    const advisor = approachAdvisorOf(store);
    expect(advisor).not.toBeNull();
    const advice = advisor!.adviseApproach(2, 'Star');
    expect(advice?.applied).toBe(true);
    expect(store.time.value.warp).toBe(0.1);
    expect(store.warpAdvice.value?.previous).toBe(1e-3);
    store.undoWarpAdvice();
    expect(store.time.value.warp).toBe(1e-3);
    expect(store.warpAdvice.value).toBeNull();

    store.adviseApproach(2, 'Star');
    store.setWarp(0.5);
    expect(store.warpAdvice.value).toBeNull();
    expect(store.time.value.warp).toBe(0.5);
  });

  it('only offers while a guided panel is up, and Yes takes the offer', async () => {
    const { store } = make();
    store.openScenario('own');
    await tick();
    store.setWarpOffersOnly(true);
    const advice = store.adviseApproach(2, 'Star');
    expect(advice?.applied).toBe(false);
    expect(store.time.value.warp).toBe(1e-3);
    store.acceptWarpAdvice();
    expect(store.time.value.warp).toBe(0.1);
    expect(store.warpAdvice.value?.applied).toBe(true);
  });

  it('scales the warp with the hole when its mass is changed by orders of magnitude, once the change has held', async () => {
    const { client, store, clock } = make();
    store.openScenario('own');
    await tick();
    frames(client, clock, 6);
    expect(store.warpAdvice.value).toBeNull();
    // A drag: many small steps; the warp waits until the mass stops changing.
    for (const mass of [100, 1e3, 1e4, 1e5]) {
      store.edit('Change mass', { type: 'editBody', id: 'hole', patch: { mass } });
      await tick();
      frames(client, clock, 1);
    }
    expect(store.warpAdvice.value).toBeNull();
    store.edit('Change mass', { type: 'editBody', id: 'hole', patch: { mass: 4e6 } });
    await tick();
    frames(client, clock, 6);
    const advice = store.warpAdvice.value;
    expect(advice?.applied).toBe(true);
    expect(advice?.reason).toMatchObject({ kind: 'mass', name: 'Black hole' });
    expect(store.time.value.warp).toBeCloseTo(1e-3 * 4e5, 6);
    // Undoing the edit brings the hole back to 10 solar masses, and the warp with it.
    store.undo();
    await tick();
    frames(client, clock, 6);
    expect(store.time.value.warp).toBeCloseTo(1e-3, 9);
  });

  it('does not rescale across a load of another scene', async () => {
    const { client, store, clock } = make();
    store.loadScene(ownHole(4e6));
    await tick();
    frames(client, clock, 6);
    store.setWarp(1e-3);
    store.openScenario('own');
    await tick();
    frames(client, clock, 6);
    expect(store.warpAdvice.value).toBeNull();
    expect(store.time.value.warp).toBe(1e-3);
  });
});

describe('an exact tenfold mass edit (Rev 8, final review finding 5)', () => {
  it('counts as tenfold although the time scales divide to a hair under ten, both ways', () => {
    const s10 = holeTimeScaleS(10, 0)!;
    const s100 = holeTimeScaleS(100, 0)!;
    // The ratio of the two periods is 10 in exact arithmetic (proportional to the mass at fixed spin,
    // Bardeen, Press and Teukolsky 1972, eqs 2.16 and 2.21) but not always in floating point.
    expect(rescaleFactor(s10, s100)).toBeCloseTo(10, 12);
    expect(rescaleFactor(s100, s10)).toBeCloseTo(0.1, 12);
    expect(rescaleFactor(1, 10 * (1 - 2e-16))).toBeCloseTo(10, 12);
    expect(rescaleFactor(1, 0.1 * (1 + 2e-16))).toBeCloseTo(0.1, 12);
    // Still nothing for a change clearly short of ten.
    expect(rescaleFactor(1, 9.99)).toBeNull();
    expect(rescaleFactor(1, 0.1001)).toBeNull();
  });

  it('the store follows a 10 to 100 solar-mass edit, and the edit back', async () => {
    const { client, store, clock } = make();
    store.openScenario('own');
    await tick();
    frames(client, clock, 6);
    store.edit('Change mass', { type: 'editBody', id: 'hole', patch: { mass: 100 } });
    await tick();
    frames(client, clock, 6);
    expect(store.warpAdvice.value?.reason).toMatchObject({ kind: 'mass' });
    expect(store.time.value.warp).toBeCloseTo(1e-2, 12);
    store.edit('Change mass', { type: 'editBody', id: 'hole', patch: { mass: 10 } });
    await tick();
    frames(client, clock, 6);
    expect(store.time.value.warp).toBeCloseTo(1e-3, 12);
  });
});
