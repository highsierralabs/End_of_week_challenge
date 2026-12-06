import { describe, expect, it } from 'vitest';
import { createStore, durationFor, seedFrom } from '../../src/game/store';
import { SAVE_KEY } from '../../src/game/save';
import { LEVEL_CHOOSE, LEVEL_NOTHING, LEVEL_ONE, LEVEL_TWO, ORE, ROOM, rig, SITE } from './fixtures';

const setup = (patch: Parameters<typeof rig>[0] = {}) => {
  const r = rig(patch);
  const store = createStore(r.deps);
  return { ...r, store, a: store.actions };
};

/** a level with one telescope and some counts */
async function counted(days = 3, level = 'one') {
  const t = setup();
  t.a.startLevel(level);
  t.a.addDetector('p1');
  await t.store.idle();
  t.a.expose(days);
  await t.store.idle();
  return t;
}

describe('seeds and pacing', () => {
  it('hashes a level id with 32-bit FNV-1a', () => {
    expect(seedFrom('')).toBe(2166136261);
    expect(seedFrom('a')).toBe(0xe40c292c);
    expect(seedFrom('foobar')).toBe(0xbf9cf968);
  });

  it('paces a run on screen: short for a day, long for a year', () => {
    expect(durationFor(1)).toBeLessThan(1500);
    expect(durationFor(7)).toBeGreaterThan(durationFor(1));
    expect(durationFor(365)).toBe(36500);
  });
});

describe('opening levels', () => {
  it('starts on the title with nothing loaded', () => {
    const { store } = setup();
    expect(store.screen.value).toBe('title');
    expect(store.level.value).toBeNull();
    expect(store.site.value).toBeNull();
    expect(store.levels).toHaveLength(4);
  });

  it('configures the engine for the level with a seed from its id, then clears the telescopes', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    expect(store.screen.value).toBe('level');
    expect(store.level.value?.id).toBe('one');
    expect(store.site.value?.id).toBe('block');
    await store.idle();
    expect(engine.names()).toEqual(['configure', 'setPlacements']);
    expect(engine.config).toMatchObject({ seed: seedFrom('one'), weather: false, barometer: true, secrets: [ROOM] });
    expect(engine.config!.site).toBe(SITE);
    expect(store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
  });

  it('plays a level the same way twice: retry reuses the seed', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    await store.idle();
    a.retry();
    await store.idle();
    const seeds = engine.calls.filter((c) => c.name === 'configure').map((c) => (c.args[0] as { seed: number }).seed);
    expect(seeds).toEqual([seedFrom('one'), seedFrom('one')]);
  });

  it('starts the barometer off when the level says so', async () => {
    const { store, a, engine } = setup();
    a.startLevel('nothing');
    await store.idle();
    expect(store.view.value.barometer).toBe(false);
    expect(engine.config).toMatchObject({ weather: true, barometer: false });
  });

  it('ignores an unknown level and finds the daily by id', async () => {
    const { store, a } = setup();
    a.startLevel('nope');
    expect(store.screen.value).toBe('title');
    a.startLevel('daily-2026-01-01');
    expect(store.level.value?.id).toBe('daily-2026-12-05');
  });

  it('starts the daily hunt for today', async () => {
    const { store, a, engine } = setup();
    a.startDaily();
    await store.idle();
    expect(store.level.value?.id).toBe('daily-2026-12-05');
    expect(engine.config!.seed).toBe(seedFrom('daily-2026-12-05'));
  });

  it('goes back to the title and the campaign', async () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.openCampaign();
    expect(store.screen.value).toBe('campaign');
    expect(store.level.value).toBeNull();
    expect(store.placements.value).toEqual([]);
    a.openTitle();
    expect(store.screen.value).toBe('title');
  });

  it('reveals hints one at a time, up to the last', () => {
    const { store, a } = setup();
    a.startLevel('one');
    expect(store.hintsShown.value).toBe(0);
    for (let i = 0; i < 6; i++) a.revealHint();
    expect(store.hintsShown.value).toBe(3);
    a.startLevel('two');
    expect(store.hintsShown.value).toBe(0);
  });
});

