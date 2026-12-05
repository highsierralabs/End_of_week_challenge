// The trail store: thinning that stays within its tolerance, the ring, restarts, and the reader
// of the worker's payload.
import { describe, expect, it } from 'vitest';
import { TRAIL_STRIDE, TRAIL_WINDOW, Trail, TrailStore, readTrailsPayload, trailDeviation } from '../../../src/render/bodies/trails';

/** A circle of radius r sampled n times per turn, moving at speed v (below 1: slower than light). */
function circleSamples(r: number, n: number, turns: number, v = 0.1): Float64Array {
  const count = Math.floor(n * turns);
  const out = new Float64Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / n;
    out[i * 4] = r * Math.cos(a);
    out[i * 4 + 1] = r * Math.sin(a);
    out[i * 4 + 2] = 0.2 * r * Math.sin(3 * a);
    out[i * 4 + 3] = (r * a) / v;
  }
  return out;
}

describe('thinning a trail', () => {
  it('keeps the drawn line within the tolerance of every sample, with far fewer points', () => {
    const samples = circleSamples(100, 2000, 0.9);
    const trail = new Trail(1024);
    const tol = 0.05;
    for (let i = 0; i < samples.length; i += 4) trail.add(samples[i]!, samples[i + 1]!, samples[i + 2]!, samples[i + 3]!, tol);
    expect(trailDeviation(trail, samples, 4)).toBeLessThanOrEqual(tol * (1 + 1e-9));
    expect(trail.count).toBeLessThan(200);
    expect(trail.count).toBeGreaterThan(20);
    // The newest sample is always the last point: the trail ends on its body.
    const last = samples.length - 4;
    expect([trail.x(trail.count - 1), trail.y(trail.count - 1), trail.z(trail.count - 1), trail.t(trail.count - 1)]).toEqual([samples[last], samples[last + 1], samples[last + 2], samples[last + 3]]);
  });

  it('keeps the path within a pixel at the zoom it was recorded at', () => {
    // A picture 1,000 pixels per radian wide and an orbit of radius 300 seen from 5,000 away:
    // one pixel is 5 sim lengths there, and the layer asks for half a pixel.
    const focal = 1000;
    const distance = 5000;
    const pixel = distance / focal;
    const samples = circleSamples(300, 5000, 1.5);
    const trail = new Trail(1024);
    for (let i = 0; i < samples.length; i += 4) trail.add(samples[i]!, samples[i + 1]!, samples[i + 2]!, samples[i + 3]!, 0.5 * pixel);
    const worstPx = trailDeviation(trail, samples, 4) / pixel;
    expect(worstPx).toBeLessThanOrEqual(0.5 * (1 + 1e-9));
    // A straight path costs two points however many samples it has.
    const straight = new Trail(64);
    for (let i = 0; i < 500; i++) straight.add(i * 0.01, 2, 3, i, 0.001);
    expect(straight.count).toBeLessThanOrEqual(2 + Math.ceil(500 / TRAIL_WINDOW));
  });

  it('forgets its oldest points when the ring is full', () => {
    const trail = new Trail(8);
    // A tight zigzag: every sample is kept.
    for (let i = 0; i < 100; i++) trail.add(i * 0.1, i % 2 === 0 ? 0 : 5, 0, i * 100, 1e-6);
    expect(trail.count).toBeLessThanOrEqual(9);
    expect(trail.x(trail.count - 1)).toBeCloseTo(9.9, 12);
    for (let i = 1; i < trail.count; i++) expect(trail.t(i)).toBeGreaterThan(trail.t(i - 1));
  });

  it('starts again after a jump faster than light or when time runs backwards, and ignores repeats', () => {
    const trail = new Trail(64);
    trail.add(0, 0, 0, 0, 0.01);
    trail.add(0.5, 0, 0, 1, 0.01);
    trail.add(1.0, 0.2, 0, 2, 0.01);
    const before = trail.count;
    trail.add(1.0, 0.2, 0, 2, 0.01);
    trail.add(1.0, 0.2, 0, 3, 0.01);
    expect(trail.count).toBe(before);
    // 500 lengths in one unit of time: an edit, not motion.
    trail.add(500, 0, 0, 4, 0.01);
    expect(trail.count).toBe(1);
    expect(trail.x(0)).toBe(500);
    trail.add(500.5, 0, 0, 5, 0.01);
    expect(trail.count).toBe(2);
    trail.add(400, 0, 0, 1, 0.01);
    expect(trail.count).toBe(1);
    trail.add(NaN, 0, 0, 2, 0.01);
    expect(trail.count).toBe(1);
  });

  it('keeps going when two sources give one instant a little apart, and restarts on an edit at a standing time (Rev 5)', () => {
    // GW150914 in a browser, 2026-12-05: the worker's point and the snapshot's position at the
    // same time differed by about 1e-4 to 5e-3 sim lengths, and every such pair restarted the trail.
    const trail = new Trail(64);
    trail.add(0, 0, 0, 0, 0.01);
    trail.add(0.5, 0, 0, 1, 0.01);
    trail.add(1.0, 0.2, 0, 2, 0.01);
    const before = trail.count;
    trail.add(1.0, 0.205, 0, 2, 0.01);
    expect(trail.count).toBe(before);
    expect(trail.y(trail.count - 1)).toBe(0.2);
    // A sample just after, within the tolerance of light's reach, also goes on.
    trail.add(1.0, 0.208, 0, 2.000001, 0.01);
    expect(trail.count).toBeGreaterThanOrEqual(before);
    // Time stands still and the body is dragged across the scene: an edit.
    trail.add(40, 0, 0, 2.000001, 0.01);
    expect(trail.count).toBe(1);
  });

  it('does not mistake rounding for a jump far from the origin', () => {
    // 40 au from the origin in sim lengths a Float64 steps by 4.8e-7. A body moving at half the
    // speed of light, sampled every 1e-8 time units, truly moves 5e-9 per sample, but its stored
    // coordinate stands still and then jumps a whole step: fifty times what light covers in one
    // sample. That is rounding, not an edit, and the trail must go on.
    const trail = new Trail(64);
    const x0 = 4.05e9;
    let jumps = 0;
    for (let i = 0; i < 400; i++) {
      if (i > 0 && x0 + i * 5e-9 !== x0 + (i - 1) * 5e-9) jumps++;
      trail.add(x0 + i * 5e-9, 0, 0, i * 1e-8, 1e-3);
    }
    expect(jumps).toBeGreaterThanOrEqual(2);
    expect(trail.t(0)).toBe(0);
    expect(trail.count).toBe(2);
  });
});

