// The swarm's sampling (plan T33) against the published distributions it draws from.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3 } from '../../src/contracts/math';
import { elementsFromState, meanFromTrue } from '../../src/physics/orbits/kepler';
import { betaDeviate, eclipticFromEquatorial, sampleSwarm, type SampleBody } from '../../src/swarm/sample';
import { AU_SIM, KM_SIM, MPC_SIM, OMEGA_CEN_HOLE_MASS, SWARM_SPECS, type SwarmSpec } from '../../src/swarm/specs';
import { buildKuiperRake } from '../../src/swarm/scenarios';

const spec = (id: string): SwarmSpec => SWARM_SPECS.find((s) => s.id === id)!;
const sun: SampleBody = { mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] };
const elementsOf = (s: { pos: Float64Array; vel: Float64Array }, k: number, mu: number) => {
  const pos: Vec3 = [s.pos[3 * k]!, s.pos[3 * k + 1]!, s.pos[3 * k + 2]!];
  const vel: Vec3 = [s.vel[3 * k]!, s.vel[3 * k + 1]!, s.vel[3 * k + 2]!];
  const el = elementsFromState(pos, vel, mu);
  return { ...el, a: el.p / (1 - el.e * el.e) };
};

describe('the asteroid belt', () => {
  const s = sampleSwarm(spec('asteroid-belt'), 8192, new Map([['sun', sun]]));
  it('stays inside its edges, out of the gaps and inside the cuts', () => {
    for (let k = 0; k < s.count; k++) {
      const el = elementsOf(s, k, 1);
      const a = el.a / AU_SIM;
      expect(a).toBeGreaterThan(2.06 - 1e-9);
      expect(a).toBeLessThan(3.27 + 1e-9);
      expect(Math.abs(a - 2.5)).toBeGreaterThan(0.03 - 1e-9);
      expect(a * (1 - el.e)).toBeGreaterThan(1.66);
      expect(a * (1 + el.e)).toBeLessThan(4.61);
    }
  });
  it('has the mean eccentricity of the real belt', () => {
    let sum = 0;
    for (let k = 0; k < s.count; k++) sum += elementsOf(s, k, 1).e;
    const mean = sum / s.count;
    console.log(`belt mean e ${mean.toFixed(4)}`);
    // Malhotra and Wang 2017 (MNRAS 465, 4381), section 3.1: mean proper e of the H <= 15 belt 0.135.
    expect(Math.abs(mean - 0.135)).toBeLessThan(0.015);
  });
  it('is the same for the same seed', () => {
    const again = sampleSwarm(spec('asteroid-belt'), 8192, new Map([['sun', sun]]));
    expect(again.pos).toEqual(s.pos);
  });
});

describe('the Kuiper belt', () => {
  const scene = buildKuiperRake();
  const bodies = new Map(scene.bodies.map((b) => [b.id, { mass: b.mass, pos: b.pos, vel: b.vel }]));
  const s = sampleSwarm(spec('kuiper-belt'), 8192, bodies);
  const host = bodies.get('sun')!;
  const neptune = bodies.get('neptune')!;
  const rel = (b: SampleBody): { pos: Vec3; vel: Vec3 } => ({ pos: [b.pos[0] - host.pos[0], b.pos[1] - host.pos[1], b.pos[2] - host.pos[2]], vel: [b.vel[0] - host.vel[0], b.vel[1] - host.vel[1], b.vel[2] - host.vel[2]] });
  const nep = elementsFromState(rel(neptune).pos, rel(neptune).vel, host.mass + neptune.mass);
  const lambdaN = nep.node + nep.argp + meanFromTrue(nep.nu, nep.e);
  it('puts the plutinos at the 3:2 resonance with the resonant angle librating about 180 degrees', () => {
    let n = 0;
    let far = 0;
    for (let k = 0; k < s.count; k++) {
      if (s.population[k] !== 3) continue;
      const el = elementsOf(s, k, host.mass);
      // Gladman et al. 2012 (AJ 144, 23): the 3:2 resonance at 39.4 au.
      expect(el.a / AU_SIM).toBeCloseTo(39.4, 0);
      const varpi = el.node + el.argp;
      const lambda = varpi + meanFromTrue(el.nu, el.e);
      const phi = Math.atan2(Math.sin(3 * lambda - 2 * lambdaN - varpi), Math.cos(3 * lambda - 2 * lambdaN - varpi));
      // Amplitudes up to 130 degrees: phi never within 50 degrees of 0.
      if (Math.abs(phi) < (50 * Math.PI) / 180) far++;
      n++;
    }
    expect(n).toBeGreaterThan(1000);
    expect(far).toBe(0);
  });
  it('keeps the cold classical belt thin (CFEPS sigma 2.6 degrees) and the hot one thick (16 degrees)', () => {
    const rms = (pop: number): number => {
      let sum = 0;
      let n = 0;
      for (let k = 0; k < s.count; k++) if (s.population[k] === pop) { sum += elementsOf(s, k, host.mass).inc ** 2; n++; }
      return Math.sqrt(sum / n) * (180 / Math.PI);
    };
    const hot = rms(0);
    const cold = rms(1);
    console.log(`kuiper rms inclination hot ${hot.toFixed(1)} deg, cold ${cold.toFixed(1)} deg`);
    // For P(i) proportional to sin i exp(-i^2 / 2 sigma^2) the rms i is about sqrt(2) sigma for small sigma.
    expect(cold).toBeGreaterThan(2.6);
    expect(cold).toBeLessThan(5);
    expect(hot).toBeGreaterThan(15);
  });
});