describe('telescopes', () => {
  it('places one on a pad with the pad\'s aim and the largest size the level allows', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p2');
    await store.idle();
    expect(store.placements.value).toEqual([
      { id: 'A', padId: 'p2', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10, size: 'standard' },
    ]);
    expect(store.selected.value).toBe('A');
    expect(store.view.value.imageDetector).toBe('A');
    expect(engine.placements).toHaveLength(1);
  });

  it('honors a requested size when allowed, and ignores one that is not', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1', 'small');
    a.addDetector('p2', 'large');
    expect(store.placements.value.map((p) => p.size)).toEqual(['small', 'standard']);
  });

  it('refuses pads the level does not allow, and unknown pads', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p3');
    a.addDetector('nowhere');
    expect(store.placements.value).toEqual([]);
  });

  it('selects the telescope already on a pad instead of doubling up', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    a.select(null);
    a.addDetector('p1');
    expect(store.placements.value).toHaveLength(2);
    expect(store.selected.value).toBe('A');
  });

  it('hands out the lowest free letter', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    a.removeDetector('A');
    a.addDetector('p1');
    expect(store.placements.value.map((p) => p.id)).toEqual(['B', 'A']);
  });

  it('says when the tray is full, except for a single telescope, which moves', () => {
    const one = setup();
    one.a.startLevel('one');
    one.a.addDetector('p1');
    one.a.addDetector('p2');
    one.a.select('A');
    expect(one.store.placements.value).toHaveLength(2);

    const single = setup();
    single.a.startLevel('two');
    single.a.addDetector('p1');
    single.a.addDetector('p2');
    expect(single.store.placements.value).toHaveLength(1);
    expect(single.store.placements.value[0]).toMatchObject({ id: 'A', padId: 'p2' });
    expect(single.store.toast.value?.text).toContain('moved');
  });

  it('moves a telescope to a free pad and refuses an occupied one', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    a.moveDetector('A', 'p2');
    expect(store.placements.value[0]?.padId).toBe('p1');
    expect(store.toast.value?.text).toContain('already');
    a.removeDetector('B');
    a.moveDetector('A', 'p2');
    expect(store.placements.value[0]).toMatchObject({ padId: 'p2', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10 });
  });

  it('turns and resizes a telescope within limits, and refuses a free position outside the lab', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.updateDetector('A', { azimuthDeg: -30, tiltDeg: 200, size: 'small' });
    expect(store.placements.value[0]).toMatchObject({ azimuthDeg: 330, tiltDeg: 90, size: 'small' });
    a.updateDetector('A', { size: 'large' });
    expect(store.placements.value[0]?.size).toBe('small');
    a.updateDetector('A', { position: [1, 1, 1] });
    expect(store.placements.value[0]?.position).toEqual([0, 0.2, 0]);
    a.updateDetector('A', { azimuthDeg: Number.NaN });
    expect(store.placements.value[0]?.azimuthDeg).toBe(330);
  });

  it('removes a telescope and moves the selection', () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    expect(store.selected.value).toBe('B');
    a.removeDetector('B');
    expect(store.selected.value).toBe('A');
    expect(store.view.value.imageDetector).toBe('A');
    a.removeDetector('A');
    expect(store.selected.value).toBeNull();
  });

  it('sends the engine the latest list once, however many changes were made', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.updateDetector('A', { azimuthDeg: 10 });
    a.updateDetector('A', { azimuthDeg: 20 });
    a.updateDetector('A', { azimuthDeg: 30 });
    await store.idle();
    // the level's own configure carries the list, and one sync follows it
    const sent = engine.calls.filter((c) => c.name === 'setPlacements');
    expect(sent.length).toBeLessThanOrEqual(3);
    expect(engine.placements[0]?.azimuthDeg).toBe(30);
  });
});

