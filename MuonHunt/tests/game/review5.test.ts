// Independent review 5 of the resume feature: each fault found there, with the test that failed against it.
//   1. a long run lost its counts and all its spend on reload (the record was deleted at day 401)
//   2. an engine replaced under a run (worker to same-thread) made a reload rebuild other counts
//   3. a shared lab's edits and counts were thrown away on reload; a plain lab's run leaked into a share
//   4. a page that goes away mid-command saved a state the visitor had already moved on from
//   5. the time machine reused another position's rock; the barometer cutoff; the tour's own run
//   7. angles a link accepts that a record refuses; lab records that were repaired instead of refused
import { describe, expect, it } from 'vitest';
import type { Body, DetectorImage, Placement } from '../../src/contracts';
import { createLocalEngine } from '../../src/engine/local';
import { canonicalAzimuth, decodeShare, encodeShare, shareIdOf, SHARE_PREFIX } from '../../src/game/share';
import {
  MAX_RESUME_DAYS, MAX_RESUME_SPENT, parseRun, pickedUpText, RESUME_KEY, runKey, type RunContext,
} from '../../src/game/resume';
import { secretsAreExact } from '../../src/game/lab';
import { createStore, type StoreOptions } from '../../src/game/store';
import { createTimeline } from '../../src/game/timeline';
import { LEVELS as REAL_LEVELS, SITES as REAL_SITES, dailyLevel } from '../../src/sites';
import { FakeEngine, ROOM, ORE, SITES, level } from './fixtures';
import {
  fakeSession, HeldEngine, ManualTimers, openAddress, page, Replaceable, reload, settle, stored, withPageEvents,
  type FakeSession,
} from './resumekit';

const until = async (test: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !test(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  if (!test()) throw new Error('the condition never held');
};

const records = (p: { session: FakeSession }): { placements: { id: string; since: number }[]; days: number; spent: number } =>
  stored(p) as never;
const fake = (p: { engine: unknown }): FakeEngine => p.engine as FakeEngine;

// ---- 1. a long run ------------------------------------------------------------------------------------------

describe('a long run keeps its record', () => {
  async function played(days: number[]): Promise<ReturnType<typeof page>> {
    const p = page();
    p.a.startLevel('one');
    p.a.addDetector('p1');
    p.a.addDetector('p2');
    await p.store.idle();
    for (const n of days) {
      p.a.expose(n);
      await p.store.idle();
    }
    p.timers.fire();
    return p;
  }

  it('finish a 365-day Run, count 36 more, reload: the counts and the spend come back (401 days, 802 detector-days)', async () => {
    const live = await played([365, 36]);
    expect(live.store.exposure.value).toMatchObject({ day: 401, detectorDays: 802 });
    // the record used to be deleted at day 401
    expect(stored(live)).toMatchObject({ days: 401, spent: 802 });
    expect(stored(live).lapsed).toBeUndefined();
    const back = reload(live);
    await openAddress(back, 'one');
    expect(back.store.exposure.value).toMatchObject({ day: 401, detectorDays: 802 });
    expect(back.store.placements.value.map((p) => p.id)).toEqual(['A', 'B']);
    expect(back.store.toast.value?.text).toBe('Picked up where you left off: 2 telescopes, 401 days.');
  });

  it('rebuilds a run up to the replay budget in full', async () => {
    const live = await played([365, 365, 365, 365, 365, 175]); // 2000 days
    expect(live.store.exposure.value!.day).toBe(MAX_RESUME_DAYS);
    expect(stored(live)).toMatchObject({ days: MAX_RESUME_DAYS, spent: 2 * MAX_RESUME_DAYS });
    const back = reload(live);
    await openAddress(back, 'one');
    expect(back.store.exposure.value).toMatchObject({ day: MAX_RESUME_DAYS, detectorDays: 2 * MAX_RESUME_DAYS });
  });

  it('past it the record is a checkpoint: the telescopes and ALL the spend stay, the counts start again, and it says so', async () => {
    const live = await played([365, 365, 365, 365, 365, 365, 36]); // 2226 days
    expect(live.store.exposure.value).toMatchObject({ day: 2226, detectorDays: 4452 });
    const record = records(live);
    expect(record).toMatchObject({ days: 0, spent: 4452, lapsed: 2226 });
    expect(record.placements.map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 0]]);

    const back = reload(live);
    await openAddress(back, 'one');
    expect(back.store.placements.value.map((q) => q.id)).toEqual(['A', 'B']);
    // never a free fresh start: every detector-day is still spent
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 4452, muons: 0 });
    expect(back.store.toast.value?.text).toContain('Your 2,226 days of counts were too many to rebuild');
    expect(back.store.toast.value?.text).toContain('The 4,452 detector-days you used still count.');
    expect(back.store.busy.value).toBe(false);
    // counting goes on from there, at the full price
    back.a.expose(1);
    await settle(back);
    expect(back.store.exposure.value).toMatchObject({ day: 1, detectorDays: 4454 });
    expect(stored(back).lapsed).toBeUndefined();
    expect(stored(back)).toMatchObject({ days: 1, spent: 4454 });
    const again = reload(back);
    await openAddress(again, 'one');
    expect(again.store.exposure.value).toMatchObject({ day: 1, detectorDays: 4454 });
  });

  it('keeps a record whose spend is over 100,000 detector-days (it used to be deleted)', async () => {
    // three telescopes (the daily hunt), a hundred runs of a year
    const p = page();
    p.store.fromAddress(() => p.a.startDaily());
    for (const pad of ['p1', 'p2', 'p3']) p.a.addDetector(pad);
    await p.store.idle();
    for (let i = 0; i < 100; i++) {
      p.a.expose(365);
      await p.store.idle();
    }
    p.timers.fire();
    expect(p.store.exposure.value!.detectorDays).toBe(3 * 36500);
    expect(stored(p)).toMatchObject({ days: 0, spent: 3 * 36500, lapsed: 36500 });
    const back = reload(p);
    back.store.fromAddress(() => back.a.startDaily());
    await back.store.idle();
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 109_500 });
    expect(back.store.placements.value).toHaveLength(3);
  });

  it('keeps a checkpoint through Clear the counts: the spend is not handed back', async () => {
    const live = await played([365, 365, 365, 365, 365, 365, 30]);
    live.a.resetCounts();
    await settle(live);
    expect(stored(live)).toMatchObject({ days: 0, spent: 2 * 2220 });
    expect(stored(live).lapsed).toBeUndefined();
  });

  it('reads a checkpoint only when it is one: no days, every telescope from day 0', () => {
    const ctx: RunContext = { key: 'level:one', level: level(), site: SITES.block, mode: 'level' };
    const placement = (since: number): unknown => ({ id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since });
    const make = (patch: Record<string, unknown>): string => JSON.stringify({
      v: 1, key: 'level:one', placements: [placement(0)], days: 0, barometer: true, hints: 0, spent: 500, claim: null, lapsed: 3000, ...patch,
    });
    expect(parseRun(make({}), ctx)).toMatchObject({ days: 0, spent: 500, lapsed: 3000 });
    expect(parseRun(make({ days: 5 }), ctx)).toBeNull();
    expect(parseRun(make({ placements: [placement(2)], days: 2 }), ctx)).toBeNull();
    expect(parseRun(make({ lapsed: 0 }), ctx)).toBeNull();
    expect(parseRun(make({ lapsed: 'long' }), ctx)).toBeNull();
    expect(parseRun(make({ lapsed: undefined }), ctx)).toMatchObject({ days: 0 });
    // a spend over the old 100,000 is a real one now
    expect(parseRun(make({ spent: 150_000 }), ctx)?.spent).toBe(150_000);
    expect(parseRun(make({ spent: MAX_RESUME_SPENT + 1 }), ctx)).toBeNull();
  });

  it('says what happened to a checkpoint in words', () => {
    expect(pickedUpText({ placements: [{}, {}], days: 0, spent: 4452, lapsed: 2226 })).toBe(
      'Picked up where you left off: 2 telescopes. Your 2,226 days of counts were too many to rebuild, so counting starts again at day 0. The 4,452 detector-days you used still count.',
    );
    expect(pickedUpText({ placements: [], days: 0, spent: 1, lapsed: 2001 })).toContain('The 1 detector-day you used still count.');
  });
});

