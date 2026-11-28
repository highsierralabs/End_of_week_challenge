import { describe, expect, it } from 'vitest';
import {
  Cloth, capsule, catenaryCheck, catenaryParameter, cushion, enclosedVolume, kineticEnergy, maxSpeed,
  maxStretch, plane, roundedBox, runnerOnTable, scarfOverRail, settle, sphere,
} from '../../src/core/drape';

function allFinite(c: Cloth, bound = 10): boolean {
  for (let i = 0; i < c.pos.length; i++) {
    const q = c.pos[i]!;
    if (!Number.isFinite(q) || Math.abs(q) > bound) return false;
  }
  return true;
}

/** Normal of triangle t of an index buffer, from the cloth's rendering positions. */
function triangleNormal(c: Cloth, idx: Uint32Array, t: number): [number, number, number] {
  const p = c.pos, a = 3 * idx[3 * t]!, b = 3 * idx[3 * t + 1]!, d = 3 * idx[3 * t + 2]!;
  const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
  const vx = p[d]! - p[a]!, vy = p[d + 1]! - p[a + 1]!, vz = p[d + 2]! - p[a + 2]!;
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

describe('catenary', () => {
  it('solves for the parameter a: 2 a sinh(span / 2a) = length', () => {
    for (const [span, length] of [[1.5, 2], [1, 2], [1.98, 2], [0.2, 3]] as const) {
      const a = catenaryParameter(span, length);
      expect(2 * a * Math.sinh(span / (2 * a))).toBeCloseTo(length, 10);
    }
    expect(() => catenaryParameter(2, 1.5)).toThrow();
  });

  it('a strip pinned at both ends settles onto the catenary, within 1% of the span', () => {
    const r = catenaryCheck();
    expect(r.maxDeviation).toBeLessThan(0.01);
    expect(Math.abs(r.sag / r.sagExpected - 1)).toBeLessThan(0.01);
    expect(Math.abs(r.arcLength / r.length - 1)).toBeLessThan(0.005);
    expect(r.maxSpeed).toBeLessThan(1e-3);
    expect(r.centreline.length).toBe(2 * 81);
  });

  it('holds for a deep and for a nearly taut chain too', () => {
    for (const span of [0.8, 1.9]) {
      const r = catenaryCheck({ span, length: 2 });
      expect(r.maxDeviation).toBeLessThan(0.01);
      expect(r.maxSpeed).toBeLessThan(1e-3);
    }
  });
});

describe('scarf over a rail', () => {
  const scarf = scarfOverRail({ width: 0.3, length: 1.8 });
  settle(scarf, 10);

  it('does not explode', () => {
    expect(allFinite(scarf)).toBe(true);
  });

  it('STRETCH: no warp or weft link is stretched by more than 0.5% (2% was the aim)', () => {
    expect(maxStretch(scarf)).toBeLessThan(0.005);
    expect(maxStretch(scarf)).toBeGreaterThan(0); // its own weight does stretch it, a little
  });

  it('REST: it has come to rest', () => {
    expect(maxSpeed(scarf)).toBeLessThan(1e-3);
    expect(kineticEnergy(scarf)).toBeLessThan(1e-8);
  });

  it('stays on the rail: friction holds it even when hung off centre, and without friction it slides off', () => {
    const top = (c: Cloth) => { let y = -Infinity; for (let i = 0; i < c.count; i++) y = Math.max(y, c.pos[3 * i + 1]!); return y; };
    const held = scarfOverRail({ width: 0.3, length: 1.8, offset: 0.4, nu: 9, nv: 72 });
    settle(held, 10);
    expect(top(held)).toBeGreaterThan(1.0);
    const slick = scarfOverRail({ width: 0.3, length: 1.8, offset: 0.4, nu: 9, nv: 72, friction: 0 });
    settle(slick, 10);
    expect(top(slick)).toBeLessThan(0.5);
  });

  it('keeps its particles outside the rail and above the floor', () => {
    const r = 0.02 + 0.002;
    for (let i = 0; i < scarf.count; i++) {
      const y = scarf.pos[3 * i + 1]!, z = scarf.pos[3 * i + 2]!;
      expect(Math.hypot(y - 1, z)).toBeGreaterThan(r - 1e-4);
      expect(y).toBeGreaterThan(0.002 - 1e-4);
    }
  });

  it('can be dropped onto the rail from flat without exploding', () => {
    const c = scarfOverRail({ width: 0.3, length: 1.8, flat: true });
    settle(c, 10);
    expect(allFinite(c)).toBe(true);
    expect(maxStretch(c)).toBeLessThan(0.02);
  });
});

describe('runner on a table', () => {
  const runner = runnerOnTable({ width: 0.35, length: 2.0 });
  settle(runner, 10);

  it('does not explode, rests, and keeps its length', () => {
    expect(allFinite(runner)).toBe(true);
    expect(maxSpeed(runner)).toBeLessThan(1e-3);
    expect(maxStretch(runner)).toBeLessThan(0.005);
  });

  it('lies on the table and hangs over both ends', () => {
    let top = -Infinity, low = Infinity;
    for (let i = 0; i < runner.count; i++) {
      top = Math.max(top, runner.pos[3 * i + 1]!);
      low = Math.min(low, runner.pos[3 * i + 1]!);
    }
    expect(top).toBeLessThan(0.75 + 0.01);
    expect(top).toBeGreaterThan(0.75);
    expect(low).toBeLessThan(0.65); // 20 cm of overhang at each end
  });

  it('a flat start falls over the ends without exploding', () => {
    const c = runnerOnTable({ width: 0.35, length: 2.0, flat: true });
    settle(c, 10);
    expect(allFinite(c)).toBe(true);
    expect(maxStretch(c)).toBeLessThan(0.02);
  });
});

describe('cushion', () => {
  const c = cushion({ width: 0.45, length: 0.45 });
  settle(c, 10);

  it('does not explode and comes to rest on the floor', () => {
    expect(allFinite(c)).toBe(true);
    expect(maxSpeed(c)).toBeLessThan(1e-3);
    for (let i = 0; i < c.count; i++) expect(c.pos[3 * i + 1]!).toBeGreaterThan(0.002 - 1e-4);
  });

  it('CUSHION VOLUME: the enclosed volume is within 3% of the target', () => {
    expect(c.volumeTarget).toBeGreaterThan(0);
    expect(Math.abs(c.volume() / c.volumeTarget - 1)).toBeLessThan(0.03);
    expect(enclosedVolume(c.pos, c.indices())).toBeCloseTo(c.volume(), 6);
  });

  it('puffs up: it stands several centimetres tall', () => {
    let top = 0;
    for (let i = 0; i < c.count; i++) top = Math.max(top, c.pos[3 * i + 1]!);
    expect(top).toBeGreaterThan(0.04);
  });

  it('keeps its seams closed and its threads short of 2% stretch', () => {
    const per = c.nu * c.nv;
    for (let j = 0; j < c.nv; j++) {
      for (let k = 0; k < c.nu; k++) {
        if (j !== 0 && j !== c.nv - 1 && k !== 0 && k !== c.nu - 1) continue;
        const a = 3 * (j * c.nu + (c.nu - 1 - k)), b = 3 * (per + j * c.nu + k);
        for (let d = 0; d < 3; d++) expect(c.pos[a + d]).toBe(c.pos[b + d]);
      }
    }
    expect(maxStretch(c)).toBeLessThan(0.02);
  });

  it('has a front and a back, each with uv over [0, 1] and outward faces', () => {
    const front = c.indices(0), back = c.indices(1), all = c.indices();
    expect(front.length).toBe(3 * c.trianglesPerSheet);
    expect(all.length).toBe(front.length + back.length);
    expect(Array.from(all.subarray(0, front.length))).toEqual(Array.from(front));
    const uv = c.uv();
    for (let i = 0; i < uv.length; i++) { expect(uv[i]).toBeGreaterThanOrEqual(0); expect(uv[i]).toBeLessThanOrEqual(1); }
    // Middle triangles: the front's normal points up, the back's down.
    const mid = (c.nv >> 1) * 2 * (c.nu - 1) + (c.nu - 1);
    expect(triangleNormal(c, front, mid)[1]).toBeGreaterThan(0);
    expect(triangleNormal(c, back, mid)[1]).toBeLessThan(0);
  });
});

describe('determinism', () => {
  it('two runs from the same start give bit-identical positions', () => {
    const run = () => { const s = scarfOverRail({ width: 0.3, length: 1.2, nu: 12, nv: 48, flat: true }); settle(s, 3); return s; };
    const a = run(), b = run();
    expect(Buffer.from(a.pos.buffer).equals(Buffer.from(b.pos.buffer))).toBe(true);
    expect(Buffer.from(a.positions().buffer).equals(Buffer.from(b.positions().buffer))).toBe(true);
    const c1 = cushion({ width: 0.3, length: 0.3, nu: 11, nv: 11 }), c2 = cushion({ width: 0.3, length: 0.3, nu: 11, nv: 11 });
    settle(c1, 1); settle(c2, 1);
    expect(Buffer.from(c1.pos.buffer).equals(Buffer.from(c2.pos.buffer))).toBe(true);
  });
});

describe('colliders, pins and buffers', () => {
  it('a sheet dropped on a sphere stays outside it', () => {
    const s = new Cloth({ nu: 21, nv: 21, width: 1, length: 1 }, (u, v) => [u - 0.5, 0.5, 0.5 - v]);
    s.addCollider(sphere([0, 0.2, 0], 0.2));
    s.addCollider(plane(0));
    settle(s, 4);
    expect(allFinite(s)).toBe(true);
    for (let i = 0; i < s.count; i++) {
      expect(Math.hypot(s.pos[3 * i]!, s.pos[3 * i + 1]! - 0.2, s.pos[3 * i + 2]!)).toBeGreaterThan(0.202 - 1e-4);
    }
  });

  it('a rounded box and a slanted capsule hold a sheet up', () => {
    const s = new Cloth({ nu: 15, nv: 15, width: 0.6, length: 0.6 }, (u, v) => [u - 0.5, 0.3, 0.5 - v]);
    s.addCollider(roundedBox([0, 0.1, 0], [0.2, 0.1, 0.2], 0.03));
    s.addCollider(capsule([-0.5, 0.05, 0.4], [0.5, 0.25, 0.4], 0.03));
    s.addCollider(plane(0));
    settle(s, 3);
    expect(allFinite(s)).toBe(true);
    let top = 0;
    for (let i = 0; i < s.count; i++) top = Math.max(top, s.pos[3 * i + 1]!);
    expect(top).toBeGreaterThan(0.2); // resting on the box top at 0.2 m
  });

  it('a pinned particle stays where it is pinned, and falls once unpinned', () => {
    const s = new Cloth({ nu: 5, nv: 5, width: 0.2, length: 0.2 }, (u, v) => [u * 0.2, 1, -v * 0.2]);
    const i = s.index(0, 0);
    s.pin(i, 0, 1, 0);
    settle(s, 1);
    expect([s.pos[3 * i], s.pos[3 * i + 1], s.pos[3 * i + 2]]).toEqual([0, 1, 0]);
    s.unpin(i);
    settle(s, 0.5);
    expect(s.pos[3 * i + 1]!).toBeLessThan(0.5);
  });

  it('gives unit normals, uv in [0, 1] and face-up triangles for a runner on the table', () => {
    const r = runnerOnTable({ width: 0.35, length: 2.0, nu: 8, nv: 40 });
    const n = r.normals();
    for (let i = 0; i < r.count; i++) expect(Math.hypot(n[3 * i]!, n[3 * i + 1]!, n[3 * i + 2]!)).toBeCloseTo(1, 5);
    const idx = r.indices();
    expect(idx.length).toBe(3 * 2 * 7 * 39);
    const mid = 20 * 2 * 7 + 3;
    expect(triangleNormal(r, idx, mid)[1]).toBeGreaterThan(0);
    expect(n[3 * r.index(4, 20) + 1]!).toBeGreaterThan(0.99);
  });

  it('measures the volume of a closed mesh by the divergence theorem', () => {
    // Unit cube, outward-wound.
    const pos = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
    const tri = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
    expect(enclosedVolume(pos, tri)).toBeCloseTo(1, 12);
  });
});

describe('speed', () => {
  it('300 steps of a 48 x 96 scarf take under 3 s (a lenient bound; about 1 s on a desktop)', () => {
    const s = scarfOverRail({ width: 0.45, length: 1.8, nu: 48, nv: 96 });
    const t0 = performance.now();
    settle(s, 5);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(3000);
    expect(allFinite(s)).toBe(true);
  });
});