describe("Saturn's rings", () => {
  const saturn: SampleBody = { mass: 2.8588e-4, pos: [0, 0, 0], vel: [0, 0, 0] };
  const s = sampleSwarm(spec('saturn-rings'), 4096, new Map([['saturn', saturn]]));
  it('lies in Saturn\'s equator, on circles, between 74,491 and 136,770 km', () => {
    const pole = eclipticFromEquatorial(40.589, 83.537);
    // The pole is about 28 degrees from the ecliptic's: Saturn's obliquity 26.73 degrees (NSSDC
    // fact sheet) and its orbit's inclination of about 2.5 degrees, in some combination.
    const tilt = (Math.acos(pole[2]) * 180) / Math.PI;
    expect(tilt).toBeGreaterThan(24);
    expect(tilt).toBeLessThan(29.5);
    for (let k = 0; k < s.count; k++) {
      const p: Vec3 = [s.pos[3 * k]!, s.pos[3 * k + 1]!, s.pos[3 * k + 2]!];
      const v: Vec3 = [s.vel[3 * k]!, s.vel[3 * k + 1]!, s.vel[3 * k + 2]!];
      const r = Math.hypot(...p);
      expect(r / KM_SIM).toBeGreaterThan(74491 - 1e-6);
      expect(r / KM_SIM).toBeLessThan(136770 + 1e-6);
      expect(Math.abs(p[0] * pole[0] + p[1] * pole[1] + p[2] * pole[2]) / r).toBeLessThan(1e-12);
      expect(Math.hypot(...v) / Math.sqrt(saturn.mass / r)).toBeCloseTo(1, 12);
      // Prograde: angular momentum along the pole.
      const lz = (p[1] * v[2] - p[2] * v[1]) * pole[0] + (p[2] * v[0] - p[0] * v[2]) * pole[1] + (p[0] * v[1] - p[1] * v[0]) * pole[2];
      expect(lz).toBeGreaterThan(0);
    }
  });
});

describe('the cusp round Omega Centauri\'s hole', () => {
  const hole: SampleBody = { mass: OMEGA_CEN_HOLE_MASS, pos: [0, 0, 0], vel: [0, 0, 0] };
  const s = sampleSwarm(spec('omega-cen'), 16384, new Map([['omega-cen-hole', hole]]));
  it('is bound, inside its radii, and in equilibrium: mean v^2 r / M = 3 / (1 + gamma)', () => {
    let sum = 0;
    for (let k = 0; k < s.count; k++) {
      const r = Math.hypot(s.pos[3 * k]!, s.pos[3 * k + 1]!, s.pos[3 * k + 2]!);
      const v2 = s.vel[3 * k]! ** 2 + s.vel[3 * k + 1]! ** 2 + s.vel[3 * k + 2]! ** 2;
      expect(r / MPC_SIM).toBeGreaterThan(2 - 1e-9);
      expect(r / MPC_SIM).toBeLessThan(50 + 1e-9);
      expect(0.5 * v2 - hole.mass / r).toBeLessThan(0);
      sum += (v2 * r) / hole.mass;
    }
    const mean = sum / s.count;
    console.log(`cusp mean v^2 r / M ${mean.toFixed(4)} (expected ${(3 / 2.75).toFixed(4)})`);
    // The Jeans equation for an isotropic r^-gamma cusp in a point mass's potential gives
    // sigma_r^2 = M / ((1 + gamma) r) (Binney and Tremaine 2008, section 4.8, the spherical Jeans
    // equation, solved here for a power law): mean v^2 = 3 M / ((1 + gamma) r).
    expect(mean / (3 / 2.75)).toBeCloseTo(1, 1);
  });
  it('draws Beta deviates with the right mean', () => {
    const rng = createRng(7);
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += betaDeviate(rng, 1.5, 1.25);
    // The mean of Beta(a, b) is a / (a + b).
    expect(sum / 20000).toBeCloseTo(1.5 / 2.75, 2);
  });
});