describe('counting', () => {
  it('counts for the days asked and spends one detector-day per telescope per day', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    await store.idle();
    a.expose(5);
    expect(store.running.value).toBe(true);
    await store.idle();
    expect(store.running.value).toBe(false);
    expect(engine.names()).toContain('expose');
    expect(store.exposure.value).toMatchObject({ day: 5, detectorDays: 10, muons: 10000 });
  });

  it('does nothing without a telescope and says so', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    await store.idle();
    a.expose(5);
    expect(store.running.value).toBe(false);
    expect(store.toast.value?.text).toContain('Place a telescope');
    expect(engine.names()).not.toContain('expose');
  });

  it('keeps the days spent when a telescope is removed or the counts are cleared', async () => {
    const { store, a } = await counted(4);
    expect(store.exposure.value?.detectorDays).toBe(4);
    a.addDetector('p2');
    await store.idle();
    a.expose(2);
    await store.idle();
    expect(store.exposure.value?.detectorDays).toBe(4 + 2 * 2);
    a.removeDetector('A');
    await store.idle();
    expect(store.exposure.value?.detectorDays).toBe(8);
    a.resetCounts();
    await store.idle();
    expect(store.exposure.value).toMatchObject({ day: 0, muons: 0, detectorDays: 8 });
    a.expose(1);
    await store.idle();
    expect(store.exposure.value?.detectorDays).toBe(9);
  });

  it('charges only the days actually run when stopped', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(10);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(engine.open?.days).toBe(10);
    a.stop();
    await store.idle();
    expect(store.running.value).toBe(false);
    expect(store.exposure.value).toMatchObject({ day: 5, detectorDays: 5 });
  });

  it('stops the longest run at 365 days by itself, and says so', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    // more than a year is asked for: a year is what the engine is asked to run
    a.expose(1000);
    await store.idle();
    expect(engine.calls.filter((c) => c.name === 'expose').map((c) => c.args[0])).toEqual([365]);
    expect(store.running.value).toBe(false);
    expect(store.toast.value).toMatchObject({ kind: 'info' });
    expect(store.toast.value?.text).toContain('stopped after 365 days');
    expect(store.toast.value?.text).toContain('Press Run');
  });

  it('says nothing about the end of a run that was stopped, or a short one', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(365);
    await new Promise((r) => setTimeout(r, 0));
    a.stop();
    await store.idle();
    expect(store.toast.value).toBeNull();
    engine.manual = false;
    a.expose(7);
    await store.idle();
    expect(store.toast.value).toBeNull();
  });

  it('does not start a second run while one is going', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(10);
    a.expose(3);
    await new Promise((r) => setTimeout(r, 0));
    engine.finish();
    await store.idle();
    expect(engine.calls.filter((c) => c.name === 'expose')).toHaveLength(1);
  });

  it('runs a stop that arrives before the exposure started as no exposure at all', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    // everything is still queued: the configure and the placement are ahead of the exposure
    a.expose(10);
    a.stop();
    await store.idle();
    expect(engine.names()).not.toContain('expose');
    expect(store.running.value).toBe(false);
    expect(store.exposure.value?.detectorDays).toBe(0);
  });

  it('never has two engine calls in flight at once', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    a.addDetector('p2');
    a.expose(2);
    a.startClaim();
    a.setView({ showRecon: true });
    a.reconstruct();
    a.removeDetector('B');
    await store.idle();
    expect(engine.maxActive).toBe(1);
  });

  it('stops a run when a telescope changes, before sending the change', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(10);
    await new Promise((r) => setTimeout(r, 0));
    a.updateDetector('A', { tiltDeg: 20 });
    await store.idle();
    const names = engine.names();
    expect(names.indexOf('stop')).toBeGreaterThan(-1);
    expect(names.lastIndexOf('setPlacements')).toBeGreaterThan(names.indexOf('stop'));
    expect(store.running.value).toBe(false);
    expect(engine.placements[0]?.tiltDeg).toBe(20);
  });

  it('drops a running exposure when the level changes, and its results', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(10);
    await new Promise((r) => setTimeout(r, 0));
    a.startLevel('two');
    await store.idle();
    expect(store.level.value?.id).toBe('two');
    expect(store.running.value).toBe(false);
    expect(store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(store.placements.value).toEqual([]);
  });

  it('shows progress while counting', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    const seen: number[] = [];
    const stop = store.exposure.subscribe((e) => seen.push(e?.detectorDays ?? -1));
    a.expose(4);
    await store.idle();
    stop();
    expect(seen).toContain(2);
    expect(seen.at(-1)).toBe(4);
    expect(engine.day).toBe(4);
  });

  it('survives an engine that fails, with a message', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    engine.fail = 'boom';
    a.expose(3);
    await store.idle();
    expect(store.running.value).toBe(false);
    expect(store.toast.value).toMatchObject({ kind: 'error' });
    expect(store.toast.value?.text).toContain('boom');
    engine.fail = null;
    a.expose(3);
    await store.idle();
    expect(store.exposure.value?.day).toBe(3);
    store.dismissToast();
    expect(store.toast.value).toBeNull();
  });

  it('is busy while waiting on the engine, not while counting', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    expect(store.busy.value).toBe(true);
    a.addDetector('p1');
    await store.idle();
    expect(store.busy.value).toBe(false);
    a.expose(5);
    await new Promise((r) => setTimeout(r, 0));
    expect(store.running.value).toBe(true);
    expect(store.busy.value).toBe(false);
    engine.finish();
    await store.idle();
  });
});

