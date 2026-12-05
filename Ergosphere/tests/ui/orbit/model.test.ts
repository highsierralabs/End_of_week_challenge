// The orbit explorer's view-model (plan T35): which body, the verdict and its words, the
// read-out, the "what if" and the constants Apply asks for.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type BodyKind } from '../../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { circularOrbitState, kerrHole } from '../../../src/physics/kerr/index';
import { constantsOf, twoBodyOf, velocityFor } from '../../../src/physics/radial/state';
import { analyseOrbit, angleText, energyText, plotSummary, readoutRows, subjectIndex, targetConstants, verdictText, type OrbitReady } from '../../../src/ui/orbit/model';

interface Fake { id: string; kind: BodyKind; mass: number; pos: Vec3; vel: Vec3; chi?: Vec3; radius?: number; piloted?: boolean }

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
    meta.push({ id: b.id, kind: b.kind, name: b.id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: b.piloted ?? false, ghost: false });
  });
  return { t: 0, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

const format = (v: number, d: string): string => `${v.toPrecision(4)} ${d}`;

function holeWithProbe(chi: number, r: number, scaleV = 1): SimSnapshot {
  const hole = kerrHole(10, chi);
  const { pos, vel } = circularOrbitState(r * 10, hole, 1, 0.5);
  return snapshotOf([
    { id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, chi] },
    { id: 'ship', kind: 'probe', mass: 0, pos, vel: [vel[0] * scaleV, vel[1] * scaleV, vel[2] * scaleV], piloted: true },
  ]);
}

describe('the subject', () => {
  it('is the selection, else the piloted probe', () => {
    const snap = holeWithProbe(0, 8);
    expect(subjectIndex(snap, null)).toBe(1);
    expect(subjectIndex(snap, 'hole')).toBe(0);
    expect(subjectIndex(snap, 'gone')).toBe(1);
    const lone = analyseOrbit(snap, 0);
    expect(lone.status).toBe('alone');
    // Visitor QA 3: the message says what to do to see an orbit.
    expect(lone.status !== 'ok' && lone.message).toContain('Select another body, or throw one with the Throw tool, to see its orbit.');
    const alone = analyseOrbit(snapshotOf([{ id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0] }]), 0);
    expect(alone.status !== 'ok' && alone.message).toContain('Throw a star or a probe near it with the Throw tool, then select it, to see its orbit.');
    expect(analyseOrbit(snap, -1).status).toBe('none');
  });
});

describe('the verdict in words', () => {
  it('a circular orbit near the innermost stable orbit says so', () => {
    const o = analyseOrbit(holeWithProbe(0, 6.05), 1) as OrbitReady;
    expect(o.status).toBe('ok');
    expect(o.analysis.verdict).toBe('circular');
    expect(o.defaultMode).toBe('veff');
    // Schwarzschild: E of the circular orbit at 6.05 M is (1 - 2/r)/sqrt(1 - 3/r) (Bardeen et al. 1972, eq 2.12 at a = 0).
    const r = 6.05;
    expect(o.live.energy).toBeCloseTo((1 - 2 / r) / Math.sqrt(1 - 3 / r), 10);
    expect(verdictText(o, format)).toMatch(/innermost stable orbit/);
    expect(o.markers.map((m) => m.key)).toEqual(['horizon', 'photonOrbit', 'marginal', 'isco']);
  });

  it('a slowed body plunges and the words name the barrier', () => {
    const o = analyseOrbit(holeWithProbe(0, 5, 0.9), 1) as OrbitReady;
    expect(o.analysis.verdict).toBe('plunging');
    expect(verdictText(o, format)).toMatch(/^Plunging\./);
  });

  it('a "what if" energy below the potential is not possible here, and Apply is asked for the scaled constants', () => {
    const snap = holeWithProbe(0.9, 10);
    const live = analyseOrbit(snap, 1) as OrbitReady;
    const low = analyseOrbit(snap, 1, { energy: live.live.energy - 0.01, lScale: null }) as OrbitReady;
    expect(low.changed).toBe(true);
    expect(low.analysis.verdict).toBe('forbidden');
    expect(verdictText(low, format)).toMatch(/^Not possible here\./);
    const up = analyseOrbit(snap, 1, { energy: live.live.energy + 0.005, lScale: null }) as OrbitReady;
    expect(up.analysis.verdict).toBe('bound');
    expect(up.frequencies).not.toBeNull();
    const t = targetConstants(live.raw, { energy: 0.95, lScale: 1.1 });
    expect(t.energy).toBe(0.95);
    expect(t.lz).toBeCloseTo(live.raw.lz * 1.1, 12);
    expect(t.carter).toBeCloseTo(live.raw.carter * 1.21, 12);
  });

  it('Apply\'s velocity gives the body the "what if" orbit', () => {
    const snap = holeWithProbe(0.9, 10);
    const live = analyseOrbit(snap, 1) as OrbitReady;
    const whatIf = { energy: live.live.energy + 0.005, lScale: 1.02 };
    const tb = twoBodyOf(snap, 1)!;
    const sol = velocityFor(tb.x, tb.v, tb.hole, targetConstants(live.raw, whatIf), 1e-11)!;
    expect(sol).not.toBeNull();
    const after = constantsOf(tb.x, sol.v, tb.hole)!;
    expect(after.energy).toBeCloseTo(whatIf.energy, 10);
    expect(after.lz).toBeCloseTo(live.raw.lz * 1.02, 8);
  });

  it('a planet about a star: the orbit in its own plane, the surface marked, the read-out in full', () => {
    const r = 3e7;
    const v = Math.sqrt(1 / r) * 1.1;
    // Tilted 30 degrees out of the scene's x-y plane: about a star without spin it is still "planar".
    const snap = snapshotOf([
      { id: 'sun', kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], radius: 4.7e5 },
      { id: 'planet', kind: 'planet', mass: 1e-7, pos: [r, 0, 0], vel: [0, v * Math.cos(0.52), v * Math.sin(0.52)] },
    ]);
    const o = analyseOrbit(snap, 1) as OrbitReady;
    expect(o.planar).toBe(true);
    expect(o.live.carter).toBe(0);
    expect(o.analysis.verdict).toBe('bound');
    expect(o.markers.map((m) => m.key)).toEqual(['surface']);
    const rows = readoutRows(o, format).map((row) => row.label);
    expect(rows).toContain('Periapsis advance');
    expect(rows).toContain('Radial epicycle');
    expect(rows).not.toContain('Carter constant, Q');
    expect(plotSummary(o, 'veff', format)).toMatch(/surface/);
  });

  it('a tilted orbit about a spinning hole defaults to the radial function', () => {
    const hole = kerrHole(10, 0.7);
    const { pos, vel } = circularOrbitState(150, hole, 1, 0);
    const snap = snapshotOf([
      { id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.7] },
      { id: 'star', kind: 'star', mass: 1e-3, pos, vel: [vel[0], vel[1] * 0.8, vel[1] * 0.5] },
    ]);
    const o = analyseOrbit(snap, 1) as OrbitReady;
    expect(o.planar).toBe(false);
    expect(o.defaultMode).toBe('radial');
    expect(o.precession!.nodalPerOrbit).toBeGreaterThan(0);
  });
});

