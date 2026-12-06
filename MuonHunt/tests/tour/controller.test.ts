// The tour's player, against the real game store with a fake engine and a fake scene: what each stop
// does to the game, that Back and Next keep it honest, that leaving at any stop leaves a fresh level,
// and that nothing is ever saved.
import { describe, expect, it } from 'vitest';
import type { Body, Sound } from '../../src/contracts';
import { createStore, type MuonStore } from '../../src/game/store';
import { createTour, type ExitReason, type TourController, type TourOptions } from '../../src/tour/controller';
import { finalWant, STEPS } from '../../src/tour/steps';
import { rig, ROOM, type Rig } from '../game/fixtures';

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Harness {
  r: Rig;
  store: MuonStore;
  tour: TourController;
  flights: Array<{ pose: { target: number[]; distance: number; azimuthDeg: number; elevationDeg: number }; ms: number }>;
  reveals: Array<Body[] | null>;
  sounds: Sound[];
  exits: ExitReason[];
  /** wait until the tour has done what its stop asked for */
  settled(): Promise<void>;
}

/** Where the visitor is when the tour begins. By default on level 1 itself, where a skip leaves a fresh
 *  level 1; elsewhere a skip takes them back to where they were. */
type From = 'level' | 'title' | 'campaign' | 'other level' | 'lab';

function setup(over: Partial<TourOptions> = {}, from: From = 'level'): Harness {
  const r = rig();
  const store = createStore(r.deps);
  if (from === 'level') store.actions.startLevel('one');
  else if (from === 'campaign') store.actions.openCampaign();
  else if (from === 'other level') store.actions.startLevel('two');
  else if (from === 'lab') store.actions.openLab('block');
  const flights: Harness['flights'] = [];
  const reveals: Harness['reveals'] = [];
  const sounds: Sound[] = [];
  const exits: ExitReason[] = [];
  const scene = {
    flyTo: (pose: Harness['flights'][number]['pose'], ms: number) => {
      flights.push({ pose, ms });
      return Promise.resolve();
    },
    reveal: (b: Body[] | null) => {
      reveals.push(b);
      return Promise.resolve();
    },
  };
  const tour = createTour({
    store, env: { scene, play: (s) => sounds.push(s) }, levelId: 'one', padId: 'p1', heightM: 9,
    manual: true, fadeMs: 0, loop: false, onExit: (reason) => exits.push(reason), ...over,
  });
  const settled = async (): Promise<void> => {
    for (let i = 0; i < 400; i++) {
      await store.idle();
      await tick();
      if (tour.settled.value && !store.running.value) return;
    }
    throw new Error('the tour never settled');
  };
  return { r, store, tour, flights, reveals, sounds, exits, settled };
}

const show = (h: Harness): { placed: number; days: number; mode: string; beams: boolean; claim: boolean } => ({
  placed: h.store.placements.value.length,
  days: h.store.exposure.value?.images[0]?.days ?? 0,
  mode: h.store.view.value.imageMode,
  beams: h.store.view.value.showBeams,
  claim: h.store.claim.value !== null,
});

const isFresh = (h: Harness): void => {
  const s = h.store;
  expect(s.screen.value).toBe('level');
  expect(s.level.value?.id).toBe('one');
  expect(s.placements.value).toEqual([]);
  expect(s.exposure.value?.muons ?? 0).toBe(0);
  expect(s.claim.value).toBeNull();
  expect(s.result.value).toBeNull();
  expect(s.revealed.value).toBeNull();
  expect(s.recon.value).toBeNull();
  expect(s.running.value).toBe(false);
  expect(s.view.value.imageMode).toBe('sigma');
  expect(s.hintsShown.value).toBe(0);
  expect(s.progress.value.stars).toEqual({});
  expect([...h.r.saved.keys()]).toEqual([]);
};

describe('opening', () => {
  it('opens the level, reports the first stop and puts the camera at its start', async () => {
    const h = setup();
    expect(h.tour.phase.value).toBe('idle');
    await h.tour.start();
    await h.settled();
    expect(h.tour.phase.value).toBe('running');
    expect(h.tour.index.value).toBe(0);
    expect(h.store.level.value?.id).toBe('one');
    expect(h.flights.length).toBeGreaterThan(0);
    // the sky: the camera looks up, from below the point it looks at
    expect(h.flights.at(-1)!.pose.elevationDeg).toBeLessThan(0);
    h.tour.dispose();
  });

  it('leaves at once, without touching the game, when the level it needs is not there', async () => {
    const h = setup({ levelId: 'no-such-level' }, 'title');
    await h.tour.start();
    expect(h.exits).toEqual(['aborted']);
    expect(h.store.screen.value).toBe('title');
  });
});

