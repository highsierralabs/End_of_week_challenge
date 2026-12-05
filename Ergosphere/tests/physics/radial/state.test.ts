// The two-body reduction and the velocity solve of plan T35.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3 } from '../../../src/contracts/math';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { type BodyKind } from '../../../src/contracts/scene';
import { circularOrbitState, holeFrame, kerrHole, ksRadius } from '../../../src/physics/kerr/index';
import { constantsOf, isOutward, sceneVelocity, twoBodyOf, velocityFor } from '../../../src/physics/radial/state';
import { randomState } from '../probe/states';

interface Fake { id: string; kind: BodyKind; mass: number; pos: Vec3; vel: Vec3; chi?: Vec3; radius?: number }

function snapshotOf(bodies: readonly Fake[]): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = [];
  bodies.forEach((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel, k + OFF_VEL);
    state[k + OFF_MASS] = b.mass;
    state.set(b.chi ?? [0, 0, 0], k + OFF_CHI);
    state[k + OFF_RADIUS] = b.radius ?? 0;
    meta.push({ id: b.id, kind: b.kind, name: b.id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false });
  });
  return { t: 0, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

describe('the two-body reduction', () => {
  it('takes the hole that pulls hardest and works in its spin frame', () => {
    const chi: Vec3 = [0.3, -0.4, 0.5];
    const holePos: Vec3 = [100, 50, -20];
    const holeVel: Vec3 = [0.001, 0, 0.002];
    const hp = { mass: 10, chi, pos: holePos, vel: holeVel };
    const frame = holeFrame(hp);
    // A circular orbit built in the hole's frame, carried into the scene.
    const { pos, vel } = circularOrbitState(80, frame.hole, 1, 0.2);
    const toScene = (v: Vec3): Vec3 => [frame.rot[0] * v[0] + frame.rot[3] * v[1] + frame.rot[6] * v[2], frame.rot[1] * v[0] + frame.rot[4] * v[1] + frame.rot[7] * v[2], frame.rot[2] * v[0] + frame.rot[5] * v[1] + frame.rot[8] * v[2]];
    const p = toScene(pos);
    const v = toScene(vel);
    const snap = snapshotOf([
      { id: 'far', kind: 'blackhole', mass: 1000, pos: [1e6, 0, 0], vel: [0, 0, 0] },
      { id: 'h', kind: 'blackhole', mass: 10, pos: holePos, vel: holeVel, chi },
      { id: 'p', kind: 'probe', mass: 0, pos: [p[0] + holePos[0], p[1] + holePos[1], p[2] + holePos[2]], vel: [v[0] + holeVel[0], v[1] + holeVel[1], v[2] + holeVel[2]] },
    ]);
    const tb = twoBodyOf(snap, 2)!;
    expect(tb.primary).toBe(1);
    expect(tb.hole.a).toBeCloseTo(frame.hole.a, 14);
    for (let i = 0; i < 3; i++) {
      expect(tb.x[i]!).toBeCloseTo(pos[i]!, 9);
      expect(tb.v[i]!).toBeCloseTo(vel[i]!, 12);
    }
    const back = sceneVelocity(tb, tb.v);
    for (let i = 0; i < 3; i++) expect(back[i]!).toBeCloseTo(v[i]! + holeVel[i]!, 14);
  });

  it('takes a star without spin for a planet, and adds the planet\'s mass', () => {
    const snap = snapshotOf([
      { id: 'sun', kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], radius: 471 },
      { id: 'earth', kind: 'planet', mass: 3e-6, pos: [1.0e8, 0, 0], vel: [0, 1e-4, 0] },
      { id: 'moon', kind: 'planet', mass: 3.7e-8, pos: [1.0e8 + 2.6e5, 0, 0], vel: [0, 1e-4, 0] },
    ]);
    const earth = twoBodyOf(snap, 1)!;
    expect(earth.primaryKind).toBe('star');
    expect(earth.hole.a).toBe(0);
    expect(earth.hole.mass).toBeCloseTo(1 + 3e-6, 15);
    expect(earth.surface).toBe(471);
    // As for the real Moon, the Sun pulls on it harder than the Earth does (M/d^2: 1e-16 against 4.4e-17).
    expect(twoBodyOf(snap, 2)!.primary).toBe(0);
    // A lone body has nothing to orbit.
    expect(twoBodyOf(snapshotOf([{ id: 'x', kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] }]), 0)).toBeNull();
  });
});

describe('the velocity for given constants', () => {
  it('reproduces a state\'s own constants from a nearby start, and the asked-for ones after a change', () => {
    const rng = createRng(4);
    let solved = 0;
    for (let k = 0; k < 60; k++) {
      const { x, v, hole } = randomState(rng);
      const c = constantsOf(x, v, hole);
      if (!c) continue;
      const r = ksRadius(x, hole.a);
      if (r < 3 * hole.mass) continue;
      const target = { energy: c.energy * (1 + 1e-3), lz: c.lz * 1.02, carter: c.carter * 1.02 * 1.02 };
      const sol = velocityFor(x, v, hole, target);
      if (!sol) continue;
      solved++;
      expect(Math.abs(sol.constants.energy - target.energy)).toBeLessThan(1e-10);
      expect(Math.abs(sol.constants.lz - target.lz)).toBeLessThan(1e-9 * Math.max(1, Math.abs(target.lz)));
      // The radial direction of motion is kept.
      expect(isOutward(x, sol.v, hole)).toBe(isOutward(x, v, hole));
    }
    expect(solved).toBeGreaterThan(40);
  });

  it('an equatorial orbit stays equatorial', () => {
    const hole = kerrHole(1, 0.9);
    const { pos, vel } = circularOrbitState(10, hole, 1, 0);
    const c = constantsOf(pos, vel, hole)!;
    const sol = velocityFor(pos, vel, hole, { energy: c.energy + 0.005, lz: c.lz, carter: 0 })!;
    expect(sol).not.toBeNull();
    expect(Math.abs(sol.v[2])).toBeLessThan(1e-12);
    expect(sol.constants.energy).toBeCloseTo(c.energy + 0.005, 11);
  });

  it('a planet: holds E - 1 of about 1e-8 to a part in 1e5', () => {
    const hole = kerrHole(1, 0);
    const r = 4e7;
    const vc = Math.sqrt(1 / r);
    const x: Vec3 = [r, 0, 0];
    const v: Vec3 = [0, vc, 0];
    const c = constantsOf(x, v, hole)!;
    const target = { energy: 1 + (c.energy - 1) * 0.9, lz: c.lz, carter: 0 };
    const sol = velocityFor(x, v, hole, target)!;
    expect(sol).not.toBeNull();
    expect(Math.abs((sol.constants.energy - 1) / (target.energy - 1) - 1)).toBeLessThan(1e-5);
  });
});