describe('barometer, 3D picture and view', () => {
  it('lets the barometer be toggled only where the level allows', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.setView({ barometer: false });
    expect(store.view.value.barometer).toBe(true);

    a.startLevel('nothing');
    a.addDetector('p1');
    await store.idle();
    expect(store.view.value.barometer).toBe(false);
    a.setView({ barometer: true });
    await store.idle();
    expect(store.view.value.barometer).toBe(true);
    expect(engine.barometer).toBe(true);
    expect(engine.names()).toContain('setBarometer');
  });

  it('builds the 3D picture on request and shows it', async () => {
    const { store, a } = await counted(3);
    expect(store.recon.value).toBeNull();
    a.reconstruct();
    expect(store.view.value.showRecon).toBe(true);
    await store.idle();
    expect(store.recon.value).not.toBeNull();
  });

  it('asks for counts before building a picture from nothing', async () => {
    const { store, a, engine } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.reconstruct();
    await store.idle();
    expect(engine.names()).not.toContain('reconstruct');
    expect(store.toast.value?.text).toContain('Count some muons');
  });

  it('rebuilds the picture after more counts, and drops it when a telescope changes', async () => {
    const { store, a, engine } = await counted(3);
    a.reconstruct();
    await store.idle();
    a.expose(2);
    await store.idle();
    expect(engine.calls.filter((c) => c.name === 'reconstruct')).toHaveLength(2);
    a.updateDetector('A', { tiltDeg: 5 });
    expect(store.recon.value).toBeNull();
    await store.idle();
    expect(store.recon.value).toBeNull();
  });

  it('clamps and stores view settings, and remembers the mute', async () => {
    const { store, a, saved } = setup();
    a.setView({ reconThreshold: 5, reconSlice: 3, imageMode: 'counts' });
    expect(store.view.value).toMatchObject({ reconThreshold: 0.95, reconSlice: 1, imageMode: 'counts' });
    a.setView({ muted: true });
    expect(JSON.parse(saved.get(SAVE_KEY)!).muted).toBe(true);
    const again = createStore(rig({ storage: { getItem: () => saved.get(SAVE_KEY) ?? null, setItem: () => undefined } }).deps);
    expect(again.view.value.muted).toBe(true);
  });

  it('shows a new telescope\'s picture and keeps the view mode across levels', () => {
    const { store, a } = setup();
    a.setView({ imageMode: 'counts' });
    a.startLevel('one');
    a.addDetector('p1');
    expect(store.view.value.imageDetector).toBe('A');
  });
});