describe('stepping by hand', () => {
  it('shows at every stop what the stop wants, going forward', async () => {
    const h = setup();
    await h.tour.start();
    await h.settled();
    for (const [i, step] of STEPS.entries()) {
      if (i > 0) h.tour.next();
      await h.settled();
      const want = finalWant(step);
      const now = show(h);
      expect(now.placed, step.id).toBe(want.telescope ? 1 : 0);
      expect(now.days, step.id).toBe(want.days);
      if (want.telescope) {
        expect(now.mode, step.id).toBe(want.imageMode);
        expect(now.beams, step.id).toBe(want.beams);
      }
      expect(now.claim, step.id).toBe(want.marker);
      expect(h.tour.opened.value, step.id).toBe(want.open);
    }
    h.tour.dispose();
  });

  it('puts the marker on the patch at the drawings\' height, and opens the stone on the real hidden room', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(STEPS.findIndex((s) => s.id === 'dig'));
    await h.settled();
    const claim = h.store.claim.value!;
    // the fake engine has no peaks: the middle of the search box, at the height
    expect(claim.center).toEqual([0, 9, 0]);
    expect(claim.radiusM).toBe(2);
    expect(h.reveals.at(-1)).toEqual([ROOM]);
    expect(h.sounds).toContain('dig');
    // the game itself never got an answer
    expect(h.store.result.value).toBeNull();
    expect(h.store.revealed.value).toBeNull();
    expect(h.r.saved.size).toBe(0);
    h.tour.dispose();
  });

  it('goes back from a week to a day by clearing and counting again', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(STEPS.findIndex((s) => s.id === 'week'));
    await h.settled();
    expect(show(h).days).toBe(7);
    h.r.engine.calls.length = 0;
    h.tour.back();
    await h.settled();
    expect(show(h)).toMatchObject({ placed: 1, days: 1, mode: 'counts', beams: false });
    expect(h.r.engine.names()).toContain('reset');
    h.tour.dispose();
  });

  it('closes the stone and lifts the marker when the visitor steps back from the dig', async () => {
    const h = setup();
    await h.tour.start();
    const dig = STEPS.findIndex((s) => s.id === 'dig');
    h.tour.goTo(dig);
    await h.settled();
    h.tour.back();
    await h.settled();
    expect(h.store.claim.value).toBeNull();
    expect(h.tour.opened.value).toBe(false);
    expect(h.reveals.at(-1)).toBeNull();
    h.tour.dispose();
  });

  it('cuts a count short when the visitor moves on, then settles on the new stop', async () => {
    const h = setup();
    h.r.engine.manual = true;
    await h.tour.start();
    h.tour.goTo(STEPS.findIndex((s) => s.id === 'week'));
    for (let i = 0; i < 50 && !h.store.running.value; i++) await tick();
    expect(h.store.running.value).toBe(true);
    h.tour.goTo(0);
    h.r.engine.finish();
    h.r.engine.manual = false;
    await h.settled();
    expect(show(h).placed).toBe(0);
    expect(h.tour.index.value).toBe(0);
    h.tour.dispose();
  });
});

describe('where a skip goes', () => {
  const skipFrom = async (from: From): Promise<Harness> => {
    const h = setup({}, from);
    await h.store.idle();
    await h.tour.start();
    h.tour.goTo(6);
    await h.settled();
    h.tour.skip();
    await h.store.idle();
    return h;
  };

  it('returns to the title when the tour began there, leaving nothing behind', async () => {
    const h = await skipFrom('title');
    expect(h.store.screen.value).toBe('title');
    expect(h.store.level.value).toBeNull();
    expect(h.store.placements.value).toEqual([]);
    expect(h.store.running.value).toBe(false);
    expect(h.exits).toEqual(['skipped']);
    expect(h.store.progress.value.stars).toEqual({});
    expect([...h.r.saved.keys()]).toEqual([]);
  });

  it('returns to the list of expeditions when it began there', async () => {
    const h = await skipFrom('campaign');
    expect(h.store.screen.value).toBe('campaign');
    expect(h.store.level.value).toBeNull();
  });

  it('returns to a fresh copy of the level it began on', async () => {
    const h = await skipFrom('other level');
    expect(h.store.screen.value).toBe('level');
    expect(h.store.level.value?.id).toBe('two');
    expect(h.store.placements.value).toEqual([]);
    expect(h.store.exposure.value?.muons ?? 0).toBe(0);
  });

  it('returns to the lab it began in', async () => {
    const h = await skipFrom('lab');
    expect(h.store.screen.value).toBe('lab');
    expect(h.store.site.value?.id).toBe('block');
    expect(h.store.placements.value).toEqual([]);
  });

  it('still opens level 1 when the tour is finished, wherever it began', async () => {
    const h = setup({}, 'title');
    await h.tour.start();
    h.tour.goTo(STEPS.length - 1);
    await h.settled();
    h.tour.next();
    await h.store.idle();
    expect(h.exits).toEqual(['finished']);
    isFresh(h);
  });

  it('does not move the camera when it goes back to a screen of its own', async () => {
    const h = setup({}, 'title');
    await h.tour.start();
    h.tour.goTo(4);
    await h.settled();
    const flown = h.flights.length;
    h.tour.skip();
    await h.store.idle();
    expect(h.flights.length).toBe(flown);
  });
});

