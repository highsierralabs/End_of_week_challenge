// What the fluid works out from a readback (plan T22): deaths counted once and charged to what
// swallowed them, bound and unbound mass about the hole, the centre of mass, and the
// self-bound core. Hand-made texels with numbers that can be checked by hand.
import { describe, expect, it } from 'vitest';
import { MAX_HOLES } from '../../src/contracts/physics';
import { holeFrame } from '../../src/physics/kerr/index';
import { type FluidField, type FluidHole } from '../../src/sph/external';
import { fluidScale } from '../../src/sph/layout';
import { DEAD_ESCAPED, DEAD_NOT_FINITE, SPH_DEAD_BODY_BASE, SPH_MAX_BODIES } from '../../src/sph/passes.glsl';
import { CORE_MIN_PARTICLES, createPoolSums, createReduceScratch, massRadius, reducePools, type ReduceInput, type ReducePool } from '../../src/sph/reduce';

const scale = fluidScale(1, 1);

function hole(mass: number): FluidHole {
  const frame = holeFrame({ mass, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] });
  return { id: 'hole', pos: [0, 0, 0], vel: [0, 0, 0], mass, spin: 0, rot: frame.rot, massSim: mass };
}

function field(h: FluidHole | null): FluidField {
  const holes = new Array<FluidHole | null>(MAX_HOLES).fill(null);
  holes[0] = h;
  const bodies = new Array(SPH_MAX_BODIES).fill(null);
  bodies[1] = { id: 'planet', pos: [50, 0, 0], vel: [0, 0, 0], radius: 1, mass: 1e-3 };
  return { holes, bodies };
}

/** Texels from rows of [x, y, z, h, vx, vy, vz, u, dt, phi]. */
function texels(rows: number[][]): ReduceInput {
  const pos = new Float32Array(4 * rows.length);
  const vel = new Float32Array(4 * rows.length);
  const aux = new Float32Array(4 * rows.length);
  rows.forEach((r, i) => {
    pos.set(r.slice(0, 4), 4 * i);
    vel.set(r.slice(4, 8), 4 * i);
    aux.set([r[8]!, r[9]!, 0, 0], 4 * i);
  });
  return { pos, vel, aux };
}

describe('a readback of one pool about a hole', () => {
  const M = 1e-3;
  const h = hole(M);
  // Newtonian about the hole (geodesic bit off): e = v^2 / 2 - M / r.
  const pool: ReducePool = { first: 0, count: 6, particleMass: 0.25, particleMassSim: 0.25, holeSlot: 0, geodesicMask: 0 };
  const rows = [
    [100, 0, 0, 1, 0, 0.004, 0, 1e-8, 5, -1e-6], // bound: 8e-6 - 1e-5 < 0
    [-100, 0, 0, 1, 0, -0.004, 0, 1e-8, 3, -1e-6], // bound
    [0, 100, 0, 1, 0.005, 0, 0, 1e-8, 7, -1e-6], // unbound: 1.25e-5 - 1e-5 > 0
    [0, -100, 0, 1, 0, 0, 0, 1e-8, 9, -1e-6], // bound, at rest
    [0, 0, 0.5, -1, 0, 0, -0.5, 0, 0, 0], // swallowed by hole 0
    [400, 0, 0, DEAD_ESCAPED, 0, 0, 0, 0, 0, 0], // gone beyond the far radius
  ];
  const input = texels(rows);
  const scratch = createReduceScratch(8);
  scratch.seenAlive.fill(1);
  const sums = [createPoolSums(MAX_HOLES, SPH_MAX_BODIES)];
  reducePools(input, [pool], field(h), scale, scratch, sums);
  const s = sums[0]!;

  it('splits the live mass by the sign of its orbital energy about the hole', () => {
    expect(s.alive).toBe(4);
    expect(s.massSim).toBe(1);
    expect(s.boundSim).toBe(0.75);
    expect(s.unboundSim).toBe(0.25);
  });
  it('finds the centre of mass and the momentum of the live gas', () => {
    expect(s.com[0]).toBeCloseTo(0, 12);
    expect(s.com[1]).toBeCloseTo(0, 12);
    expect(s.comVel[0]).toBeCloseTo(0.005 / 4, 9);
    expect(s.momentum[0]).toBeCloseTo(0.25 * 0.005, 9);
  });
  it('takes the smallest stable step', () => {
    expect(s.dtMin).toBe(3);
  });
  it('charges a swallowed particle to the hole, with its energy at infinity and its angular momentum', () => {
    const t = s.byHole[0]!;
    expect(t.rest).toBe(0.25);
    // Inside the horizon the state gives no usable geodesic: rest mass and x cross v stand in.
    expect(t.mass).toBeGreaterThan(0);
    expect(t.mass).toBeLessThan(4 * 0.25);
    expect(s.escapedSim).toBe(0.25);
  });
  it('counts each death once, however many readbacks see it', () => {
    reducePools(input, [pool], field(h), scale, scratch, sums);
    expect(s.byHole[0]!.rest).toBe(0);
    expect(s.escapedSim).toBe(0);
    expect(s.alive).toBe(4);
  });
  it('charges a particle that fell onto another body to that body, and one that stopped being finite to the lost mass', () => {
    const other = texels([
      [50, 0.5, 0, -(1 + SPH_DEAD_BODY_BASE + 1), 0.01, 0, 0, 0, 0, 0],
      [1, 1, 1, DEAD_NOT_FINITE, 0, 0, 0, 0, 0, 0],
    ]);
    const sc = createReduceScratch(2);
    sc.seenAlive.fill(1);
    const ss = [createPoolSums(MAX_HOLES, SPH_MAX_BODIES)];
    reducePools(other, [{ ...pool, count: 2 }], field(h), scale, sc, ss);
    expect(ss[0]!.byBody[1]!.rest).toBe(0.25);
    expect(ss[0]!.byBody[1]!.vector[0]).toBeCloseTo(0.25 * 0.01, 9);
    expect(ss[0]!.lostSim).toBe(0.25);
  });
});