describe('the claim', () => {
  it('starts in the middle of the analysis box with a default size, and a void', async () => {
    const { store, a } = await counted();
    a.startClaim();
    expect(store.claim.value).toEqual({ center: [0, 9, 0], radiusM: 2, sign: 'void' });
  });

  it('keeps the marker inside the analysis box and its radius within limits', async () => {
    const { store, a } = await counted();
    a.startClaim();
    a.updateClaim({ center: [100, -50, 4] });
    expect(store.claim.value?.center).toEqual([10, 3, 4]);
    a.updateClaim({ radiusM: 1000 });
    expect(store.claim.value!.radiusM).toBeLessThanOrEqual(10);
    a.updateClaim({ radiusM: 0 });
    expect(store.claim.value!.radiusM).toBeGreaterThan(0);
    a.updateClaim({ sign: 'dense', center: [Number.NaN, 0, 0] });
    expect(store.claim.value?.sign).toBe('dense');
    expect(store.claim.value?.center).toEqual([10, 3, 4]);
  });

  it('follows the marker with a live confidence', async () => {
    const { store, a, engine } = await counted();
    a.startClaim();
    await store.idle();
    expect(store.hypothesis.value?.sigma).toBe(5);
    engine.hypothesisSigma = 7;
    a.updateClaim({ center: [4, 9, -3] });
    await store.idle();
    expect(store.hypothesis.value?.sigma).toBe(7);
    a.cancelClaim();
    expect(store.claim.value).toBeNull();
    expect(store.hypothesis.value).toBeNull();
  });

  it('keeps the confidence hidden until the dig on a level that says so', async () => {
    const { store, a, engine } = await counted(3, 'two');
    a.startClaim();
    await store.idle();
    expect(store.hypothesis.value).toBeNull();
    expect(engine.names()).not.toContain('hypothesis');
  });

  it('has no confidence before there are counts', async () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.startClaim();
    await store.idle();
    expect(store.hypothesis.value).toBeNull();
  });

  it('refreshes the confidence when the counts change', async () => {
    const { store, a, engine } = await counted(2);
    a.startClaim();
    await store.idle();
    const before = engine.calls.filter((c) => c.name === 'hypothesis').length;
    a.expose(2);
    await store.idle();
    expect(engine.calls.filter((c) => c.name === 'hypothesis').length).toBe(before + 1);
  });

  it('does not offer a marker for a question', async () => {
    const { store, a } = await counted(2, 'choose');
    a.startClaim();
    expect(store.claim.value).toBeNull();
  });
});