describe('leaving', () => {
  it('leaves a fresh level 1 from every stop, and saves nothing', async () => {
    for (let i = 0; i < STEPS.length; i++) {
      const h = setup();
      await h.tour.start();
      h.tour.goTo(i);
      await h.settled();
      h.tour.skip();
      await h.store.idle();
      isFresh(h);
      expect(h.exits, `stop ${i + 1}`).toEqual(['skipped']);
      expect(h.tour.phase.value).toBe('closed');
      // a stone the tour opened is shut again
      if (finalWant(STEPS[i]!).open) expect(h.reveals.at(-1)).toBeNull();
      // and the camera is sent back to the level's own view
      expect(h.flights.at(-1)!.pose.distance).toBe(50);
    }
  });

  it('finishes from the last stop with Next, as "finished"', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(STEPS.length - 1);
    await h.settled();
    isFresh(h);
    h.tour.next();
    await h.store.idle();
    expect(h.exits).toEqual(['finished']);
    isFresh(h);
  });

  it('can run again straight after, and is clean again', async () => {
    const first = setup();
    await first.tour.start();
    first.tour.goTo(7);
    await first.settled();
    first.tour.skip();
    await first.store.idle();
    // a second tour on the same store
    const flights: unknown[] = [];
    const again = createTour({
      store: first.store, env: { scene: { flyTo: (p: unknown) => (flights.push(p), Promise.resolve()), reveal: () => Promise.resolve() } },
      levelId: 'one', padId: 'p1', heightM: 9, manual: true, fadeMs: 0, loop: false,
    });
    await again.start();
    again.goTo(9);
    for (let i = 0; i < 200 && !(first.store.claim.value && again.settled.value); i++) {
      await first.store.idle();
      await tick();
    }
    expect(first.store.claim.value).not.toBeNull();
    again.skip();
    await first.store.idle();
    isFresh(first);
  });

  it('leaves without a word when the game is taken somewhere else, and does not drag it back', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(5);
    await h.settled();
    h.store.actions.openLab('block');
    await tick();
    await tick();
    expect(h.exits).toEqual(['aborted']);
    expect(h.store.screen.value).toBe('lab');
  });

  it('leaves the game fresh when it is torn down, without calling back', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(6);
    await h.settled();
    h.tour.dispose();
    await h.store.idle();
    expect(h.exits).toEqual([]);
    isFresh(h);
  });
});

