import { describe, expect, it } from 'vitest';
import {
  LIMITS, centroid, createFalcon, createFlock, defaultParams, resetFlock, setCount, stepFalcon, stepFlock,
  type Falcon, type Flock, type Params,
} from '../../src/sim/index';

const DT = 1 / 60;

/** A falcon parked far outside the box, where no bird can be afraid of it. */
function farFalcon(): Falcon {
  const f = createFalcon();
  f.x = 5000;
  f.y = 5000;
  f.z = 5000;
  f.vx = 0;
  f.vy = 0;
  f.vz = 0;
  return f;
}

function run(flock: Flock, params: Params, falcon: Falcon, steps: number, each?: (step: number) => void): void {
  for (let s = 0; s < steps; s++) {
    each?.(s);
    stepFlock(flock, params, falcon, DT);
  }
}

function allFinite(flock: Flock): boolean {
  for (let i = 0; i < flock.count; i++) {
    const ok = Number.isFinite(flock.px[i]!) && Number.isFinite(flock.py[i]!) && Number.isFinite(flock.pz[i]!)
      && Number.isFinite(flock.vx[i]!) && Number.isFinite(flock.vy[i]!) && Number.isFinite(flock.vz[i]!)
      && Number.isFinite(flock.phase[i]!) && Number.isFinite(flock.alarm[i]!);
    if (!ok) return false;
  }
  return true;
}

function countWithin(flock: Flock, x: number, y: number, z: number, r: number): number {
  let c = 0;
  for (let i = 0; i < flock.count; i++) {
    const dx = flock.px[i]! - x;
    const dy = flock.py[i]! - y;
    const dz = flock.pz[i]! - z;
    if (dx * dx + dy * dy + dz * dz < r * r) c++;
  }
  return c;
}

function rmsRadius(flock: Flock): number {
  const c = centroid(flock, { x: 0, y: 0, z: 0 });
  let sum = 0;
  for (let i = 0; i < flock.count; i++) {
    const dx = flock.px[i]! - c.x;
    const dy = flock.py[i]! - c.y;
    const dz = flock.pz[i]! - c.z;
    sum += dx * dx + dy * dy + dz * dz;
  }
  return Math.sqrt(sum / flock.count);
}

function meanNearest(flock: Flock): number {
  let sum = 0;
  for (let i = 0; i < flock.count; i++) {
    let best = Infinity;
    for (let j = 0; j < flock.count; j++) {
      if (j === i) continue;
      const dx = flock.px[i]! - flock.px[j]!;
      const dy = flock.py[i]! - flock.py[j]!;
      const dz = flock.pz[i]! - flock.pz[j]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) best = d2;
    }
    sum += Math.sqrt(best);
  }
  return sum / flock.count;
}

describe('determinism', () => {
  it('gives the same state for the same seed after 200 steps, and a different one for another seed', () => {
    const make = (seed: number): Flock => {
      const flock = createFlock(400, 400, seed);
      const falcon = createFalcon();
      const params = defaultParams();
      for (let s = 0; s < 200; s++) {
        stepFalcon(falcon, null, flock, DT);
        stepFlock(flock, params, falcon, DT);
      }
      return flock;
    };
    const a = make(7);
    const b = make(7);
    const c = make(8);
    expect(Array.from(a.px)).toEqual(Array.from(b.px));
    expect(Array.from(a.vy)).toEqual(Array.from(b.vy));
    expect(Array.from(a.alarm)).toEqual(Array.from(b.alarm));
    expect(Array.from(a.px)).not.toEqual(Array.from(c.px));
  });

  it('resetFlock returns a used flock to its seeded start', () => {
    const fresh = createFlock(200, 200, 3);
    const used = createFlock(200, 200, 3);
    run(used, defaultParams(), farFalcon(), 50);
    resetFlock(used, 3);
    expect(Array.from(used.px)).toEqual(Array.from(fresh.px));
    expect(Array.from(used.vz)).toEqual(Array.from(fresh.vz));
    expect(Array.from(used.alarm)).toEqual(Array.from(fresh.alarm));
  });
});