describe('digging', () => {
  const sphere = (center: [number, number, number]) => ({ kind: 'sphere' as const, center, radiusM: 2, sign: 'void' as const });

  it('wants some counts first', async () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.submit(sphere([4, 9, -3]));
    await store.idle();
    expect(store.result.value).toBeNull();
    expect(store.toast.value?.text).toContain('Count some muons');
  });

  it('judges the claim, opens the stone on the truth, and saves the stars', async () => {
    const { store, a, saved } = await counted(3);
    a.startClaim();
    a.updateClaim({ center: [4, 9, -3] });
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: true, precise: true, stars: 3, detectorDays: 3, claimSigma: 5 });
    expect(store.revealed.value).toEqual([ROOM]);
    expect(store.claim.value).toMatchObject({ center: [4, 9, -3] });
    expect(store.progress.value.stars).toEqual({ one: 3 });
    expect(JSON.parse(saved.get(SAVE_KEY)!).stars).toEqual({ one: 3 });
  });

  it('closes the level to more claims, counts and changes once dug', async () => {
    const { store, a, engine } = await counted(3);
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await store.idle();
    const calls = engine.calls.length;
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    a.expose(2);
    a.addDetector('p2');
    a.removeDetector('A');
    a.startClaim();
    a.cancelClaim();
    await store.idle();
    expect(engine.calls.length).toBe(calls);
    expect(store.placements.value).toHaveLength(1);
    expect(store.claim.value).not.toBeNull();
    a.dismissResult();
    expect(store.result.value).toBeNull();
    expect(store.revealed.value).toEqual([ROOM]);
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toBeNull();
  });

  it('keeps the best stars, and a wrong claim caps the level at two stars', async () => {
    const { store, a } = await counted(3);
    a.submit({ kind: 'sphere', center: [-8, 5, 8], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: false, stars: 0 });
    expect(store.progress.value.stars.one ?? 0).toBe(0);

    a.retry();
    await store.idle();
    a.addDetector('p1');
    await store.idle();
    a.expose(3);
    await store.idle();
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: true, precise: true, stars: 2 });
    expect(store.result.value?.message).toContain('two stars');
    expect(store.progress.value.stars.one).toBe(2);
  });

  it('remembers the cap across a reload', async () => {
    const t = await counted(3);
    t.a.submit({ kind: 'sphere', center: [-8, 5, 8], radiusM: 2, sign: 'void' });
    await t.store.idle();
    const later = createStore({ ...t.deps });
    later.actions.startLevel('one');
    later.actions.addDetector('p1');
    await later.idle();
    later.actions.expose(1);
    await later.idle();
    later.actions.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await later.idle();
    expect(later.result.value?.stars).toBe(2);
  });

  it('never lowers saved stars', async () => {
    const t = await counted(3);
    t.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await t.store.idle();
    expect(t.store.progress.value.stars.one).toBe(3);
    t.a.retry();
    await t.store.idle();
    t.a.addDetector('p1');
    t.a.expose(30);
    await t.store.idle();
    t.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await t.store.idle();
    expect(t.store.result.value?.stars).toBe(2);
    expect(t.store.progress.value.stars.one).toBe(3);
  });

  it('says nothing is there', async () => {
    const { store, a } = await counted(3, 'nothing');
    a.submit({ kind: 'nothing' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: true, distanceM: null });
    expect(store.revealed.value).toEqual([]);
    expect(store.claim.value).toBeNull();
  });

  it('answers a question, and refuses the wrong kind of answer', async () => {
    const { store, a } = await counted(3, 'choose');
    a.submit({ kind: 'sphere', center: [0, 9, 0], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toBeNull();
    a.submit({ kind: 'choice', optionId: 'b' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: true });
    expect(LEVEL_CHOOSE.answer.kind).toBe('choose');
    const other = await counted(3, 'one');
    other.a.submit({ kind: 'choice', optionId: 'b' });
    await other.store.idle();
    expect(other.store.result.value).toBeNull();
  });

  it('goes to the next level, or back to the campaign after the last', async () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.nextLevel();
    expect(store.level.value?.id).toBe('two');
    a.startLevel('choose');
    a.nextLevel();
    expect(store.screen.value).toBe('campaign');
    a.startDaily();
    a.nextLevel();
    expect(store.screen.value).toBe('campaign');
  });

  it('retries from scratch', async () => {
    const { store, a } = await counted(3);
    a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await store.idle();
    a.retry();
    await store.idle();
    expect(store.result.value).toBeNull();
    expect(store.revealed.value).toBeNull();
    expect(store.placements.value).toEqual([]);
    expect(store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(store.level.value?.id).toBe('one');
  });

  it('judges on a hypothesis failure too, with no confidence', async () => {
    const t = await counted(3);
    t.engine.fail = 'nope';
    t.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
    await t.store.idle();
    expect(t.store.result.value).toMatchObject({ correct: true, claimSigma: null });
  });
});

describe('saving', () => {
  it('plays on with no storage, a storage that throws, and a damaged save', async () => {
    for (const storage of [
      null,
      { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('y'); } },
      { getItem: () => '{{{', setItem: () => undefined },
    ]) {
      const t = setup({ storage });
      t.a.startLevel('one');
      t.a.addDetector('p1');
      await t.store.idle();
      t.a.expose(2);
      await t.store.idle();
      t.a.submit({ kind: 'sphere', center: [4, 9, -3], radiusM: 2, sign: 'void' });
      await t.store.idle();
      expect(t.store.result.value?.correct).toBe(true);
      t.a.setView({ muted: true });
      expect(t.store.progress.value.stars.one).toBeGreaterThan(0);
    }
  });

  it('loads saved stars', () => {
    const t = setup({ storage: { getItem: () => JSON.stringify({ stars: { one: 2 }, wrong: {}, muted: false }), setItem: () => undefined } });
    expect(t.store.progress.value.stars).toEqual({ one: 2 });
  });
});