describe('number words', () => {
  it('energies near 1 keep their small part', () => {
    expect(energyText(0.9428090416)).toBe('0.94281');
    expect(energyText(1 - 2.31e-5)).toBe('1 - 2.31e-5');
    expect(energyText(1 + 4e-4)).toBe('1 + 4.00e-4');
  });

  it('angles take a unit that suits them', () => {
    expect(angleText(Math.PI / 4)).toBe('45.0 degrees');
    expect(angleText((12.1 / 60) * (Math.PI / 180))).toBe('12.1 arcminutes');
    expect(angleText((0.1035 / 3600) * (Math.PI / 180))).toBe('0.104 arcseconds');
  });
});

describe('final review fixes (Rev 2)', () => {
  it('a body on the circular orbit at 5 M about a hole without spin is unstable circular, with the barrier at its radius (finding 3)', () => {
    const o = analyseOrbit(holeWithProbe(0, 5), 1) as OrbitReady;
    expect(o.analysis.verdict).toBe('unstable');
    // Lengths here are in sim units, the hole is 10 solar masses: 5 M = 50.
    expect(o.analysis.periapsis!).toBeCloseTo(50, 4);
    expect(o.analysis.apoapsis!).toBeCloseTo(50, 4);
    expect(o.analysis.barrier!.r).toBeCloseTo(50, 4);
    const words = verdictText(o, format);
    expect(words).toMatch(/^Unstable circular\./);
    expect(words).not.toMatch(/bottom of the potential well/);
  });

  it('a retrograde orbit has an orbital period, from the size of its negative frequency (finding 4)', () => {
    // A retrograde circular orbit at 10 M about a hole without spin: Omega_phi = -sqrt(M / r^3) =
    // -0.0316228 / M (Bardeen, Press and Teukolsky 1972, eq 2.16 at a = 0), period 2 pi / |Omega| = 198.69 M.
    const hole = kerrHole(10, 0);
    const { pos, vel } = circularOrbitState(100, hole, -1, 0.5);
    const snap = snapshotOf([
      { id: 'hole', kind: 'blackhole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0] },
      { id: 'ship', kind: 'probe', mass: 0, pos, vel: [vel[0], vel[1], vel[2]], piloted: true },
    ]);
    const o = analyseOrbit(snap, 1) as OrbitReady;
    expect(o.sense).toBe(-1);
    expect(o.frequencies!.omegaPhi).toBeLessThan(0);
    const rows = readoutRows(o, (v: number) => String(v));
    const orbital = rows.find((row) => row.label === 'Orbital period')!;
    expect(orbital.value).not.toBe('none');
    // 2 pi sqrt(r^3 / M) with r = 100, M = 10: 1986.9 sim time units, the circular read-out's value.
    expect(Number(orbital.value)).toBeCloseTo(2 * Math.PI * Math.sqrt(100 ** 3 / 10), 0);
    expect(Number(orbital.value)).toBeCloseTo(Number(rows.find((row) => row.label === 'Circular orbit here')!.value), 3);
  });
});