// ---- the real engine --------------------------------------------------------------------------------------------

/** the engine, with every wait taken out of a count (the store asks for a watchable pace) */
const quick = () => {
  const inner = createLocalEngine();
  return new Proxy(inner, {
    get(target, key, receiver) {
      if (key === 'expose') return (days: number) => target.expose(days);
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
};
const real = (engine: StoreOptions['engine'], session: FakeSession, timers: ManualTimers): StoreOptions => ({
  engine, levels: REAL_LEVELS, sites: REAL_SITES, daily: (iso) => dailyLevel(iso), storage: null, session, timers, today: () => '2026-12-05',
});
const bytes = (image: DetectorImage): number[] => Array.from(image.counts);

describe('with the real engine', () => {
  it('rebuilds a run of a thousand days to the muon, in a few seconds', async () => {
    const session = fakeSession();
    const timers = new ManualTimers();
    const live = createStore(real(quick(), session, timers));
    live.actions.startLevel('how-far-up');
    live.actions.addDetector('queen');
    await live.idle();
    live.actions.expose(365);
    await live.idle();
    live.actions.addDetector('gallery');
    await live.idle();
    live.actions.expose(365);
    await live.idle();
    live.actions.expose(270);
    await live.idle();
    timers.fire();
    const before = live.exposure.value!;
    expect(before.day).toBe(1000);
    live.dispose();

    const back = createStore(real(quick(), session, new ManualTimers()));
    const started = performance.now();
    back.fromAddress(() => back.actions.startLevel('how-far-up'));
    await back.idle();
    const took = performance.now() - started;
    const after = back.exposure.value!;
    expect(after).toMatchObject({ day: 1000, detectorDays: before.detectorDays, muons: before.muons });
    for (let i = 0; i < before.images.length; i++) expect(bytes(after.images[i]!)).toEqual(bytes(before.images[i]!));
    // the time machine has pictures again: every day to 14, then the thinned days
    expect(back.timeline.days.value.length).toBeGreaterThan(14);
    expect(took).toBeLessThan(15_000);
    back.dispose();
  }, 60_000);

  it('an engine replaced under a run: a reload rebuilds the same counts, the same spend (A for 3 days, B added, the worker dies)', async () => {
    const session = fakeSession();
    const timers = new ManualTimers();
    const engine = new Replaceable(quick);
    const live = createStore(real(engine, session, timers));
    live.actions.startLevel('how-far-up');
    live.actions.addDetector('queen');
    await live.idle();
    live.actions.expose(3);
    await live.idle();
    live.actions.addDetector('gallery'); // B begins on day 3
    await live.idle();
    expect(live.exposure.value).toMatchObject({ day: 3, detectorDays: 3 });
    engine.failNextExpose = true;
    live.actions.expose(3);
    await live.idle();
    timers.fire();
    // the replacement counted both telescopes from its day 0: three days each, and the three before are paid for
    const before = live.exposure.value!;
    expect(before).toMatchObject({ day: 3, detectorDays: 3 + 6 });
    expect(before.images.map((i) => i.days)).toEqual([3, 3]);
    const record = records({ session });
    expect(record.placements.map((p) => [p.id, p.since])).toEqual([['A', 0], ['B', 0]]);
    live.dispose();

    const back = createStore(real(quick(), session, new ManualTimers()));
    back.fromAddress(() => back.actions.startLevel('how-far-up'));
    await back.idle();
    const after = back.exposure.value!;
    expect(after).toMatchObject({ day: 3, detectorDays: 9, muons: before.muons });
    expect(after.images.map((i) => i.days)).toEqual([3, 3]);
    for (let i = 0; i < 2; i++) expect(bytes(after.images[i]!)).toEqual(bytes(before.images[i]!));
    back.dispose();
  });

  it('the new engine\'s days are charged from zero even when its first report is not below the old day', async () => {
    const timers = new ManualTimers();
    const engine = new Replaceable(quick);
    const live = createStore(real(engine, fakeSession(), timers));
    live.actions.startLevel('how-far-up');
    live.actions.addDetector('queen');
    live.actions.addDetector('gallery');
    await live.idle();
    live.actions.expose(5);
    await live.idle();
    expect(live.exposure.value).toMatchObject({ day: 5, detectorDays: 10 });
    engine.failNextExpose = true;
    live.actions.expose(8); // the replacement reports day 8 at once: above the old day 5
    await live.idle();
    // 8 days of two telescopes on top of the 10: it used to charge only the 3 days between 5 and 8
    expect(live.exposure.value).toMatchObject({ day: 8, detectorDays: 10 + 16 });
    live.dispose();
  });
});

describe('a replacement the store learns of from a call that brings no counts of its own', () => {
  it('a confidence: the screen then shows the replacement\'s counts (none yet), not the dead engine\'s four days', async () => {
    const engine = new Replaceable(() => new FakeEngine());
    const p = page({}, fakeSession(), engine);
    p.a.startLevel('one');
    p.a.addDetector('p1');
    await p.store.idle();
    p.a.expose(4);
    await p.store.idle();
    p.a.startClaim();
    await p.store.idle();
    expect(p.store.exposure.value).toMatchObject({ day: 4, detectorDays: 4 });
    // the worker dies under the next call, whatever it is: a new engine, every telescope at its day 0
    await engine.swap();
    p.a.updateClaim({ center: [2, 6, -1] });
    await p.store.idle();
    expect(p.store.exposure.value).toMatchObject({ day: 0, muons: 0, detectorDays: 4 });
    expect(p.store.hypothesis.value).toBeNull();
    await settle(p);
    expect(stored(p)).toMatchObject({ days: 0, spent: 4 });
    expect(records(p).placements.map((q) => q.since)).toEqual([0]);
  });
});

// ---- 3. shared labs ------------------------------------------------------------------------------------------

describe('a shared lab has a run of its own', () => {
  const friendsRoom: Body = { id: 'a', material: 'air', shape: { kind: 'box', center: [4, 9, -3], size: [4, 3, 4] } };
  const link = (secrets: Body[], weather = false, placements: Placement[] = []): string =>
    encodeShare({ siteId: 'block', secrets, weather, placements });
  const openLink = async (p: ReturnType<typeof page>, hash: string): Promise<boolean> => {
    const ok = p.store.fromAddress(() => p.store.openShareLink(hash));
    await p.store.idle();
    return ok;
  };

  it('has its edits, its telescopes and its counts back after a reload, though the link still holds the original', async () => {
    const hash = link([friendsRoom]);
    const live = page();
    expect(await openLink(live, hash)).toBe(true);
    // the visitor changes the weather and the hidden room, then counts
    live.a.labSet({ weather: true });
    live.a.labSet({ secrets: [ORE], revealed: false });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(3);
    await settle(live);
    expect(String(stored(live).key)).toBe(`share:block:${shareIdOf(hash)}`);

    const back = reload(live);
    expect(await openLink(back, hash)).toBe(true);
    // not the link's own weather and room: what the visitor made of them
    expect(back.store.lab.value.weather).toBe(true);
    expect(back.store.lab.value.secrets).toHaveLength(1);
    expect(back.store.lab.value.secrets[0]!.material).toBe('ore');
    expect(back.store.placements.value.map((p) => p.padId)).toEqual(['p1']);
    expect(back.store.exposure.value).toMatchObject({ day: 3, detectorDays: 3 });
    expect(back.store.toast.value?.text).toBe('Picked up where you left off: 1 telescope, 3 days.');
    expect(fake(back).config).toMatchObject({ weather: true });
    expect(fake(back).config!.secrets[0]!.material).toBe('ore');
  });

  it('is not taken over by the lab of the page: an empty fair-weather share keeps its own weather and counts', async () => {
    // the lab of the page, with a room, the weather on, and some counts
    const plain = page();
    plain.store.fromAddress(() => plain.a.openLab('block'));
    await plain.store.idle();
    plain.a.labSet({ secrets: [ROOM], weather: true, revealed: false });
    plain.a.addDetector('p1');
    await plain.store.idle();
    plain.a.expose(4);
    await settle(plain);
    expect(stored(plain).key).toBe('lab:block');

    const empty = link([]);
    const back = reload(plain);
    expect(await openLink(back, empty)).toBe(true);
    expect(back.store.lab.value).toMatchObject({ weather: false, secrets: [] });
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
    expect(back.store.toast.value).toBeNull();
    expect(fake(back).config).toMatchObject({ weather: false });
  });

  it('and the lab of the page is not taken over by a share: they are separate screens with separate saved runs', async () => {
    const hash = link([friendsRoom], true);
    const live = page();
    await openLink(live, hash);
    live.a.addDetector('p2');
    live.a.expose(2);
    await settle(live);
    const asLab = reload(live);
    asLab.store.fromAddress(() => asLab.a.openLab('block'));
    await asLab.store.idle();
    expect(asLab.store.screen.value).toBe('lab');
    expect(asLab.store.lab.value).toMatchObject({ secrets: [], weather: false });
    expect(asLab.store.placements.value).toEqual([]);
    // the lab of the page does not inherit the friend's rooms when it is opened from the friend's lab either
    const inPage = page();
    await openLink(inPage, hash);
    inPage.a.openLab('block');
    await inPage.store.idle();
    expect(inPage.store.lab.value).toMatchObject({ secrets: [], weather: false });
    // nor through a level in between (the friend's lab is still what the page holds until another lab is opened)
    const viaLevel = page();
    await openLink(viaLevel, hash);
    viaLevel.a.startLevel('one');
    await viaLevel.store.idle();
    viaLevel.a.openLab('block');
    await viaLevel.store.idle();
    expect(viaLevel.store.lab.value).toMatchObject({ secrets: [], weather: false });
    // while the page's own lab keeps its rooms through a level, as it always did
    const own = page();
    own.a.openLab('block');
    await own.store.idle();
    own.a.labSet({ secrets: [ROOM], revealed: false });
    own.a.startLevel('one');
    await own.store.idle();
    own.a.openLab('block');
    await own.store.idle();
    expect(own.store.lab.value.secrets).toHaveLength(1);
  });

  it('keeps two different links apart, and a link apart from the same link with other edits', async () => {
    const one = link([friendsRoom]);
    const two = link([friendsRoom], true);
    expect(shareIdOf(one)).not.toBe(shareIdOf(two));
    expect(runKey({ id: 'lab-block', siteId: 'block' }, 'lab', shareIdOf(one))).not.toBe(runKey({ id: 'lab-block', siteId: 'block' }, 'lab', shareIdOf(two)));
    const live = page();
    await openLink(live, one);
    live.a.addDetector('p1');
    live.a.expose(2);
    await settle(live);
    const other = reload(live);
    await openLink(other, two);
    expect(other.store.placements.value).toEqual([]);
    expect(other.store.exposure.value).toMatchObject({ day: 0 });
  });

  it('identifies a link by the same text every time, in 16 hex digits', () => {
    const hash = link([friendsRoom]);
    expect(shareIdOf(hash)).toBe(shareIdOf(hash));
    expect(shareIdOf(hash)).toMatch(/^[0-9a-f]{16}$/);
    expect(shareIdOf(hash + 'A')).not.toBe(shareIdOf(hash));
  });
});

// ---- 4. commands the engine has not answered ---------------------------------------------------------------------

describe('a page that goes away in the middle of a command', () => {
  async function counted(eng: HeldEngine) {
    const p = page({}, fakeSession(), eng);
    p.a.startLevel('one');
    p.a.addDetector('p1');
    p.a.addDetector('p2');
    await p.store.idle();
    p.a.expose(5);
    await p.store.idle();
    p.timers.fire();
    return p;
  }

  it('does not bring back counts that were cleared: Clear the counts with the engine slow to answer', () =>
    withPageEvents(async (leave) => {
      const eng = new HeldEngine();
      const p = await counted(eng);
      expect(stored(p)).toMatchObject({ days: 5, spent: 10 });
      eng.holdReset = true;
      p.a.resetCounts();
      await until(() => eng.waiting);
      leave(); // the page goes: the reset has not been answered
      expect(stored(p)).toMatchObject({ days: 0, spent: 10 });
      expect(records(p).placements.map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 0]]);
      eng.releaseReset();
      await settle(p);
      expect(stored(p)).toMatchObject({ days: 0, spent: 10 });
      const back = reload(p);
      await openAddress(back, 'one');
      expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 10, muons: 0 });
      expect(back.store.placements.value).toHaveLength(2);
    }));

  it('and the same page that waits for the answer ends in the same state (uninterrupted play)', () =>
    withPageEvents(async () => {
      const eng = new HeldEngine();
      const p = await counted(eng);
      eng.holdReset = true;
      p.a.resetCounts();
      await until(() => eng.waiting);
      eng.releaseReset();
      await settle(p);
      expect(p.store.exposure.value).toMatchObject({ day: 0, detectorDays: 10 });
      expect(stored(p)).toMatchObject({ days: 0, spent: 10 });
    }));

  it('a pending Clear takes a pending telescope down to day 0 as well', () =>
    withPageEvents(async (leave) => {
      const eng = new HeldEngine();
      const p = page({}, fakeSession(), eng);
      p.a.startLevel('one');
      p.a.addDetector('p1');
      await p.store.idle();
      p.a.expose(3);
      await p.store.idle();
      eng.holdReset = true;
      p.a.resetCounts();
      p.a.addDetector('p2');
      await until(() => eng.waiting);
      leave();
      expect(records(p).placements.map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 0]]);
      expect(stored(p)).toMatchObject({ days: 0, spent: 3 });
      eng.releaseReset();
      await p.store.idle();
    }));

  it('saves an exposure the engine has not finished at its last REPORTED day, with the spend of exactly those days', () =>
    withPageEvents(async (leave) => {
      const eng = new HeldEngine();
      const p = await counted(eng);
      eng.manual = true;
      p.a.expose(10);
      await until(() => eng.open !== null);
      eng.report(7); // days 5 to 7: two more days of two telescopes
      expect(p.store.exposure.value).toMatchObject({ day: 7, detectorDays: 14 });
      p.a.stop(); // the engine has not answered
      leave();
      // the day and the spend go together, as the engine last said them
      expect(stored(p)).toMatchObject({ days: 7, spent: 14 });
      eng.finish(1); // the stop lands one day later
      await settle(p);
      expect(p.store.exposure.value).toMatchObject({ day: 8, detectorDays: 16 });
      expect(stored(p)).toMatchObject({ days: 8, spent: 16 });
      const back = reload(p);
      await openAddress(back, 'one');
      expect(back.store.exposure.value).toMatchObject({ day: 8, detectorDays: 16 });
    }));

  it('saves a telescope the engine has not installed as beginning at the day it last reported, and the answer then writes its own day', () =>
    withPageEvents(async (leave) => {
      const eng = new HeldEngine();
      const p = page({}, fakeSession(), eng);
      p.a.startLevel('one');
      p.a.addDetector('p1');
      await p.store.idle();
      eng.manual = true;
      p.a.expose(10);
      await until(() => eng.open !== null);
      eng.report(4);
      p.a.addDetector('p2'); // stops the run and waits for the engine
      leave();
      const flushed = records(p);
      expect(flushed).toMatchObject({ days: 4, spent: 4 });
      expect(flushed.placements.map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 4]]);
      eng.finish(1); // the run ends at day 5, and only then is B put down
      await settle(p);
      expect(records(p).placements.map((q) => [q.id, q.since])).toEqual([['A', 0], ['B', 5]]);
      expect(stored(p)).toMatchObject({ days: 5, spent: 5 });
      // reload and uninterrupted play agree
      const back = reload(p);
      await openAddress(back, 'one');
      expect(back.store.exposure.value).toMatchObject({ day: 5, detectorDays: 5 });
      // A alone for the five days, and B put down at the end, as the engine had it
      const sets = fake(back).calls.filter((c) => c.name === 'setPlacements').map((c) => (c.args[0] as Placement[]).map((q) => q.id));
      expect(sets).toEqual([['A'], ['A', 'B']]);
    }));

  it('while the page is out of sight what the engine reports is written as it comes: the answer to a Stop is in the record without a timer', async () => {
    const g = globalThis as unknown as { document?: unknown };
    const hiddenDocument = { visibilityState: 'hidden', addEventListener() {}, removeEventListener() {} };
    g.document = hiddenDocument;
    try {
      const eng = new HeldEngine();
      const p = page({}, fakeSession(), eng);
      p.a.startLevel('one');
      p.a.addDetector('p1');
      p.a.addDetector('p2');
      await p.store.idle();
      // no timer has run, and the record is already there
      expect(stored(p)).toMatchObject({ key: 'level:one' });
      eng.manual = true;
      p.a.expose(10);
      await until(() => eng.open !== null);
      eng.report(4);
      expect(stored(p)).toMatchObject({ days: 4, spent: 8 });
      p.a.stop();
      eng.finish(1);
      await p.store.idle();
      expect(stored(p)).toMatchObject({ days: 5, spent: 10 });
      // and in sight again the timer does the writing, as before
      hiddenDocument.visibilityState = 'visible';
      eng.manual = false;
      p.a.expose(1);
      await p.store.idle();
      expect(stored(p)).toMatchObject({ days: 5 });
      p.timers.fire();
      expect(stored(p)).toMatchObject({ days: 6, spent: 12 });
    } finally {
      delete g.document;
    }
  });

  it('says a barometer change that has not been answered, and the pictures it leaves behind', () =>
    withPageEvents(async (leave) => {
      const p = page();
      p.a.startLevel('nothing');
      p.a.addDetector('p1');
      await p.store.idle();
      p.a.expose(3);
      await p.store.idle();
      p.a.setView({ barometer: true }); // 'nothing' starts with it off
      leave();
      expect(stored(p)).toMatchObject({ barometer: true, days: 3, tlFrom: 3 });
    }));
});