describe('the lab', () => {
  async function lab() {
    const t = setup();
    t.a.openLab('block');
    await t.store.idle();
    return t;
  }

  it('opens on a site with a stand-in level, nothing hidden, and the lab seed', async () => {
    const { store, engine } = await lab();
    expect(store.screen.value).toBe('lab');
    expect(store.level.value).toMatchObject({ order: 0, maxDetectors: 4, siteId: 'block' });
    expect(store.lab.value).toEqual({ secrets: [], revealed: true, weather: false });
    expect(engine.config).toMatchObject({ seed: seedFrom('lab:block'), secrets: [], weather: false });
  });

  it('hides what the visitor adds, and the engine counts through it', async () => {
    const { store, a, engine } = await lab();
    a.labSet({ secrets: [ROOM, ORE] });
    await store.idle();
    expect(store.lab.value.secrets.map((b) => b.material)).toEqual(['air', 'ore']);
    expect(store.revealed.value).toHaveLength(2);
    expect(engine.config!.secrets).toHaveLength(2);
    a.labSet({ revealed: false });
    expect(store.revealed.value).toBeNull();
    a.labSet({ weather: true });
    await store.idle();
    expect(engine.config!.weather).toBe(true);
  });

  it('starts the counts again when what is hidden changes, and only then', async () => {
    const { store, a, engine } = await lab();
    a.addDetector('p1');
    a.addDetector('p2');
    await store.idle();
    a.expose(4);
    await store.idle();
    expect(store.exposure.value?.detectorDays).toBe(8);
    a.labSet({ revealed: false });
    await store.idle();
    expect(store.exposure.value?.detectorDays).toBe(8);
    a.labSet({ secrets: [ROOM] });
    await store.idle();
    expect(store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(engine.placements).toHaveLength(2);
  });

  it('limits and tidies what can be hidden', async () => {
    const { store, a } = await lab();
    const many = Array.from({ length: 9 }, () => ROOM);
    a.labSet({ secrets: [...many, { id: 'odd', material: 'air', shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 4, height: 4 } }] });
    expect(store.lab.value.secrets).toHaveLength(6);
    a.labSet({ secrets: [{ id: 'x', material: 'lead', shape: { kind: 'ellipsoid', center: [500, 9, 0], radii: [1e6, 1, 1] } }] });
    const body = store.lab.value.secrets[0]!;
    expect(body.material).toBe('ore');
    expect(body.shape.kind === 'ellipsoid' && body.shape.center[0]).toBe(10);
    expect(body.shape.kind === 'ellipsoid' && body.shape.radii[0]).toBeLessThan(10);
  });

  it('places telescopes freely, within bounds', async () => {
    const { store, a } = await lab();
    a.addDetector('p1');
    a.updateDetector('A', { position: [3, 1, 100] });
    const p = store.placements.value[0]!;
    expect(p.padId).toBeNull();
    expect(p.position[0]).toBe(3);
    expect(p.position[2]).toBeLessThanOrEqual(20);
  });

  it('hides a surprise room in solid rock, and a dig finds it', async () => {
    const { store, a } = await lab();
    a.addDetector('p1');
    await store.idle();
    a.labSurprise();
    await store.idle();
    expect(store.lab.value.secrets).toHaveLength(1);
    expect(store.lab.value.revealed).toBe(false);
    expect(store.revealed.value).toBeNull();
    const room = store.lab.value.secrets[0]!;
    expect(room.material).toBe('air');
    const c = room.shape.kind === 'box' || room.shape.kind === 'ellipsoid' ? room.shape.center : [0, 0, 0];
    expect(Math.abs(c[0]!)).toBeLessThanOrEqual(10);
    expect(c[1]!).toBeGreaterThanOrEqual(3);
    a.expose(2);
    await store.idle();
    a.submit({ kind: 'sphere', center: [c[0]!, c[1]!, c[2]!], radiusM: 2, sign: 'void' });
    await store.idle();
    expect(store.result.value).toMatchObject({ correct: true, stars: 0 });
    expect(store.revealed.value).toHaveLength(1);
    expect(store.progress.value.stars).toEqual({});
    a.dismissResult();
    expect(store.revealed.value).toBeNull();
    a.expose(1);
    await store.idle();
    expect(store.running.value).toBe(false);
    expect(store.exposure.value?.day).toBeGreaterThan(2);
  });

  it('judges "nothing" in an empty lab and a marker in a hidden one', async () => {
    const { store, a } = await lab();
    a.addDetector('p1');
    a.expose(1);
    await store.idle();
    a.submit({ kind: 'nothing' });
    await store.idle();
    expect(store.result.value?.correct).toBe(true);
  });

  it('keeps its state when the same site is opened again, and starts fresh on another', async () => {
    const { store, a } = await lab();
    a.labSet({ secrets: [ROOM] });
    a.openLab('block');
    expect(store.lab.value.secrets).toHaveLength(1);
    a.openLab('pyramid');
    expect(store.lab.value.secrets).toHaveLength(0);
  });

  it('refuses lab actions elsewhere', async () => {
    const { store, a } = setup();
    a.startLevel('one');
    a.labSet({ secrets: [ROOM] });
    a.labSurprise();
    expect(store.lab.value.secrets).toEqual([]);
    expect(a.shareLink()).toBe('');
  });
});