describe('the trail store', () => {
  it('keeps one trail per body, shorter for probes, and prunes the ones that are gone', () => {
    const store = new TrailStore(100, 10);
    expect(store.open('a').capacity).toBe(100);
    expect(store.open('p', true).capacity).toBe(10);
    expect(store.open('a')).toBe(store.get('a'));
    store.prune((id) => id === 'a');
    expect(store.size).toBe(1);
    expect(store.get('p')).toBeUndefined();
    store.setTime(10);
    store.setTime(11);
    expect(store.size).toBe(1);
    store.setTime(3);
    expect(store.size).toBe(0);
  });

  it('reads the worker\'s payload and refuses anything else', () => {
    // The shape plan T08's recorder ships (TrailsExtra in src/sim/core/trails.ts).
    const good = { epoch: 2, restart: ['b'], ids: ['a', 'b'], counts: [2, 1], points: new Float64Array([1, 2, 3, 10, 4, 5, 6, 11, 7, 8, 9, 11]) };
    const read = readTrailsPayload(good)!;
    expect(read.ids).toEqual(['a', 'b']);
    expect(read.epoch).toBe(2);
    expect(read.restart).toEqual(['b']);
    expect(read.points.length).toBe(3 * TRAIL_STRIDE);
    // Without the marks it is still a payload.
    expect(readTrailsPayload({ ids: [], counts: [], points: new Float64Array(0) })).not.toBeNull();
    for (const bad of [null, 7, 'x', {}, { ids: ['a'], counts: [2], points: new Float64Array(4) }, { ids: ['a'], counts: [1], points: [1, 2, 3, 4] }, { ids: [1], counts: [1], points: new Float64Array(4) }, { ids: ['a'], counts: [-1], points: new Float64Array(0) }, { ids: ['a', 'b'], counts: [1], points: new Float64Array(4) }]) {
      expect(readTrailsPayload(bad)).toBeNull();
    }
  });

  it('obeys a payload\'s marks: a new epoch empties everything, a restart empties one trail', () => {
    const store = new TrailStore();
    const payload = (epoch: number, restart: string[]): NonNullable<ReturnType<typeof readTrailsPayload>> => readTrailsPayload({ epoch, restart, ids: [], counts: [], points: new Float64Array(0) })!;
    store.mark(payload(1, []));
    store.open('a').add(0, 0, 0, 0, 0.1);
    store.open('b').add(0, 0, 0, 0, 0.1);
    store.mark(payload(1, ['a']));
    expect(store.get('a')!.count).toBe(0);
    expect(store.get('b')!.count).toBe(1);
    store.mark(payload(2, []));
    expect(store.size).toBe(0);
  });
});