describe('gas that crosses the horizon of a spinning hole (Rev 5, review finding 4)', () => {
  // The reviewer's case: a unit hole with chi = 0.99 along z, a particle of 1e-6 at (1.5, 0, 0)
  // (Kerr-Schild Cartesian, inside the ergosphere) moving at (-0.5, 0, 0). Its conserved energy
  // per unit rest mass is E = -p_t = -0.4484314 and L_z = (x cross p)_z = -4.550150: a
  // future-directed timelike state with negative energy (the Penrose process; Bardeen, Press and
  // Teukolsky 1972, section II; Christodoulou 1970). The point-body capture (src/sim/core/absorb.ts,
  // T08 Rev 4) hands the hole exactly dM = E dm and dJ = L dm with their signs; the gas must too.
  const unit = fluidScale(1, 1);
  const frame = holeFrame({ mass: 1, chi: [0, 0, 0.99], pos: [0, 0, 0], vel: [0, 0, 0] });
  const spinning: FluidHole = { id: 'hole', pos: [0, 0, 0], vel: [0, 0, 0], mass: 1, spin: frame.hole.a, rot: frame.rot, massSim: 1 };
  const pool: ReducePool = { first: 0, count: 1, particleMass: 1e-6, particleMassSim: 1e-6, holeSlot: 0, geodesicMask: 1 };

  it('hands the hole the signed energy and the angular momentum, and keeps the rest mass apart', () => {
    const input = texels([[1.5, 0, 0, -1, -0.5, 0, 0, 0, 0, 0]]);
    const scratch = createReduceScratch(1);
    scratch.seenAlive.fill(1);
    const sums = [createPoolSums(MAX_HOLES, SPH_MAX_BODIES)];
    reducePools(input, [pool], field(spinning), unit, scratch, sums);
    const t = sums[0]!.byHole[0]!;
    expect(t.rest).toBe(1e-6);
    expect(t.mass).toBeCloseTo(-4.484314e-7, 12);
    expect(t.vector[2]).toBeCloseTo(-4.550150e-6, 11);
  });

  it('still falls back to the rest mass for a state at or past light speed', () => {
    const input = texels([[1.5, 0, 0, -1, -0.99, 0.5, 0, 0, 0, 0]]);
    const scratch = createReduceScratch(1);
    scratch.seenAlive.fill(1);
    const sums = [createPoolSums(MAX_HOLES, SPH_MAX_BODIES)];
    reducePools(input, [pool], field(spinning), unit, scratch, sums);
    expect(sums[0]!.byHole[0]!.mass).toBe(1e-6);
  });
});

describe('the self-bound core', () => {
  it('is a ball of gas whose kinetic and thermal energy is less than its depth in the potential, and not the gas streaming past', () => {
    const n = 200;
    const rows: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i * 2.399963) % (2 * Math.PI);
      const r = 0.5 * Math.sqrt((i + 0.5) / n);
      // A cold ball at x = 1000, all moving together, deep in its own potential.
      rows.push([1000 + r * Math.cos(a), r * Math.sin(a), 0, 0.1, 0, 0.01, 0, 1e-9, 1, -1e-6]);
    }
    for (let i = 0; i < 100; i++) rows.push([1000 + 5 + i, 0, 0, 0.1, 0, 0.01 + 1e-3, 0, 1e-9, 1, -1e-9]);
    const input = texels(rows);
    const scratch = createReduceScratch(rows.length);
    const sums = [createPoolSums(MAX_HOLES, SPH_MAX_BODIES)];
    const pool: ReducePool = { first: 0, count: rows.length, particleMass: 1 / rows.length, particleMassSim: 1 / rows.length, holeSlot: 0, geodesicMask: 0 };
    reducePools(input, [pool], field(hole(1)), scale, scratch, sums);
    expect(sums[0]!.coreCount).toBe(n);
    expect(sums[0]!.coreCount).toBeGreaterThanOrEqual(CORE_MIN_PARTICLES);
    expect(sums[0]!.coreMassSim).toBeCloseTo(n / rows.length, 12);
    expect(sums[0]!.corePos[0]).toBeCloseTo(1000, 1);
    // Half the ball's particles lie within r / sqrt(2) of its centre (uniform in area).
    expect(massRadius(input, { ...pool, count: n }, [1000, 0, 0], 0.5)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
});
