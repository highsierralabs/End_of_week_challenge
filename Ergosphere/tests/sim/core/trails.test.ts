// Trails: the points the core records as bodies move, and the store that puts the payloads of
// successive snapshots back together (plan T08).
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../../src/contracts/scene';
import { type SimSnapshot } from '../../../src/contracts/sim';
import { SimCore } from '../../../src/sim/core/core';
import { EXTRA_TRAILS, TRAIL_ANGLE, TRAIL_POINTS, TRAIL_STRIDE, createTrailStore, type Trail, type TrailStore, type TrailsExtra } from '../../../src/sim/core/trails';
import { planet, probe, run, sceneOf, star } from './scenes';

const R = 1e8;
const SPEED = Math.sqrt(1 / R);
const PERIOD = (2 * Math.PI * R) / SPEED;
/** A star and a planet too light to move it, on a circle of radius R in the xy plane. */
const circle = sceneOf([star('s', 1, [0, 0, 0]), planet('p', 1e-12, [R, 0, 0], [0, SPEED, 0])]);

const payload = (snap: SimSnapshot): TrailsExtra => snap.extras[EXTRA_TRAILS] as TrailsExtra;

/** A core with the scene loaded, and a store that has seen the answer to the load. */
function begin(scene: Scene): { core: SimCore; store: TrailStore; first: SimSnapshot } {
  const core = new SimCore();
  const store = createTrailStore();
  const first = core.handle({ type: 'load', scene }) as SimSnapshot;
  store.apply(first);
  return { core, store, first };
}

/** The points of a trail, oldest first, as [x, y, z, t]. */
function pointsOf(trail: Trail | undefined): number[][] {
  const out: number[][] = [];
  if (!trail) return out;
  for (let k = 0; k < trail.count; k++) {
    const o = ((trail.start + k) % TRAIL_POINTS) * TRAIL_STRIDE;
    out.push(Array.from(trail.points.subarray(o, o + TRAIL_STRIDE)));
  }
  return out;
}

describe('trails: what the core records', () => {
  it('ships the starting point of every body with the first snapshot', () => {
    const { core, first: loaded } = begin(circle);
    const first = payload(loaded);
    expect([...first.ids].sort()).toEqual(['p', 's']);
    expect(first.counts).toEqual([1, 1]);
    expect([...first.restart].sort()).toEqual(['p', 's']);
    expect(first.points.length).toBe(2 * TRAIL_STRIDE);
    // Nothing new until something moves.
    const second = payload(core.snapshot());
    expect(second.ids).toEqual([]);
    expect(second.points.length).toBe(0);
    expect(second.epoch).toBe(first.epoch);
  });

  it('keeps a point each time the direction of travel has turned by the angle, read from inside the steps', () => {
    const { core, store } = begin(circle);
    // A quarter of an orbit in one advance: the integrator needs only a few steps for it.
    const snap = run(core, PERIOD / 4);
    store.apply(snap);
    const points = pointsOf(store.get('p'));
    const expected = Math.PI / 2 / TRAIL_ANGLE;
    console.log(`quarter orbit: ${snap.diag.steps} integrator steps, ${points.length} trail points (a point every ${((90 / (points.length - 1)) || 0).toFixed(2)} degrees)`);
    expect(snap.diag.steps).toBeLessThan(12);
    // Between one and one and a half angles apart.
    expect(points.length - 1).toBeLessThanOrEqual(Math.ceil(expected));
    expect(points.length - 1).toBeGreaterThanOrEqual(Math.floor(expected / 1.5));
    let before = -1;
    let angleBefore = -1;
    for (const [x, y, z, t] of points as [number, number, number, number][]) {
      // On the circle, at the angle the time says. Not to rounding: the first post-Newtonian
      // term changes this orbit by a few times M/r = 1e-8.
      expect(Math.hypot(x, y) / R).toBeCloseTo(1, 6);
      expect(z).toBe(0);
      const angle = Math.atan2(y, x);
      expect(angle).toBeCloseTo((2 * Math.PI * t) / PERIOD, 6);
      expect(t).toBeGreaterThan(before);
      if (angleBefore >= 0) {
        expect(angle - angleBefore).toBeGreaterThan(TRAIL_ANGLE * 0.999);
        expect(angle - angleBefore).toBeLessThan(TRAIL_ANGLE * 1.501);
      }
      before = t;
      angleBefore = angle;
    }
    // The star goes round the centre of mass too, on a circle a millionth of a millionth the
    // size: the rule is about direction, so it leaves points as well.
    expect(pointsOf(store.get('s')).length).toBeGreaterThan(1);
  });

  it('gives the same trail whether time is asked for in large pieces or small', () => {
    const collect = (slices: number): number[][] => {
      const { core, store } = begin(circle);
      for (let k = 1; k <= slices; k++) store.apply(run(core, (PERIOD / 2) * (k / slices)));
      return pointsOf(store.get('p'));
    };
    const coarse = collect(2);
    const fine = collect(400);
    // The same rule decides in both, but where exactly a point falls depends on where the steps
    // end; the two trails have about the same number of points and lie on the same curve.
    expect(Math.abs(coarse.length - fine.length)).toBeLessThanOrEqual(0.4 * coarse.length);
    for (const [x, y] of fine as [number, number][]) expect(Math.hypot(x, y) / R).toBeCloseTo(1, 6);
  });

  it('keeps one point for a body that moves in a straight line', () => {
    const { core, store } = begin(sceneOf([probe('a', [0, 0, 0], [0.1, 0, 0]), probe('b', [0, 50, 0], [0, 0.2, 0])]));
    for (let k = 1; k <= 20; k++) store.apply(run(core, 100 * k));
    expect(pointsOf(store.get('a'))).toEqual([[0, 0, 0, 0]]);
    expect(pointsOf(store.get('b'))).toEqual([[0, 50, 0, 0]]);
  });

  it('holds the newest points when a body has made more than the ring holds', () => {
    const { core, store } = begin(circle);
    for (let k = 1; k <= 60; k++) store.apply(run(core, (PERIOD * 3 * k) / 60));
    const trail = store.get('p')!;
    expect(trail.count).toBe(TRAIL_POINTS);
    const points = pointsOf(trail);
    for (let k = 1; k < points.length; k++) expect(points[k]![3]).toBeGreaterThan(points[k - 1]![3]!);
    expect(points[points.length - 1]![3]).toBeGreaterThan(2.95 * PERIOD);
    // Three orbits make more points than the ring holds: the first part of the path is gone.
    expect(points[0]![3]).toBeGreaterThan(0.2 * PERIOD);
    // And asked to send everything again, the core sends the same newest points.
    core.handle({ type: 'setOption', key: 'trails', value: 'resend' });
    const all = payload(core.snapshot());
    expect(all.counts[all.ids.indexOf('p')]).toBe(TRAIL_POINTS);
    const again = createTrailStore();
    again.apply({ ...core.snapshot(), extras: { [EXTRA_TRAILS]: all } });
    expect(pointsOf(again.get('p'))).toEqual(points);
  });
});

