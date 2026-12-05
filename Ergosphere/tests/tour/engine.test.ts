// The tour engine against a fake app: stepping, skipping what is not built, restoring on the
// way back, leaving, scenes loaded once or afresh, and "try it" firing once.
import { describe, expect, it } from 'vitest';
import { emptyScene, type Scene } from '../../src/contracts/scene';
import { type ScenarioDef } from '../../src/contracts/scenario';
import { createTour, SETTLE_MS } from '../../src/tour/engine';
import { HOLE_ID, TOUR_DISK, TOUR_SCENES } from '../../src/tour/scenes';
import { cameraTurned, STOPS, warpRaised } from '../../src/tour/stops';
import { type TourBranch, type TourStop } from '../../src/tour/types';
import { fakeApp } from './fake';

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function scenarioScene(name: string, id: string): Scene {
  return { ...emptyScene(name), bodies: [{ id, kind: 'blackhole', name, mass: 5, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null }], focus: id };
}

const sceneA = scenarioScene('Scenario A', 'a-hole');
const sceneB = scenarioScene('Scenario B', 'b-hole');
const defs: ScenarioDef[] = [
  { id: 'a', title: 'A', caption: '', blurb: '', group: 'x', order: 0, needs: [], warp: 7, build: () => sceneA },
  { id: 'b', title: 'B', caption: '', blurb: '', group: 'x', order: 1, needs: ['merger'], warp: 3, build: () => sceneB },
];

const STOPS_UNDER_TEST: readonly TourStop[] = [
  { id: 's0', title: 'Alone', caption: 'c', notes: ['n'], scene: { tour: 'hole' }, camera: [{ target: HOLE_ID, distanceM: 30, azimuthDeg: -60, elevationDeg: 10, seconds: 2 }] },
  { id: 's1', title: 'Horizon', caption: 'c', notes: ['n'], overlays: { horizon: true } },
  { id: 's2', title: 'Disk', caption: 'c', notes: ['n'], hole: { disk: TOUR_DISK }, overlays: { horizon: false, isco: true } },
  { id: 's3', title: 'Needs a ship', caption: 'c', notes: ['n'], needs: ['ship'] },
  { id: 's4', title: 'Spin', caption: 'c', notes: ['n'], hole: { spin: 0.9 }, tryIt: { prompt: 'p', done: warpRaised(2) } },
  { id: 's5', title: 'Scenario A', caption: 'c', notes: ['n'], scene: { scenario: 'a' } },
  { id: 's6', title: 'Scenario B', caption: 'c', notes: ['n'], scene: { scenario: 'b' }, fresh: true },
  { id: 's7', title: 'Either', caption: 'c', notes: ['n'], needsAny: ['waves', 'audio'] },
  { id: 's8', title: 'End', caption: 'c', notes: ['n'], scene: 'current' },
];

function setup(features: readonly string[] = ['merger']) {
  let clock = 0;
  const fake = fakeApp(features, { a: sceneA, b: sceneB });
  const tour = createTour(fake.app, STOPS_UNDER_TEST, { scenarios: defs, scenes: TOUR_SCENES, now: () => clock });
  return { ...fake, tour, advance: (ms: number) => { clock += ms; } };
}

describe('tour engine: order and skipping', async () => {
  it('lists only the stops this build can show, and skips the rest in both directions', async () => {
    const t = setup(['merger']);
    await t.tour.start();
    expect(t.tour.state.peek().order).toEqual([0, 1, 2, 4, 5, 6, 8]);
    t.tour.goTo(2);
    t.tour.next();
    expect(t.tour.state.peek().index).toBe(4);
    t.tour.back();
    expect(t.tour.state.peek().index).toBe(2);
  });

  it('skips a stop whose scenario needs a missing system', async () => {
    const t = setup([]);
    await t.tour.start();
    expect(t.tour.state.peek().order).not.toContain(6);
    expect(t.tour.state.peek().order).not.toContain(7);
  });

  it('shows a needsAny stop when one of its features is present', async () => {
    const t = setup(['merger', 'audio']);
    await t.tour.start();
    expect(t.tour.state.peek().order).toContain(7);
  });

  it('ends after the last stop and comes back to it', async () => {
    const t = setup();
    await t.tour.start(8);
    t.tour.next();
    expect(t.tour.state.peek().phase).toBe('ended');
    t.tour.back();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', index: 8 });
  });
});

