import { describe, expect, it } from 'vitest';
import type { DetectorImage, ExposureState, Peak } from '../../src/contracts';
import { createTimeline, keepsDay, TIMELINE_BYTES } from '../../src/game/timeline';
import { createStore } from '../../src/game/store';
import { rig } from './fixtures';

const BINS = 32;

function image(id: string, days: number, opacity = new Float32Array(BINS * BINS).fill(50)): DetectorImage {
  const n = BINS * BINS;
  return {
    detectorId: id, bins: BINS, uMax: 1.25, days, total: 1000 * days,
    counts: new Float32Array(n).fill(days), expected: new Float32Array(n).fill(days), sigma: new Float32Array(n).fill(days / 10),
    opacity, impliedOpacity: new Float32Array(n).fill(40),
  };
}

const state = (day: number, ids = ['A'], peaks: Peak[] = []): ExposureState => ({
  day, detectorDays: day * ids.length, muons: 1000 * day * ids.length, pressureAnomalyHpa: 0,
  images: ids.map((id) => image(id, day)), peaks,
});

describe('which days are kept', () => {
  it('is every day to 14, then every 2nd, 4th, 8th, 16th and 32nd', () => {
    const kept = Array.from({ length: 365 }, (_, i) => i + 1).filter(keepsDay);
    expect(kept.slice(0, 14)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(kept.slice(14, 18)).toEqual([15, 16, 18, 20]);
    expect(kept).toContain(32);
    expect(kept).not.toContain(33);
    expect(kept).toContain(36);
    expect(kept).toContain(64);
    expect(kept).not.toContain(70);
    expect(kept).toContain(72);
    // a year is some fifty pictures, not three hundred and sixty-five
    expect(kept.length).toBeLessThan(70);
  });

  it('is never for a day that is not a whole number of one or more', () => {
    for (const day of [0, -3, 0.5, 2.5, NaN, Infinity]) expect(keepsDay(day)).toBe(false);
  });
});

describe('the time machine\'s memory', () => {
  it('keeps the pictures of the days it is told, with the peaks of that day', () => {
    const t = createTimeline();
    const peak = { detectorId: 'A', origin: [0, 0, 0], direction: [0, 1, 0], sigma: 5, sign: 1, u: 0.1, v: 0.2 } as Peak;
    for (let d = 1; d <= 7; d++) t.record(state(d, ['A'], d === 3 ? [peak] : []));
    expect(t.days.value).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const day3 = t.at(3)!;
    expect(day3.images[0]!.days).toBe(3);
    expect(day3.peaks).toEqual([peak]);
    expect(t.at(4)!.peaks).toEqual([]);
    expect(t.at(99)).toBeNull();
  });

  it('keeps one picture per telescope, and shares the rock above each', () => {
    const t = createTimeline();
    for (let d = 1; d <= 3; d++) t.record(state(d, ['A', 'B']));
    expect(t.at(1)!.images.map((i) => i.detectorId)).toEqual(['A', 'B']);
    expect(t.at(1)!.images[0]!.opacity).toBe(t.at(3)!.images[0]!.opacity);
    expect(t.at(1)!.images[0]!.opacity).not.toBe(t.at(1)!.images[1]!.opacity);
  });

  it('skips days it does not keep, and a state with no pictures', () => {
    const t = createTimeline();
    t.record(state(1));
    t.record(state(17));
    t.record({ ...state(2), images: [] });
    t.record(state(0));
    expect(t.days.value).toEqual([1]);
  });

  it('keeps the later report when a day is reported twice', () => {
    const t = createTimeline();
    t.record(state(4));
    const again = state(4);
    again.images[0]!.counts[0] = 999;
    t.record(again);
    expect(t.days.value).toEqual([4]);
    expect(t.at(4)!.images[0]!.counts[0]).toBe(999);
    expect(t.bytes()).toBe(4 * 4 * BINS * BINS);
  });

  it('is held to about a megabyte for a year of four telescopes, keeping the first and last days', () => {
    const t = createTimeline();
    for (let d = 1; d <= 365; d++) t.record(state(d, ['A', 'B', 'C', 'D']));
    expect(t.bytes()).toBeLessThanOrEqual(TIMELINE_BYTES);
    const days = t.days.value;
    expect(days[0]).toBe(1);
    expect(days.at(-1)).toBe(352);
    expect(days.length).toBeGreaterThan(10);
    // the early days, where the picture changes fastest, keep their detail
    expect(days.filter((d) => d <= 7).length).toBeGreaterThanOrEqual(5);
    expect([...days].sort((a, b) => a - b)).toEqual(days);
  });

  it('forgets everything on clear, and the replay with it', () => {
    const t = createTimeline();
    for (let d = 1; d <= 3; d++) t.record(state(d));
    t.show(2);
    expect(t.replay.value).toBe(2);
    t.clear();
    expect(t.days.value).toEqual([]);
    expect(t.replay.value).toBeNull();
    expect(t.bytes()).toBe(0);
    expect(t.at(1)).toBeNull();
  });

  it('replays only a day it has, and goes back to live for any other', () => {
    const t = createTimeline();
    for (let d = 1; d <= 3; d++) t.record(state(d));
    t.show(2);
    expect(t.replay.value).toBe(2);
    t.show(9);
    expect(t.replay.value).toBeNull();
    t.show(1);
    t.show(null);
    expect(t.replay.value).toBeNull();
  });

  it('starts again when the day counter goes down (the engine counted from nothing)', () => {
    const t = createTimeline();
    for (let d = 1; d <= 6; d++) t.record(state(d));
    t.record(state(2));
    expect(t.days.value).toEqual([2]);
  });

  it('does not keep the arrays of the state it was given alive more than it must', () => {
    const t = createTimeline();
    const s = state(1);
    t.record(s);
    // what it holds is its own list of images, so a caller that reuses its list changes nothing
    s.images.length = 0;
    expect(t.at(1)!.images).toHaveLength(1);
  });
});

describe('the store keeps and drops the pictures', () => {
  async function counted() {
    const r = rig();
    const store = createStore(r.deps);
    store.actions.startLevel('one');
    store.actions.addDetector('p1');
    await store.idle();
    store.actions.expose(7);
    await store.idle();
    return { ...r, store, a: store.actions };
  }

  it('records the days the engine reports while counting', async () => {
    const { store } = await counted();
    // the fake engine reports halfway and at the end
    expect(store.timeline.days.value).toEqual([4, 7]);
    expect(store.timeline.at(7)!.images[0]!.days).toBe(7);
  });

  it('goes back to live when counting starts again', async () => {
    const { store, a } = await counted();
    store.timeline.show(4);
    expect(store.timeline.replay.value).toBe(4);
    a.expose(1);
    expect(store.timeline.replay.value).toBeNull();
    await store.idle();
    expect(store.timeline.days.value.at(-1)).toBe(8);
  });

  it('drops them when the counts are cleared', async () => {
    const { store, a } = await counted();
    a.resetCounts();
    expect(store.timeline.days.value).toEqual([]);
    await store.idle();
  });

  it('drops them when a telescope is added, moved or taken away', async () => {
    for (const change of [
      (a: ReturnType<typeof createStore>['actions']) => a.addDetector('p2'),
      (a: ReturnType<typeof createStore>['actions']) => a.moveDetector('A', 'p2'),
      (a: ReturnType<typeof createStore>['actions']) => a.removeDetector('A'),
      (a: ReturnType<typeof createStore>['actions']) => a.updateDetector('A', { azimuthDeg: 10 }),
    ]) {
      const { store, a } = await counted();
      expect(store.timeline.days.value.length).toBeGreaterThan(0);
      change(a);
      expect(store.timeline.days.value).toEqual([]);
      await store.idle();
    }
  });

  it('drops them on a retry and on leaving the level', async () => {
    const { store, a } = await counted();
    a.retry();
    expect(store.timeline.days.value).toEqual([]);
    await store.idle();
    a.addDetector('p1');
    await store.idle();
    a.expose(3);
    await store.idle();
    expect(store.timeline.days.value.length).toBeGreaterThan(0);
    a.openCampaign();
    expect(store.timeline.days.value).toEqual([]);
  });

  it('drops them when the lab\'s hidden things change', async () => {
    const r = rig();
    const store = createStore(r.deps);
    store.actions.openLab('block');
    store.actions.addDetector('p1', 'standard');
    await store.idle();
    store.actions.expose(2);
    await store.idle();
    expect(store.timeline.days.value.length).toBeGreaterThan(0);
    store.actions.labSet({ weather: true });
    expect(store.timeline.days.value).toEqual([]);
  });
});