describe('trails: edits, loads and removals', () => {
  it('restarts the trail of a body an edit moved, and nobody else\'s', () => {
    const { core, store } = begin(circle);
    store.apply(run(core, PERIOD / 8));
    expect(pointsOf(store.get('p')).length).toBeGreaterThan(5);
    const version = store.version;
    core.handle({ type: 'editBody', id: 'p', patch: { pos: [0, 2 * R, 0] } });
    const snap = core.snapshot();
    expect(payload(snap).restart).toEqual(['p']);
    store.apply(snap);
    expect(pointsOf(store.get('p'))).toEqual([[0, 2 * R, 0, PERIOD / 8]]);
    expect(pointsOf(store.get('s')).length).toBeGreaterThan(1);
    expect(store.version).toBeGreaterThan(version);
    // A change of mass moves nothing: the trail goes on.
    core.handle({ type: 'editBody', id: 'p', patch: { mass: 2e-12 } });
    expect(payload(core.snapshot()).restart).toEqual([]);
  });

  it('throws every trail away when a scene is loaded', () => {
    const { core, store } = begin(circle);
    store.apply(run(core, PERIOD / 8));
    const epoch = payload(core.snapshot()).epoch;
    const loaded = core.handle({ type: 'load', scene: sceneOf([star('other', 1, [5, 5, 5])]) }) as SimSnapshot;
    expect(payload(loaded).epoch).not.toBe(epoch);
    store.apply(loaded);
    expect(store.ids()).toEqual(['other']);
    expect(pointsOf(store.get('other'))).toEqual([[5, 5, 5, 0]]);
  });

  it('carries a trail along when a removal moves its body to another slot, and drops the removed body\'s', () => {
    const scene = sceneOf([star('s', 1, [0, 0, 0]), planet('gone', 1e-12, [3 * R, 0, 0], [0, SPEED / 2, 0]), planet('p', 1e-12, [R, 0, 0], [0, SPEED, 0])]);
    const { core, store } = begin(scene);
    store.apply(run(core, PERIOD / 8));
    const before = pointsOf(store.get('p'));
    expect(store.ids().sort()).toEqual(['gone', 'p', 's']);
    // 'p' is the last body: it moves into the slot 'gone' leaves.
    core.handle({ type: 'removeBody', id: 'gone' });
    store.apply(run(core, PERIOD / 4));
    expect(core.world.indexOf('p')).toBe(1);
    expect(store.ids().sort()).toEqual(['p', 's']);
    const after = pointsOf(store.get('p'));
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.length).toBeGreaterThan(before.length + 5);
    for (const [x, y] of after as [number, number][]) expect(Math.hypot(x, y) / R).toBeCloseTo(1, 6);
  });

  it('can be switched off and on', () => {
    const { core } = begin(circle);
    core.handle({ type: 'setOption', key: 'trails', value: false });
    expect(EXTRA_TRAILS in run(core, PERIOD / 8).extras).toBe(false);
    core.handle({ type: 'setOption', key: 'trails', value: true });
    const snap = core.snapshot();
    // Switched on again, every body starts a new trail where it is now.
    expect(payload(snap).counts).toEqual([1, 1]);
    expect(payload(snap).points[3]).toBe(PERIOD / 8);
  });

  it('ignores a snapshot without a trail payload, or with one it cannot read', () => {
    const store = createTrailStore();
    const snap = new SimCore().snapshot();
    expect(() => store.apply({ ...snap, extras: {} })).not.toThrow();
    expect(() => store.apply({ ...snap, extras: { [EXTRA_TRAILS]: { epoch: 'x' } } })).not.toThrow();
    expect(store.ids()).toEqual([]);
    expect(store.version).toBe(0);
  });
});