describe('tour engine: state and restore', async () => {
  it('loads the tour scene once and moves the camera in units of the hole mass', async () => {
    const t = setup();
    await t.tour.start();
    expect(t.log.loads).toEqual(['A black hole']);
    await flush();
    expect(t.log.goTos).toHaveLength(1);
    expect(t.log.goTos[0]!.distance).toBeCloseTo(30 * 10, 9);
    expect(t.log.goTos[0]!.target).toBe(HOLE_ID);
    t.tour.next();
    expect(t.log.loads).toHaveLength(1);
    expect(t.app.view.peek().overlays.horizon).toBe(true);
  });

  it('applies sticky settings forward and restores them on the way back', async () => {
    const t = setup();
    await t.tour.start();
    t.tour.goTo(2);
    expect(t.log.edits.at(-1)!.command).toEqual({ type: 'editBody', id: HOLE_ID, patch: { chi: [0, 0, 0], disk: TOUR_DISK } });
    expect(t.app.view.peek().overlays).toMatchObject({ horizon: false, isco: true });
    t.tour.next();
    expect(t.log.edits.at(-1)!.command).toEqual({ type: 'editBody', id: HOLE_ID, patch: { chi: [0, 0, 0.9], disk: TOUR_DISK } });
    t.tour.back();
    expect(t.log.edits.at(-1)!.command).toEqual({ type: 'editBody', id: HOLE_ID, patch: { chi: [0, 0, 0], disk: TOUR_DISK } });
    t.tour.back();
    expect(t.log.edits.at(-1)!.command).toEqual({ type: 'editBody', id: HOLE_ID, patch: { chi: [0, 0, 0], disk: null } });
    expect(t.app.view.peek().overlays).toMatchObject({ horizon: true, isco: false });
    expect(t.log.loads).toHaveLength(1);
  });

  it('builds the sticky state into the scene when it has to load it, instead of editing', async () => {
    const t = setup();
    await t.tour.start(4);
    expect(t.log.loads).toHaveLength(1);
    expect(t.log.edits).toHaveLength(0);
    const hole = t.app.snapshot.peek()!.meta.find((m) => m.id === HOLE_ID)!;
    expect(hole.disk).toEqual(TOUR_DISK);
  });

  it('opens a scenario, sets its warp, and reloads a fresh one each time it is entered', async () => {
    const t = setup();
    await t.tour.start(5);
    expect(t.log.scenarios).toEqual(['a']);
    expect(t.app.time.peek()).toMatchObject({ warp: 7, paused: false });
    t.tour.next();
    t.tour.back();
    t.tour.next();
    expect(t.log.scenarios).toEqual(['a', 'b', 'a', 'b']);
  });

  it('loads the scene again when the visitor has replaced it meanwhile', async () => {
    const t = setup();
    await t.tour.start();
    t.advance(SETTLE_MS + 1);
    t.replaceScene(sceneB);
    t.tour.next();
    expect(t.log.loads).toHaveLength(2);
  });

  it('a closing stop with the current scene loads nothing', async () => {
    const t = setup();
    await t.tour.start(5);
    t.tour.goTo(8);
    expect(t.log.scenarios).toEqual(['a']);
    expect(t.log.loads).toHaveLength(0);
  });

  it('leaves with the scene as it stands, and can continue where it was', async () => {
    const t = setup();
    await t.tour.start();
    t.tour.goTo(2);
    const before = { loads: t.log.loads.length, edits: t.log.edits.length };
    t.tour.leave();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'idle', index: -1, resumeAt: 2 });
    expect({ loads: t.log.loads.length, edits: t.log.edits.length }).toEqual(before);
    await t.tour.start(2);
    expect(t.tour.state.peek().index).toBe(2);
  });

  it('goes back to the scene the visitor had before the tour', async () => {
    const t = setup();
    t.replaceScene(sceneA);
    await t.tour.start();
    await flush();
    expect(t.tour.state.peek().canReturn).toBe(true);
    t.tour.returnToSaved();
    expect(t.log.loads.at(-1)).toBe('Scenario A');
    expect(t.tour.state.peek()).toMatchObject({ phase: 'idle', canReturn: false });
  });

  it('gives back the pause and the warp the visitor had with their scene (review 2026-12-05)', async () => {
    const t = setup();
    t.replaceScene(sceneA);
    t.app.setWarp(64);
    t.app.setPaused(true);
    await t.tour.start();
    await flush();
    // The first stop plays its own scene at its own warp.
    expect(t.app.time.peek()).toMatchObject({ paused: false });
    expect(t.app.time.peek().warp).not.toBe(64);
    // Restored in the same call as the load, so no frame advances the visitor's scene at the
    // tour's warp, or plays it when they had it paused.
    t.tour.returnToSaved();
    expect(t.log.loads.at(-1)).toBe('Scenario A');
    expect(t.app.time.peek()).toMatchObject({ paused: true, warp: 64 });
  });

  it('opens the panels a stop asks for and closes them when no longer wanted', async () => {
    const fake = fakeApp(['waves', 'merger'], {});
    const stops: TourStop[] = [
      { id: 'p0', title: 'P', caption: 'c', notes: ['n'], scene: 'current', panels: ['waves'] },
      { id: 'p1', title: 'Q', caption: 'c', notes: ['n'], panels: ['waves', 'missing'] },
      { id: 'p2', title: 'R', caption: 'c', notes: ['n'] },
    ];
    const tour = createTour(fake.app, stops, { scenarios: [] });
    await tour.start();
    tour.next();
    tour.next();
    expect(fake.log.opened).toEqual(['waves']);
    expect(fake.log.closed).toEqual(['waves']);
    const narrow = fakeApp(['waves'], {});
    await createTour(narrow.app, stops, { scenarios: [], allowPanels: () => false }).start();
    expect(narrow.log.opened).toEqual([]);
  });
});