describe('stability', () => {
  it('keeps 1000 birds finite, inside the outer box and within the speed limits for 600 steps with a circling falcon', () => {
    const flock = createFlock(1000, 1000, 21);
    const params = defaultParams();
    const falcon = createFalcon();
    const outerX = params.boundsX + LIMITS.outerXMargin;
    let worstLow = Infinity;
    let worstHigh = 0;
    for (let s = 0; s < 600; s++) {
      const t = s * DT;
      // A circle of radius 60 m through the middle of the box, at 30 m/s.
      falcon.x = 60 * Math.cos(t * 0.5);
      falcon.y = 45 + 15 * Math.sin(t * 0.8);
      falcon.z = 40 * Math.sin(t * 0.5);
      falcon.vx = -30 * Math.sin(t * 0.5);
      falcon.vy = 12 * Math.cos(t * 0.8);
      falcon.vz = 20 * Math.cos(t * 0.5);
      stepFlock(flock, params, falcon, DT);
      if (s % 20 === 0 || s === 599) {
        expect(allFinite(flock)).toBe(true);
        for (let i = 0; i < flock.count; i++) {
          const sp = Math.hypot(flock.vx[i]!, flock.vy[i]!, flock.vz[i]!);
          if (sp < worstLow) worstLow = sp;
          if (sp > worstHigh) worstHigh = sp;
          expect(Math.abs(flock.px[i]!)).toBeLessThanOrEqual(outerX + 1e-3);
          expect(Math.abs(flock.pz[i]!)).toBeLessThanOrEqual(LIMITS.outerZ + 1e-3);
          expect(flock.py[i]!).toBeGreaterThanOrEqual(LIMITS.floorY - 1e-3);
          expect(flock.py[i]!).toBeLessThanOrEqual(LIMITS.ceilY + 1e-3);
          expect(flock.alarm[i]!).toBeGreaterThanOrEqual(0);
          expect(flock.alarm[i]!).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(worstLow).toBeGreaterThanOrEqual(LIMITS.minSpeed - 1e-3);
    expect(worstHigh).toBeLessThanOrEqual(LIMITS.maxSpeed + 1e-3);
  });

  it('setCount up and down keeps the state finite and the count right', () => {
    const flock = createFlock(2000, 500, 4);
    const params = defaultParams();
    const falcon = createFalcon();
    run(flock, params, falcon, 30);
    setCount(flock, 2000);
    expect(flock.count).toBe(2000);
    expect(allFinite(flock)).toBe(true);
    run(flock, params, falcon, 60);
    expect(allFinite(flock)).toBe(true);
    setCount(flock, 120);
    expect(flock.count).toBe(120);
    run(flock, params, falcon, 60);
    expect(allFinite(flock)).toBe(true);
    setCount(flock, 99999);
    expect(flock.count).toBe(2000);
    setCount(flock, -5);
    expect(flock.count).toBe(0);
    run(flock, params, falcon, 5);
    setCount(flock, 300);
    expect(flock.count).toBe(300);
    run(flock, params, falcon, 60);
    expect(allFinite(flock)).toBe(true);
    // New birds spawn near the centroid.
    const c = centroid(flock, { x: 0, y: 0, z: 0 });
    const before = flock.count;
    setCount(flock, before + 200);
    expect(countWithin(flock, c.x, c.y, c.z, 60)).toBeGreaterThanOrEqual(200);
  });
});

describe('fear', () => {
  /** Hold a still falcon at the flock's centroid and count the birds left close to it. */
  function inside(fearRadius: number | null): { near: number; within20: number } {
    const flock = createFlock(1000, 1000, 9);
    const params = defaultParams();
    if (fearRadius !== null) params.fearRadius = fearRadius;
    const falcon = farFalcon();
    const c = { x: 0, y: 0, z: 0 };
    run(flock, params, falcon, 240, () => {
      if (fearRadius === null) return;
      centroid(flock, c);
      falcon.x = c.x;
      falcon.y = c.y;
      falcon.z = c.z;
    });
    centroid(flock, c);
    const r = fearRadius ?? 40;
    return { near: countWithin(flock, c.x, c.y, c.z, r / 2), within20: countWithin(flock, c.x, c.y, c.z, 20) };
  }

  it('a still falcon in the middle empties the space within half the fear radius; a small fear radius moves far fewer birds', () => {
    const calm = inside(null);
    const wide = inside(40);
    const narrow = inside(10);
    expect(calm.within20).toBeGreaterThan(40);
    expect(wide.near).toBeLessThanOrEqual(5);
    expect(narrow.near).toBeLessThanOrEqual(5);
    const movedWide = calm.within20 - wide.within20;
    const movedNarrow = calm.within20 - narrow.within20;
    expect(movedWide).toBeGreaterThan(40);
    expect(movedNarrow).toBeLessThan(movedWide * 0.5);
  });

  it('alarm reaches birds outside the fear radius, and decays once the falcon is far away', () => {
    const flock = createFlock(1000, 1000, 13);
    const params = defaultParams();
    params.fearRadius = 15;
    const falcon = farFalcon();
    const c = centroid(flock, { x: 0, y: 0, z: 0 });
    falcon.x = c.x;
    falcon.y = c.y;
    falcon.z = c.z;
    run(flock, params, falcon, 12);
    let outside = 0;
    for (let i = 0; i < flock.count; i++) {
      const d = Math.hypot(flock.px[i]! - falcon.x, flock.py[i]! - falcon.y, flock.pz[i]! - falcon.z);
      if (d > params.fearRadius + 2 && flock.alarm[i]! > 0.2) outside++;
    }
    expect(outside).toBeGreaterThan(20);

    falcon.x = 5000;
    run(flock, params, falcon, 420);
    let worst = 0;
    for (let i = 0; i < flock.count; i++) worst = Math.max(worst, flock.alarm[i]!);
    expect(worst).toBeLessThan(0.02);
  });
});

describe('sliders', () => {
  function settled(change: (p: Params) => void): Flock {
    const flock = createFlock(600, 600, 17);
    const params = defaultParams();
    change(params);
    run(flock, params, farFalcon(), 480);
    return flock;
  }

  it('more cohesion gives a smaller flock', () => {
    const loose = rmsRadius(settled((p) => { p.cohesion = 0; }));
    const tight = rmsRadius(settled((p) => { p.cohesion = 2; }));
    expect(tight).toBeLessThan(loose);
  });

  it('more separation gives more room between neighbours', () => {
    const close = meanNearest(settled((p) => { p.separation = 0; }));
    const apart = meanNearest(settled((p) => { p.separation = 2; }));
    expect(apart).toBeGreaterThan(close);
  });
});

describe('speed', () => {
  it('steps 4000 birds 60 times in under 3 s', () => {
    const flock = createFlock(4000, 4000, 1);
    const params = defaultParams();
    const falcon = createFalcon();
    for (let s = 0; s < 30; s++) stepFlock(flock, params, falcon, DT); // warm up
    const t0 = performance.now();
    for (let s = 0; s < 60; s++) {
      stepFalcon(falcon, null, flock, DT);
      stepFlock(flock, params, falcon, DT);
    }
    const ms = performance.now() - t0;
    console.log(`4000 birds: ${(ms / 60).toFixed(3)} ms per step (${ms.toFixed(0)} ms for 60 steps)`);
    expect(ms).toBeLessThan(3000);
  });
});