describe('playing by itself', () => {
  async function play(h: Harness, seconds: number, dt = 0.1): Promise<void> {
    // the loop clamps a frame to a tenth of a second, as a stalled page would
    for (let t = 0, n = 0; t < seconds; t += Math.min(dt, 0.1), n++) {
      h.tour.tick(dt);
      if (n % 4 === 0) {
        await h.store.idle();
        await tick();
      }
    }
  }

  it('moves from stop to stop when each hold is up, and asks the camera for a pose every frame', async () => {
    const h = setup({ manual: false });
    await h.tour.start();
    expect(h.tour.index.value).toBe(0);
    const before = h.flights.length;
    await play(h, STEPS[0]!.holdS - 1);
    expect(h.tour.index.value).toBe(0);
    await play(h, 1.4);
    expect(h.tour.index.value).toBe(1);
    // a new pose on nearly every tick, asked for without a flight time
    expect(h.flights.length - before).toBeGreaterThan(70);
    expect(h.flights.slice(before).every((f) => f.ms === 0)).toBe(true);
    h.tour.dispose();
  });

  it('makes the things of a stop happen a little way into it', async () => {
    const h = setup({ manual: false });
    await h.tour.start();
    h.tour.goTo(STEPS.findIndex((s) => s.id === 'telescope'));
    await play(h, 1.2);
    expect(show(h).placed).toBe(0);
    await play(h, 1.2);
    expect(show(h).placed).toBe(1);
    h.tour.dispose();
  });

  it('stops the clock while paused and goes on from where it was', async () => {
    const h = setup({ manual: false });
    await h.tour.start();
    await play(h, 3);
    h.tour.togglePause();
    expect(h.tour.paused.value).toBe(true);
    await play(h, 30);
    expect(h.tour.index.value).toBe(0);
    h.tour.togglePause();
    await play(h, STEPS[0]!.holdS - 3 + 0.5);
    expect(h.tour.index.value).toBe(1);
    h.tour.dispose();
  });

  it('plays all the way to the last stop and waits there', async () => {
    const h = setup({ manual: false });
    await h.tour.start();
    await play(h, 100, 0.1);
    expect(h.tour.index.value).toBe(STEPS.length - 1);
    await play(h, 30, 0.1);
    expect(h.tour.index.value).toBe(STEPS.length - 1);
    expect(h.tour.phase.value).toBe('running');
    isFresh(h);
    h.tour.dispose();
  });

  it('does not play when stepping by hand', async () => {
    const h = setup({ manual: true });
    await h.tour.start();
    await play(h, 40);
    expect(h.tour.index.value).toBe(0);
    h.tour.togglePause();
    expect(h.tour.paused.value).toBe(false);
    h.tour.dispose();
  });
});

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('Back or a hung engine while the tour is preparing', () => {
  it('does not open level 1 over a Back pressed during the first fade', async () => {
    const h = setup({ fadeMs: 40 }, 'campaign');
    const started = h.tour.start();
    expect(h.tour.phase.value).toBe('starting');
    h.store.actions.openTitle();
    await started;
    await pause(120);
    expect(h.exits).toEqual(['aborted']);
    expect(h.tour.phase.value).toBe('closed');
    // the visitor is where Back took them, not on level 1
    expect(h.store.screen.value).toBe('title');
    expect(h.store.level.value).toBeNull();
  });

  it('does not run over the list of expeditions when Back comes after level 1 opened', async () => {
    const h = setup({ fadeMs: 40 }, 'campaign');
    const started = h.tour.start();
    await pause(60);
    expect(h.store.level.value?.id).toBe('one');
    expect(h.tour.phase.value).toBe('starting');
    h.store.actions.openCampaign();
    await started;
    await pause(120);
    expect(h.exits).toEqual(['aborted']);
    expect(h.tour.phase.value).toBe('closed');
    expect(h.store.screen.value).toBe('campaign');
  });

  it('is told its own opening of level 1 from the visitor leaving it', async () => {
    const h = setup({ fadeMs: 20 }, 'title');
    await h.tour.start();
    await h.settled();
    expect(h.exits).toEqual([]);
    expect(h.tour.phase.value).toBe('running');
    expect(h.store.level.value?.id).toBe('one');
    h.tour.dispose();
  });

  it('can be skipped while it prepares, and then does not open level 1 behind the visitor', async () => {
    const h = setup({ fadeMs: 40 }, 'title');
    const started = h.tour.start();
    h.tour.skip();
    await started;
    await pause(120);
    expect(h.exits).toEqual(['skipped']);
    expect(h.store.screen.value).toBe('title');
    expect(h.store.level.value).toBeNull();
  });

  it('gives up on an engine that never answers and puts the visitor back', async () => {
    const h = setup({ prepareMs: 40 }, 'campaign');
    h.r.engine.configure = () => new Promise<void>(() => undefined);
    await h.tour.start();
    expect(h.exits).toEqual(['skipped']);
    expect(h.tour.phase.value).toBe('closed');
    expect(h.tour.lastError()).toContain('not ready');
    expect(h.store.screen.value).toBe('campaign');
  });
});

describe('the chime after the dig', () => {
  it('is dropped when the stone closes, so a second dig within 1.5 s plays only its own', async () => {
    const h = setup();
    await h.tour.start();
    const dig = STEPS.findIndex((s) => s.id === 'dig');
    h.tour.goTo(dig);
    await h.settled();
    expect(h.sounds.filter((s) => s === 'dig')).toHaveLength(1);
    h.tour.back();
    await h.settled();
    h.tour.goTo(dig);
    await h.settled();
    expect(h.sounds.filter((s) => s === 'dig')).toHaveLength(2);
    const reopened = Date.now();
    await pause(1700 - Math.min(400, Date.now() - reopened));
    await pause(300);
    expect(h.sounds.filter((s) => s === 'find')).toHaveLength(1);
    h.tour.dispose();
  });

  it('does not play at all when the tour leaves before it is due', async () => {
    const h = setup();
    await h.tour.start();
    h.tour.goTo(STEPS.findIndex((s) => s.id === 'dig'));
    await h.settled();
    h.tour.skip();
    await pause(1800);
    expect(h.sounds.filter((s) => s === 'find')).toHaveLength(0);
  });
});