describe('tour engine: side branches (Rev 4)', async () => {
  const BRANCH_STOPS: readonly TourStop[] = [
    { id: 'b0', title: 'Deeper', caption: 'c', notes: ['n'], scene: { tour: 'hole' }, hole: { spin: 0.5 }, overlays: { ergosphere: true } },
    { id: 'b1', title: 'Needs a ship', caption: 'c', notes: ['n'], needs: ['ship'] },
    { id: 'b2', title: 'Elsewhere', caption: 'c', notes: ['n'], scene: { scenario: 'a' } },
    { id: 'b3', title: 'Last', caption: 'c', notes: ['n'] },
  ];
  const branches: TourBranch[] = [
    { id: 'deep', title: 'Deep', offer: 'O.', from: ['s1'], stops: BRANCH_STOPS, missions: ['m'] },
    // Offered where the build cannot show the first choice: at the first of its stops that it can.
    { id: 'fallback', title: 'Fallback', offer: 'O.', from: ['s3', 's2'], stops: BRANCH_STOPS, missions: ['m'] },
    // Too little of it can be shown: not offered.
    { id: 'thin', title: 'Thin', offer: 'O.', from: ['s1'], stops: [BRANCH_STOPS[1]!, BRANCH_STOPS[3]!], missions: ['m'] },
  ];

  function branchSetup(features: readonly string[] = ['merger']) {
    const fake = fakeApp(features, { a: sceneA, b: sceneB });
    const tour = createTour(fake.app, STOPS_UNDER_TEST, { scenarios: defs, scenes: TOUR_SCENES, branches });
    return { ...fake, tour };
  }

  it('offers a branch at its main stop, or the first of its stops the build shows, and not one with under two stops', async () => {
    const t = branchSetup();
    await t.tour.start();
    expect(t.tour.branchesAt(1).map((b) => b.id)).toEqual(['deep']);
    expect(t.tour.branchesAt(2).map((b) => b.id)).toEqual(['fallback']);
    expect(t.tour.branchAvailable('thin')).toBe(false);
    expect(t.tour.branchesAt(0)).toEqual([]);
  });

  it('walks a branch on its own order, keeping the scene its main stop had, and comes back to that stop', async () => {
    const t = branchSetup();
    await t.tour.start();
    t.tour.goTo(1);
    t.tour.enterBranch('deep');
    expect(t.tour.state.peek()).toMatchObject({ branch: 'deep', origin: 1, index: 0, order: [0, 2, 3] });
    // Same scene as the main stop: edited, not loaded again.
    expect(t.log.loads).toHaveLength(1);
    expect(t.log.edits.at(-1)!.command).toEqual({ type: 'editBody', id: HOLE_ID, patch: { chi: [0, 0, 0.5], disk: null } });
    expect(t.app.view.peek().overlays.ergosphere).toBe(true);
    t.tour.next();
    expect(t.log.scenarios).toEqual(['a']);
    t.tour.next();
    t.tour.next();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'ended', branch: 'deep' });
    t.tour.back();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', branch: 'deep', index: 3 });
    t.tour.next();
    t.tour.backToMain();
    // The main stop it came from, its scene loaded again and its own state restored.
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', branch: null, index: 1, origin: -1 });
    expect(t.log.loads).toHaveLength(2);
    expect(t.app.view.peek().overlays).toMatchObject({ horizon: true, ergosphere: false });
    expect(t.tour.state.peek().order).toEqual([0, 1, 2, 4, 5, 6, 8]);
  });

  it('goes back to the main tour from the first stop of a branch', async () => {
    const t = branchSetup();
    await t.tour.start(2);
    t.tour.enterBranch('fallback');
    expect(t.tour.state.peek()).toMatchObject({ branch: 'fallback', origin: 2, index: 0 });
    t.tour.back();
    expect(t.tour.state.peek()).toMatchObject({ branch: null, index: 2 });
  });

  it('continues in the branch after leaving mid-branch, and at the main stop after leaving from its end card', async () => {
    const t = branchSetup();
    await t.tour.start();
    t.tour.goTo(1);
    t.tour.enterBranch('deep');
    t.tour.next();
    t.tour.leave();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'idle', resumeAt: 2, resumeBranch: 'deep' });
    await t.tour.resume();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', branch: 'deep', index: 2, origin: 1 });
    t.tour.next();
    t.tour.next();
    expect(t.tour.state.peek().phase).toBe('ended');
    // As when the visitor goes to play the branch's mission.
    t.tour.leave();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'idle', branch: null, resumeAt: 1, resumeBranch: null });
    await t.tour.resume();
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', branch: null, index: 1 });
  });

  it('starts a branch from the start card, entered as if from the stop it is offered at', async () => {
    const t = branchSetup();
    await t.tour.start(undefined, 'deep');
    expect(t.tour.state.peek()).toMatchObject({ phase: 'running', branch: 'deep', index: 0, origin: 1 });
    t.tour.backToMain();
    expect(t.tour.state.peek()).toMatchObject({ branch: null, index: 1 });
    // A branch the build cannot show does not start.
    const u = branchSetup();
    await u.tour.start(undefined, 'thin');
    expect(u.tour.state.peek().phase).toBe('idle');
  });

  it('the real branches can each be walked to the end with every feature present', async () => {
    const fake = fakeApp(['merger', 'gw', 'probe', 'ship', 'tde', 'gas', 'waves', 'audio', 'gw.grid', 'disruption'], {});
    const { scenarios } = await import('../../src/registry/scenarios');
    const { BRANCHES } = await import('../../src/tour/branches');
    const tour = createTour(fake.app, STOPS, { scenarios, branches: BRANCHES });
    for (const b of BRANCHES) {
      expect(tour.branchAvailable(b.id), b.id).toBe(true);
      const origin = tour.originOf(b.id);
      await tour.start(origin);
      tour.enterBranch(b.id);
      const seen: string[] = [];
      while (tour.state.peek().phase === 'running') {
        seen.push(b.stops[tour.state.peek().index]!.id);
        tour.next();
      }
      expect(seen, b.id).toEqual(b.stops.map((s) => s.id));
      tour.backToMain();
      expect(tour.state.peek(), b.id).toMatchObject({ branch: null, index: origin });
    }
  });
});