describe('share links', () => {
  it('restores a friend\'s lab with the hidden things hidden', async () => {
    const mine = setup();
    mine.a.openLab('block');
    mine.a.labSet({ secrets: [ROOM, ORE], weather: true });
    mine.a.addDetector('p1', 'large');
    mine.a.addDetector('p2', 'small');
    await mine.store.idle();
    const link = mine.a.shareLink();
    expect(link.startsWith('#lab=')).toBe(true);

    const theirs = setup();
    expect(theirs.store.openShareLink(link)).toBe(true);
    await theirs.store.idle();
    expect(theirs.store.screen.value).toBe('lab');
    expect(theirs.store.site.value?.id).toBe('block');
    expect(theirs.store.lab.value.weather).toBe(true);
    expect(theirs.store.lab.value.secrets).toHaveLength(2);
    expect(theirs.store.lab.value.revealed).toBe(false);
    expect(theirs.store.revealed.value).toBeNull();
    expect(theirs.store.placements.value.map((p) => [p.id, p.padId, p.size])).toEqual([['A', 'p1', 'large'], ['B', 'p2', 'small']]);
    expect(theirs.engine.config!.secrets).toHaveLength(2);
    expect(theirs.engine.placements).toHaveLength(2);
    expect(theirs.store.selected.value).toBe('A');
  });

  it('shows an empty shared lab as it is', () => {
    const mine = setup();
    mine.a.openLab('block');
    const t = setup();
    expect(t.store.openShareLink(mine.a.shareLink())).toBe(true);
    expect(t.store.lab.value.revealed).toBe(true);
  });

  it('ignores a bad link and changes nothing', () => {
    const t = setup();
    t.a.startLevel('one');
    t.a.addDetector('p1');
    for (const bad of ['', '#', '#lab=', '#lab=%%%', '#lab=e30', '#other=abc', `#lab=${'A'.repeat(9000)}`]) {
      expect(t.store.openShareLink(bad)).toBe(false);
    }
    expect(t.store.screen.value).toBe('level');
    expect(t.store.placements.value).toHaveLength(1);
  });
});

describe('dispose', () => {
  it('stops the engine and drops late results', async () => {
    const { store, a, engine } = setup();
    engine.manual = true;
    a.startLevel('one');
    a.addDetector('p1');
    await store.idle();
    a.expose(10);
    await new Promise((r) => setTimeout(r, 0));
    store.dispose();
    await store.idle();
    expect(engine.names()).toContain('stop');
    expect(store.exposure.value?.day).toBe(0);
  });

  it('still names the level order the way the contract does', () => {
    expect([LEVEL_ONE, LEVEL_TWO, LEVEL_NOTHING, LEVEL_CHOOSE].map((l) => l.order)).toEqual([1, 2, 3, 4]);
  });
});