// ---- 5. the time machine ------------------------------------------------------------------------------------------

describe('the time machine', () => {
  const BINS = 4;
  const opacityOf = (value: number): Float32Array => new Float32Array(BINS * BINS).fill(value);
  const picture = (id: string, days: number, opacity: Float32Array): DetectorImage => ({
    detectorId: id, bins: BINS, uMax: 1.25, days, total: 10 * days, counts: new Float32Array(16).fill(days),
    expected: new Float32Array(16).fill(days), sigma: new Float32Array(16), opacity, impliedOpacity: new Float32Array(16).fill(1),
  });
  const at = (id: string, x: number): Placement => ({ id, padId: null, position: [x, 0, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard' });
  const stateOf = (day: number, id: string, opacity: Float32Array) => ({
    day, detectorDays: day, muons: day, pressureAnomalyHpa: 0, images: [picture(id, day, opacity)], peaks: [],
  });

  it('does not lend a moved telescope the rock of the spot it left: the rock is kept by the whole placement, not the letter', () => {
    const t = createTimeline();
    const first = at('A', 0);
    const moved = at('A', 9);
    t.record(stateOf(1, 'A', opacityOf(50)), [first]);
    t.record(stateOf(2, 'A', opacityOf(50)), [first]);
    // A is moved: the engine counts the new spot from nothing, over other rock
    t.sync([moved]);
    expect(t.days.value).toEqual([]);
    t.record(stateOf(3, 'A', opacityOf(80)), [moved]);
    t.record(stateOf(4, 'A', opacityOf(80)), [moved]);
    for (const day of [3, 4]) expect(t.at(day)!.images[0]!.opacity[0]).toBe(80);
  });

  it('forgets the rock with the pictures: a telescope put back on the spot it left gets the rock the engine reports now', () => {
    const t = createTimeline();
    const spot = at('A', 0);
    t.record(stateOf(1, 'A', opacityOf(50)), [spot]);
    t.sync([at('A', 9)]); // gone from the spot: its pictures and its rock go
    t.record(stateOf(2, 'A', opacityOf(77)), [spot]);
    expect(t.at(2)!.images[0]!.opacity[0]).toBe(77);
  });

  it('shares the rock of one telescope among its own pictures (one array, not one per day)', () => {
    const t = createTimeline();
    const spot = at('A', 0);
    t.record(stateOf(1, 'A', opacityOf(50)), [spot]);
    t.record(stateOf(2, 'A', opacityOf(50)), [spot]);
    expect(t.at(2)!.images[0]!.opacity).toBe(t.at(1)!.images[0]!.opacity);
  });

  it('a counted, moved and counted again telescope replays the new spot\'s rock (real engine, level 3)', async () => {
    const session = fakeSession();
    const live = createStore(real(quick(), session, new ManualTimers()));
    live.actions.startLevel('how-far-up');
    live.actions.addDetector('queen');
    await live.idle();
    live.actions.expose(3);
    await live.idle();
    live.actions.moveDetector('A', 'gallery');
    await live.idle();
    live.actions.expose(2);
    await live.idle();
    const now = live.exposure.value!.images[0]!;
    const replayed = live.timeline.at(live.exposure.value!.day)!.images[0]!;
    const differs = (a: Float32Array, b: Float32Array): number =>
      Array.from(a).filter((v, i) => !(Object.is(v, b[i]) || (Number.isNaN(v) && Number.isNaN(b[i]!)))).length;
    expect(differs(replayed.opacity, now.opacity)).toBe(0);
    live.dispose();
  });

  it('keeps the barometer cutoff: a rebuilt time machine has the days it had, not the ones counted under the other setting', async () => {
    const live = page();
    live.a.startLevel('nothing');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(3);
    await live.store.idle();
    // the fake engine reports half of a run, then the end of it
    expect(live.store.timeline.days.value).toEqual([2, 3]);
    live.a.setView({ barometer: true });
    await live.store.idle();
    expect(live.store.timeline.days.value).toEqual([]);
    live.a.expose(2);
    await settle(live);
    expect(live.store.timeline.days.value).toEqual([4, 5]);
    expect(stored(live)).toMatchObject({ days: 5, barometer: true, tlFrom: 3 });
    const back = reload(live);
    await openAddress(back, 'nothing');
    expect(back.store.timeline.days.value).toEqual([4, 5]);
    expect(back.store.exposure.value).toMatchObject({ day: 5, detectorDays: 5 });
  });

  it('forgets the cutoff with the counts: Clear the counts, and a new attempt', async () => {
    const live = page();
    live.a.startLevel('nothing');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(3);
    await live.store.idle();
    live.a.setView({ barometer: true });
    await live.store.idle();
    live.a.expose(2);
    await live.store.idle();
    live.a.resetCounts();
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    expect(stored(live).tlFrom).toBeUndefined();
    const back = reload(live);
    await openAddress(back, 'nothing');
    expect(back.store.timeline.days.value).toEqual([1, 2]);
  });

  it('reads the cutoff only when it is a day of the run', () => {
    const ctx: RunContext = { key: 'level:nothing', level: level({ id: 'nothing', barometer: { toggle: true, offByDefault: true } }), site: SITES.block, mode: 'level' };
    const make = (tlFrom: unknown): string => JSON.stringify({
      v: 1, key: 'level:nothing', placements: [], days: 4, barometer: true, hints: 0, spent: 4, claim: null, tlFrom,
    });
    expect(parseRun(make(3), ctx)?.tlFrom).toBe(3);
    expect(parseRun(make(0), ctx)?.tlFrom).toBeUndefined();
    expect(parseRun(make(5), ctx)).toBeNull();
    expect(parseRun(make(-1), ctx)).toBeNull();
    expect(parseRun(make(1.5), ctx)).toBeNull();
    expect(parseRun(make('3'), ctx)).toBeNull();
  });
});

describe('the guided tour\'s own run', () => {
  it('is not written to the slot, and does not come back with a Forward or a reload', async () => {
    const p = page();
    p.a.startLevel('one');
    p.a.addDetector('p1');
    p.a.expose(2);
    await settle(p);
    expect(p.session.data.has(RESUME_KEY)).toBe(true);
    // the tour takes the screen: it opens a fresh level 1 and plays on it
    p.store.holdSaves(true);
    p.a.startLevel('one');
    await p.store.idle();
    p.a.addDetector('p1');
    p.a.expose(3);
    await settle(p);
    expect(p.session.data.has(RESUME_KEY)).toBe(false);
    // it skips: back to the title, which used to flush the tour's counts into the slot
    p.a.openTitle();
    p.timers.fire();
    expect(p.session.data.has(RESUME_KEY)).toBe(false);
    p.store.holdSaves(false);
    const back = reload(p);
    await openAddress(back, 'one');
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.exposure.value).toMatchObject({ day: 0, detectorDays: 0 });
  });

  it('saves the visitor\'s own run again once the tour is over', async () => {
    const p = page();
    p.store.holdSaves(true);
    p.a.startLevel('one');
    p.a.addDetector('p1');
    await settle(p);
    p.store.holdSaves(false);
    p.a.addDetector('p2');
    await settle(p);
    expect(stored(p)).toMatchObject({ key: 'level:one' });
    expect((stored(p).placements as unknown[]).length).toBe(2);
  });
});

// ---- 7. angles, and lab records that were repaired ---------------------------------------------------------------

describe('angles', () => {
  const link = (azimuth: number): string => {
    const json = JSON.stringify({ v: 1, s: 'block', w: 0, k: [], p: [['p1', 0, 0.2, 0, azimuth, 0, 1]] });
    return SHARE_PREFIX + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  it('turns the angle of a shared telescope into the one the rest of the game holds (0 up to 360)', () => {
    expect(canonicalAzimuth(-1)).toBe(359);
    expect(canonicalAzimuth(360)).toBe(0);
    expect(canonicalAzimuth(-360)).toBe(0);
    expect(canonicalAzimuth(0)).toBe(0);
    expect(canonicalAzimuth(90)).toBe(90);
    expect(Object.is(canonicalAzimuth(-0), 0)).toBe(true);
    for (const [given, held] of [[-1, 359], [360, 0], [-90, 270], [180, 180], [12.5, 12.5]] as const) {
      expect(decodeShare(link(given), SITES)!.placements[0]!.azimuthDeg).toBe(held);
    }
    expect(decodeShare(link(361), SITES)).toBeNull();
  });

  it('a lab shared with a telescope at azimuth -1 is resumed after a reload (the record used to be refused)', async () => {
    const hash = link(-1);
    const live = page();
    expect(live.store.fromAddress(() => live.store.openShareLink(hash))).toBe(true);
    await live.store.idle();
    expect(live.store.placements.value[0]!.azimuthDeg).toBe(359);
    live.a.expose(2);
    await settle(live);
    expect((records(live).placements[0] as unknown as { azimuthDeg: number }).azimuthDeg).toBe(359);
    // the engine was given the number the record holds: the counts rebuilt are the counts counted
    expect((live.engine as unknown as { placements: Placement[] }).placements[0]!.azimuthDeg).toBe(359);
    const back = reload(live);
    expect(back.store.fromAddress(() => back.store.openShareLink(hash))).toBe(true);
    await back.store.idle();
    expect(back.store.exposure.value).toMatchObject({ day: 2, detectorDays: 2 });
    expect(back.store.toast.value?.text).toBe('Picked up where you left off: 1 telescope, 2 days.');
  });

  it('still reads a record saved with an angle of exactly 360, and hands the engine that very number (its seed does not change)', async () => {
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    const record = stored(live);
    (record.placements as { azimuthDeg: number }[])[0]!.azimuthDeg = 360;
    live.session.data.set(RESUME_KEY, JSON.stringify(record));
    const back = reload(live);
    await openAddress(back, 'one');
    expect(back.store.toast.value?.text).toContain('Picked up');
    expect(back.store.placements.value[0]!.azimuthDeg).toBe(360);
    expect((back.engine as unknown as { placements: Placement[] }).placements[0]!.azimuthDeg).toBe(360);
  });

  it('every pad of every real site holds an azimuth a record accepts, so none is ever refused for it', () => {
    for (const site of Object.values(REAL_SITES)) {
      for (const pad of site.pads) {
        expect(pad.azimuthDeg).toBeGreaterThanOrEqual(0);
        expect(pad.azimuthDeg).toBeLessThanOrEqual(360);
      }
    }
  });
});

describe('a lab record is refused, never repaired', () => {
  const lab = level({ id: 'lab-block', order: 0, pads: [], maxDetectors: 4, sizes: ['small', 'standard', 'large'], hints: [], barometer: { toggle: true, offByDefault: false } });
  const ctx: RunContext = { key: 'lab:block', level: lab, site: SITES.block, mode: 'lab' };
  const make = (secrets: unknown[], extra: Record<string, unknown> = {}): string => JSON.stringify({
    v: 1, key: 'lab:block', placements: [], days: 0, barometer: true, hints: 0, spent: 0, claim: null,
    lab: { secrets, weather: false, revealed: true, ...extra },
  });
  const box = (material: string, center: number[], size: number[]) => ({ id: 'secret-1', material, shape: { kind: 'box', center, size } });
  const ball = (material: string, center: number[], radii: number[]) => ({ id: 'secret-1', material, shape: { kind: 'ellipsoid', center, radii } });

  it('takes what the lab editor makes, at the edges too', () => {
    expect(parseRun(make([box('air', [0, 9, 0], [4, 3, 4])]), ctx)?.lab?.secrets).toHaveLength(1);
    expect(parseRun(make([ball('ore', [0, 9, 0], [2, 2, 2])]), ctx)?.lab?.secrets[0]!.material).toBe('ore');
    // the smallest and the largest the editor allows, on the edge of the analysis box
    expect(secretsAreExact(SITES.block, [ball('air', [-10, 3, 10], [0.5, 0.5, 0.5]) as Body])).toBe(true);
    expect(secretsAreExact(SITES.block, [ball('air', [10, 15, -10], [4, 4, 4]) as Body])).toBe(true);
    expect(parseRun(make([]), ctx)?.lab?.secrets).toEqual([]);
  });

  it.each([
    ['a material that is not one of ours', [box('bogus', [0, 9, 0], [4, 3, 4])]],
    ['a negative size', [box('air', [0, 9, 0], [-4, 3, 4])]],
    ['a box of material "bogus" with negative sizes', [box('bogus', [0, 9, 0], [-4, -3, -4])]],
    ['a size below the smallest the editor makes', [ball('air', [0, 9, 0], [0.1, 0.5, 0.5])]],
    ['a size above the largest', [ball('air', [0, 9, 0], [9, 9, 9])]],
    ['a middle outside the analysis box', [ball('air', [50, 9, 0], [2, 2, 2])]],
    ['a middle below the box', [ball('air', [0, -1, 0], [2, 2, 2])]],
    ['lead on a site whose dense material is ore', [ball('lead', [0, 9, 0], [2, 2, 2])]],
    ['seven bodies', new Array(7).fill(ball('air', [0, 9, 0], [2, 2, 2]))],
    ['a size that is not a number', [box('air', [0, 9, 0], [4, 'x' as unknown as number, 4])]],
  ])('refuses a record with %s', (_name, secrets) => {
    expect(parseRun(make(secrets), ctx)).toBeNull();
  });

  it('the editor\'s own work always passes (what a lab saves is what it reads)', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    // sizes and places the editor clamps: what is stored is the clamped, and it reads back as it is
    live.a.labSet({ secrets: [{ id: 'x', material: 'air', shape: { kind: 'box', center: [99, 99, 99], size: [-5, 500, 3] } }, ORE] });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(1);
    await settle(live);
    const held = live.store.lab.value.secrets;
    const back = reload(live);
    back.store.fromAddress(() => back.a.openLab('block'));
    await back.store.idle();
    expect(back.store.lab.value.secrets).toEqual(held);
    expect(back.store.toast.value?.text).toContain('Picked up');
  });

  it('starts the lab again from the page\'s own when the record is refused, rather than a repaired experiment', async () => {
    const live = page();
    live.store.fromAddress(() => live.a.openLab('block'));
    await live.store.idle();
    live.a.labSet({ secrets: [ROOM], revealed: false });
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    const record = stored(live) as { lab: { secrets: { material: string; shape: { size: number[] } }[] } };
    record.lab.secrets[0]!.material = 'bogus';
    record.lab.secrets[0]!.shape.size = [-4, -3, -4];
    live.session.data.set(RESUME_KEY, JSON.stringify(record));
    const back = reload(live);
    back.store.fromAddress(() => back.a.openLab('block'));
    await back.store.idle();
    expect(back.store.lab.value.secrets).toEqual([]);
    expect(back.store.placements.value).toEqual([]);
    expect(back.store.toast.value).toBeNull();
  });
});

describe('the spend floor stays honest', () => {
  const ctx: RunContext = { key: 'level:one', level: level(), site: SITES.block, mode: 'level' };
  const record = (days: number, spent: number, since: [number, number]): string => JSON.stringify({
    v: 1, key: 'level:one', days, spent, barometer: true, hints: 0, claim: null,
    placements: [
      { id: 'A', padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard', since: since[0] },
      { id: 'B', padId: 'p2', position: [4, 0.2, 0], azimuthDeg: 45, tiltDeg: 10, size: 'small', since: since[1] },
    ],
  });

  it('raises a spend below what the standing telescopes must have counted, and leaves a higher one alone', () => {
    expect(parseRun(record(10, 0, [0, 4]), ctx)?.spent).toBe(16);
    expect(parseRun(record(10, 100, [0, 4]), ctx)?.spent).toBe(100);
  });

  it('is never above the spend in anything the store writes: after counting, clearing, removing, a replaced engine and a checkpoint', async () => {
    const floorOf = (p: { session: FakeSession }): number => records(p).placements.reduce((sum, q) => sum + (records(p).days - q.since), 0);
    const live = page();
    live.a.startLevel('one');
    live.a.addDetector('p1');
    await live.store.idle();
    live.a.expose(3);
    await live.store.idle();
    live.a.addDetector('p2');
    await live.store.idle();
    live.a.expose(2);
    await settle(live);
    expect(floorOf(live)).toBe(5 + 2);
    expect(records(live).spent).toBeGreaterThanOrEqual(floorOf(live));
    live.a.removeDetector('A');
    await settle(live);
    expect(records(live).spent).toBeGreaterThanOrEqual(floorOf(live));
    expect(records(live).spent).toBe(7);
    live.a.resetCounts();
    await settle(live);
    expect(floorOf(live)).toBe(0);
    expect(records(live).spent).toBe(7);
    live.a.expose(1);
    await settle(live);
    expect(records(live).spent).toBe(8);
    expect(records(live).spent).toBeGreaterThanOrEqual(floorOf(live));
  });
});