describe('tour engine: try it', async () => {
  it('fires once, after the stop has set its own warp', async () => {
    const t = setup();
    await t.tour.start(4);
    await flush();
    expect(t.tour.state.peek().tried).toBe(false);
    const warp = t.app.time.peek().warp;
    t.app.setWarp(warp * 2);
    expect(t.tour.state.peek().tried).toBe(true);
    t.app.setWarp(warp);
    expect(t.tour.state.peek().tried).toBe(true);
    t.tour.back();
    expect(t.tour.state.peek().tried).toBe(false);
  });

  it('notices the camera going round', async () => {
    const t = setup();
    await t.tour.start();
    await flush();
    const ctx = { app: t.app, warp: 1, back: [0, 0, 1] as const };
    t.setPose({ ...t.app.camera.pose(), orientation: [0, 0, 0, 1] });
    expect(cameraTurned(40)(ctx)).toBe(false);
    const s = Math.sin(Math.PI / 4);
    t.setPose({ ...t.app.camera.pose(), orientation: [s, 0, 0, s] });
    expect(cameraTurned(40)(ctx)).toBe(true);
  });

  it('the real stops reach the end with every feature present, and back to the start', async () => {
    const fake = fakeApp(['merger', 'gw', 'probe', 'ship', 'tde', 'gas', 'waves', 'audio', 'gw.grid'], {});
    const { scenarios } = await import('../../src/registry/scenarios');
    const tour = createTour(fake.app, STOPS, { scenarios });
    await tour.start();
    const seen: string[] = [];
    while (tour.state.peek().phase === 'running') {
      seen.push(STOPS[tour.state.peek().index]!.id);
      tour.next();
    }
    expect(seen).toEqual(STOPS.map((s) => s.id));
    tour.back();
    let steps = 0;
    while (tour.state.peek().index !== 0 && steps++ < 50) tour.back();
    expect(tour.state.peek().index).toBe(0);
  });
});
