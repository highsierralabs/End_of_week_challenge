// The fluid reference, term by term: the kernel and its softened gravity against their own
// definitions, the density sum on a lattice, and the forces against the conservation laws and
// against the energies they are derived from.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import {
  GAMMA,
  SPH_C_COURANT,
  SPH_C_FORCE,
  SPH_ETA,
  createSphState,
  referenceStep,
  smoothingLengthStep,
  sphAccelerations,
  sphDensity,
  sphEnergy,
  sphEquationOfState,
  sphGravDh,
  sphGravForce,
  sphGravPotential,
  sphGravity,
  sphKernel,
  sphKernelDeriv,
  sphKernelDh,
  sphMassRadius,
  sphMoments,
  sphPressureForce,
  sphTimeStep,
  sphVelocityGradients,
  sphViscosity,
  type SphState,
} from '../../../src/physics/tidal/index';

/** Simpson's rule on [a, b] with an even number of intervals. */
function simpson(f: (x: number) => number, a: number, b: number, n = 200): number {
  const h = (b - a) / n;
  let sum = f(a) + f(b);
  for (let i = 1; i < n; i++) sum += (i % 2 === 1 ? 4 : 2) * f(a + i * h);
  return (sum * h) / 3;
}

/** A blob of particles with random places, velocities, masses and heat: nothing about it is symmetric. */
function blob(count: number, seed: number): SphState {
  const rng = createRng(seed);
  const pos = new Float64Array(3 * count);
  const vel = new Float64Array(3 * count);
  const mass = new Float64Array(count);
  const u = new Float64Array(count);
  const h = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    // More crowded towards the middle.
    const r = Math.pow(rng.next(), 0.6);
    const cz = 2 * rng.next() - 1;
    const sz = Math.sqrt(1 - cz * cz);
    const az = 2 * Math.PI * rng.next();
    pos.set([r * sz * Math.cos(az), r * sz * Math.sin(az), r * cz], 3 * i);
    vel.set([rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5], 3 * i);
    mass[i] = (0.5 + rng.next()) / count;
    u[i] = 0.3 + rng.next();
    h[i] = 0.3;
  }
  return createSphState({ count, pos, vel, mass, u, h });
}

/** A cubic lattice of side `cells` particles at unit spacing, centred on the origin, at rest. */
function lattice(cells: number, velocity: (x: number, y: number, z: number) => [number, number, number] = () => [0, 0, 0]): SphState {
  const count = cells ** 3;
  const pos = new Float64Array(3 * count);
  const vel = new Float64Array(3 * count);
  const half = (cells - 1) / 2;
  let i = 0;
  for (let a = 0; a < cells; a++) for (let b = 0; b < cells; b++) for (let c = 0; c < cells; c++) {
    pos.set([a - half, b - half, c - half], 3 * i);
    vel.set(velocity(a - half, b - half, c - half), 3 * i);
    i++;
  }
  return createSphState({ count, pos, vel, mass: new Float64Array(count).fill(1), u: new Float64Array(count).fill(1), h: new Float64Array(count).fill(SPH_ETA) });
}

describe('the cubic-spline kernel', () => {
  it('integrates to one', () => {
    // Price 2012 (arXiv:1012.1885), eq. 3. The kernel is a cubic on each of [0, h] and [h, 2h],
    // so Simpson's rule on each piece is exact for the quintic integrand up to rounding.
    for (const h of [0.03, 1, 7.5]) {
      const f = (r: number): number => 4 * Math.PI * r * r * sphKernel(r, h);
      expect(simpson(f, 0, h) + simpson(f, h, 2 * h)).toBeCloseTo(1, 9);
    }
  });

  it('has the values of the published form', () => {
    // Price 2012, eq. 6 with sigma = 1 / pi: w(0) = 1 / pi, w(1) = 1 / (4 pi), w(2) = 0.
    expect(sphKernel(0, 1)).toBeCloseTo(1 / Math.PI, 15);
    expect(sphKernel(1, 1)).toBeCloseTo(0.25 / Math.PI, 15);
    expect(sphKernel(2, 1)).toBe(0);
    expect(sphKernel(2.5, 1)).toBe(0);
    expect(sphKernel(0.5, 1)).toBeCloseTo((1 - 1.5 * 0.25 + 0.75 * 0.125) / Math.PI, 15);
    // W scales as 1 / h^3 at fixed r / h.
    expect(sphKernel(1.5, 3) * 27).toBeCloseTo(sphKernel(0.5, 1), 15);
    expect(sphKernel(1, 0)).toBe(0);
    expect(sphKernel(1, Number.NaN)).toBe(0);
  });

  it('has derivatives that are the derivatives', () => {
    for (const h of [0.2, 1.3]) {
      for (const q of [0.05, 0.4, 0.99, 1.01, 1.6, 1.95]) {
        const r = q * h;
        const e = 1e-6 * h;
        expect(sphKernelDeriv(r, h)).toBeCloseTo((sphKernel(r + e, h) - sphKernel(r - e, h)) / (2 * e), 6);
        expect(sphKernelDh(r, h)).toBeCloseTo((sphKernel(r, h + e) - sphKernel(r, h - e)) / (2 * e), 6);
        expect(sphKernelDeriv(r, h)).toBeLessThanOrEqual(0);
      }
    }
    expect(sphKernelDeriv(0, 1)).toBeCloseTo(0, 15);
    expect(sphKernelDeriv(2, 1)).toBeCloseTo(0, 15);
    expect(sphKernelDh(0, 1)).toBeCloseTo(-3 / Math.PI, 15);
    // The gradient with respect to a is minus the gradient with respect to b: the function
    // depends on the distance alone, so swapping the pair changes only the unit vector.
    expect(sphKernelDeriv(-0.7, 1)).toBe(sphKernelDeriv(0.7, 1));
  });
});

describe('gravity softened with the kernel', () => {
  it('is the mass of the kernel inside r over r^2', () => {
    // Price and Monaghan 2007 (arXiv:astro-ph/0610872), eq. 12: phi' = (4 pi / r^2) int_0^r W r'^2 dr'.
    for (const h of [0.5, 2]) {
      for (const q of [0.3, 0.8, 1, 1.4, 1.9, 2, 3]) {
        const r = q * h;
        const f = (x: number): number => 4 * Math.PI * x * x * sphKernel(x, h);
        const inside = simpson(f, 0, Math.min(r, h)) + (r > h ? simpson(f, h, Math.min(r, 2 * h)) : 0);
        expect(sphGravForce(r, h) * r * r).toBeCloseTo(inside, 9);
      }
    }
  });

  it('is Newton\'s law beyond the kernel, joins it smoothly and is finite at the centre', () => {
    expect(sphGravForce(2, 1)).toBeCloseTo(0.25, 14);
    expect(sphGravForce(5, 1)).toBe(1 / 25);
    expect(sphGravPotential(5, 1)).toBe(-1 / 5);
    expect(sphGravPotential(2 - 1e-9, 1)).toBeCloseTo(-0.5, 8);
    expect(sphGravForce(1 - 1e-9, 1)).toBeCloseTo(sphGravForce(1 + 1e-9, 1), 8);
    expect(sphGravPotential(1 - 1e-9, 1)).toBeCloseTo(sphGravPotential(1 + 1e-9, 1), 8);
    // Price and Monaghan 2007, eq. A2 at q = 0: -7 / (5 h).
    expect(sphGravPotential(0, 2)).toBeCloseTo(-0.7, 15);
    expect(sphGravForce(0, 2)).toBe(0);
    expect(sphGravDh(0, 2)).toBeCloseTo(1.4 / 4, 15);
    expect(sphGravDh(4, 2)).toBe(0);
    // A point mass when there is no smoothing length.
    expect(sphGravForce(3, 0)).toBeCloseTo(1 / 9, 15);
    expect(sphGravForce(0, 0)).toBe(0);
    expect(sphGravPotential(0, 0)).toBe(0);
  });

  it('has a force and an h-derivative that are the derivatives of the potential', () => {
    for (const h of [0.4, 1.7]) {
      for (const q of [0.1, 0.6, 0.99, 1.01, 1.5, 1.97, 2.6]) {
        const r = q * h;
        const e = 1e-6 * h;
        expect(sphGravForce(r, h)).toBeCloseTo((sphGravPotential(r + e, h) - sphGravPotential(r - e, h)) / (2 * e), 6);
        expect(sphGravDh(r, h)).toBeCloseTo((sphGravPotential(r, h + e) - sphGravPotential(r, h - e)) / (2 * e), 6);
      }
    }
  });
});

describe('the density sum', () => {
  it('finds the density of a lattice and the smoothing length that goes with it', () => {
    const state = lattice(9);
    sphDensity(state);
    // The middle particle of a 9 x 9 x 9 cubic lattice of unit masses at unit spacing: its
    // kernel (radius 2.4) lies wholly inside, and the density is 1.
    const mid = (state.count - 1) / 2;
    expect(state.rho[mid]).toBeGreaterThan(0.99);
    expect(state.rho[mid]).toBeLessThan(1.01);
    // h = eta (m / rho)^(1/3) holds to the tolerance of the iteration (Price 2012, eq. 10).
    for (const a of [mid, 0, 40, 500]) expect(state.h[a]! / (SPH_ETA * Math.cbrt(state.mass[a]! / state.rho[a]!))).toBeCloseTo(1, 8);
    // In uniform surroundings the grad-h factor is 1 and a corner particle sees less gas.
    expect(state.omega[mid]).toBeCloseTo(1, 1);
    expect(state.rho[0]!).toBeLessThan(0.6);
    expect(state.h[0]!).toBeGreaterThan(state.h[mid]!);
    // zeta is negative where particles have neighbours (Price and Monaghan 2007, after eq. 27).
    expect(state.zeta[mid]!).toBeLessThan(0);
  });

  it('keeps the smoothing length it is given when told not to iterate', () => {
    const state = lattice(5);
    sphDensity(state, { hIterations: 0 });
    expect(Array.from(state.h).every((h) => h === SPH_ETA)).toBe(true);
    expect(state.rho[62]).toBeGreaterThan(0.95);
  });

  it('steps the smoothing length towards the root', () => {
    // A particle alone: the sum is its own kernel, m / (pi h^3), below m (eta / h)^3 for any h,
    // so the length grows, by at most the factor 2 of the safeguard.
    const alone = smoothingLengthStep(1, 1, sphKernel(0, 1), sphKernelDh(0, 1));
    expect(alone).toBeGreaterThan(1);
    expect(alone).toBeLessThanOrEqual(2);
    // At the root (sum equal to m (eta / h)^3) it stays.
    expect(smoothingLengthStep(1.2, 1, 1, 0)).toBeCloseTo(1.2, 12);
    // Too dense for its length: the length shrinks, never below half.
    expect(smoothingLengthStep(1.2, 1, 1e6, 0)).toBe(0.6);
    expect(smoothingLengthStep(0, 1, 1, 0)).toBe(0);
  });
});

describe('the forces', () => {
  it('conserve linear and angular momentum to rounding', () => {
    const state = blob(300, 11);
    sphAccelerations(state);
    const total = [0, 0, 0];
    const torque = [0, 0, 0];
    let size = 0;
    for (let a = 0; a < state.count; a++) {
      const m = state.mass[a]!;
      const [x, y, z] = [state.pos[3 * a]!, state.pos[3 * a + 1]!, state.pos[3 * a + 2]!];
      const [fx, fy, fz] = [m * state.acc[3 * a]!, m * state.acc[3 * a + 1]!, m * state.acc[3 * a + 2]!];
      total[0] = total[0]! + fx;
      total[1] = total[1]! + fy;
      total[2] = total[2]! + fz;
      torque[0] = torque[0]! + y * fz - z * fy;
      torque[1] = torque[1]! + z * fx - x * fz;
      torque[2] = torque[2]! + x * fy - y * fx;
      size += Math.hypot(fx, fy, fz);
    }
    expect(size).toBeGreaterThan(0.1);
    expect(Math.hypot(total[0]!, total[1]!, total[2]!) / size).toBeLessThan(1e-13);
    expect(Math.hypot(torque[0]!, torque[1]!, torque[2]!) / size).toBeLessThan(1e-13);
  });

  it('give to the heat exactly what pressure and viscosity take from the motion', () => {
    // Price 2012, eq. 38: with the energy equation of eq. 45 the sum of m (v . dv/dt + du/dt)
    // over all particles vanishes identically; the same holds for the viscosity and its heating.
    const state = blob(300, 5);
    sphAccelerations(state, { selfGravity: false });
    let rate = 0;
    let size = 0;
    for (let a = 0; a < state.count; a++) {
      const work = state.mass[a]! * (state.vel[3 * a]! * state.acc[3 * a]! + state.vel[3 * a + 1]! * state.acc[3 * a + 1]! + state.vel[3 * a + 2]! * state.acc[3 * a + 2]!);
      rate += work + state.mass[a]! * state.dudt[a]!;
      size += Math.abs(work);
    }
    expect(size).toBeGreaterThan(0.01);
    expect(Math.abs(rate) / size).toBeLessThan(1e-12);
  });

  it('are minus the gradient of the energy: pressure', () => {
    // The pressure force is derived from the thermal energy at constant entropy (Price 2012,
    // eqs. 22 to 30): m_a dv_a/dt = -d/dx_a sum_b m_b u_b(rho_b), with u = K rho^(gamma - 1) /
    // (gamma - 1) and every rho_b, with its smoothing length, a function of the positions.
    // The smoothing lengths are iterated far past the default tolerance here: the difference
    // of two energies divided by a small displacement magnifies any slack in them.
    const tight = { hTolerance: 1e-14, hIterations: 60 };
    const state = blob(120, 3);
    sphDensity(state, tight);
    sphEquationOfState(state);
    const entropy = Array.from({ length: state.count }, (_, b) => (state.u[b]! * (GAMMA - 1)) / Math.pow(state.rho[b]!, GAMMA - 1));
    state.acc.fill(0);
    state.dudt.fill(0);
    sphPressureForce(state);
    const force = Float64Array.from(state.acc);
    const thermal = (): number => {
      sphDensity(state, tight);
      let e = 0;
      for (let b = 0; b < state.count; b++) e += (state.mass[b]! * entropy[b]! * Math.pow(state.rho[b]!, GAMMA - 1)) / (GAMMA - 1);
      return e;
    };
    for (const [a, axis] of [[7, 0], [50, 1], [99, 2]] as const) {
      const at = 3 * a + axis;
      const x = state.pos[at]!;
      const e = 1e-4;
      state.pos[at] = x + e;
      const up = thermal();
      state.pos[at] = x - e;
      const down = thermal();
      state.pos[at] = x;
      const want = -(up - down) / (2 * e) / state.mass[a]!;
      expect(force[at]! / want).toBeCloseTo(1, 5);
    }
  });

  it('are minus the gradient of the energy: gravity with adaptive softening', () => {
    // Price and Monaghan 2007, eqs. 17 to 27: the potential energy depends on the positions
    // directly and through every smoothing length; the zeta term is the second dependence.
    const tight = { hTolerance: 1e-14, hIterations: 60 };
    const state = blob(120, 9);
    sphDensity(state, tight);
    state.acc.fill(0);
    sphGravity(state);
    const force = Float64Array.from(state.acc);
    const potential = (): number => {
      sphDensity(state, tight);
      state.acc.fill(0);
      return sphGravity(state);
    };
    for (const [a, axis] of [[3, 0], [64, 1], [110, 2]] as const) {
      const at = 3 * a + axis;
      const x = state.pos[at]!;
      const e = 2e-5;
      state.pos[at] = x + e;
      const up = potential();
      state.pos[at] = x - e;
      const down = potential();
      state.pos[at] = x;
      const want = -(up - down) / (2 * e) / state.mass[a]!;
      expect(force[at]! / want).toBeCloseTo(1, 5);
    }
  });

  it('pull two distant particles together by Newton\'s law', () => {
    const state = createSphState({ count: 2, pos: [0, 0, 0, 10, 0, 0], vel: [0, 0, 0, 0, 0, 0], mass: [3, 5], u: [1, 1], h: [0.5, 0.5] });
    sphDensity(state, { hIterations: 0 });
    state.acc.fill(0);
    const energy = sphGravity(state);
    expect(state.acc[0]).toBeCloseTo(5 / 100, 14);
    expect(state.acc[3]).toBeCloseTo(-3 / 100, 14);
    // -G m1 m2 / r plus the two self-energies -(7 / (5 h)) m^2 / 2.
    expect(energy).toBeCloseTo(-15 / 10 - 0.5 * (9 + 25) * (1.4 / 0.5), 12);
  });
});

describe('the artificial viscosity', () => {
  const pair = (speed: number): SphState =>
    createSphState({ count: 2, pos: [-0.3, 0, 0, 0.3, 0, 0], vel: [speed, 0, 0, -speed, 0, 0], mass: [1, 1], u: [1, 1], h: [0.5, 0.5] });

  it('pushes approaching particles apart, heats them and leaves receding ones alone', () => {
    const closing = pair(0.4);
    sphDensity(closing, { hIterations: 0 });
    sphEquationOfState(closing);
    sphVelocityGradients(closing);
    closing.acc.fill(0);
    closing.dudt.fill(0);
    sphViscosity(closing);
    expect(closing.acc[0]!).toBeLessThan(0);
    expect(closing.acc[3]).toBeCloseTo(-closing.acc[0]!, 15);
    expect(closing.dudt[0]!).toBeGreaterThan(0);
    // The heat gained is the kinetic energy lost: sum of m (v . a + du/dt) = 0.
    expect(2 * 0.4 * closing.acc[0]! + closing.dudt[0]! + closing.dudt[1]!).toBeCloseTo(0, 14);
    // The value, from Price 2012 eq. 98 by hand: r = 0.6, h = 0.5, v.r = -0.48,
    // mu = 0.5 x (-0.48) / (0.36 + 0.01 x 0.25) = -0.66207, c = sqrt(10/9), rho = W(0) + W(0.6).
    const rho = sphKernel(0, 0.5) + sphKernel(0.6, 0.5);
    const mu = (0.5 * -0.48) / (0.36 + 0.0025);
    const pi = (-Math.sqrt(10 / 9) * mu + 2 * mu * mu) / rho;
    expect(closing.acc[0]).toBeCloseTo(pi * sphKernelDeriv(0.6, 0.5), 12);

    const parting = pair(-0.4);
    sphAccelerations(parting, { selfGravity: false, hIterations: 0 });
    const quiet = pair(-0.4);
    sphAccelerations(quiet, { selfGravity: false, hIterations: 0, alpha: 0, beta: 0 });
    expect(Array.from(parting.acc)).toEqual(Array.from(quiet.acc));
  });

  it('with shock heating radiated (Rev 2, efficient cooling) still pushes the pair apart but heats it only by p dV', () => {
    // Bonnerot, Rossi, Lodato and Price (2016, arXiv:1501.04635, section 2): in the efficient
    // cooling limit "every increase of thermal energy is instantaneously radiated away". Here the
    // viscosity's heating is dropped; its force, and the reversible heating, are not.
    const cooled = pair(0.4);
    sphAccelerations(cooled, { selfGravity: false, hIterations: 0, shockHeating: 0 });
    const adiabatic = pair(0.4);
    sphAccelerations(adiabatic, { selfGravity: false, hIterations: 0 });
    const inviscid = pair(0.4);
    sphAccelerations(inviscid, { selfGravity: false, hIterations: 0, alpha: 0, beta: 0 });
    expect(Array.from(cooled.acc)).toEqual(Array.from(adiabatic.acc));
    expect(cooled.dudt[0]).toBeCloseTo(inviscid.dudt[0]!, 14);
    expect(adiabatic.dudt[0]!).toBeGreaterThan(cooled.dudt[0]!);
    // Energy: conserved by the adiabatic pair, lost (radiated) by the cooled one.
    const rate = (s: SphState): number => s.mass[0]! * (s.vel[0]! * s.acc[0]! + s.dudt[0]!) + s.mass[1]! * (s.vel[3]! * s.acc[3]! + s.dudt[1]!);
    expect(rate(adiabatic)).toBeCloseTo(0, 12);
    expect(rate(cooled)).toBeLessThan(0);
    // Half kept is half the shock heating.
    const half = pair(0.4);
    sphAccelerations(half, { selfGravity: false, hIterations: 0, shockHeating: 0.5 });
    expect(half.dudt[0]! - inviscid.dudt[0]!).toBeCloseTo(0.5 * (adiabatic.dudt[0]! - inviscid.dudt[0]!), 14);
  });

  it('is switched off by the Balsara factor in a pure rotation and left on in a compression', () => {
    // Springel 2005 (arXiv:astro-ph/0505010), eq. 17: f = |div v| / (|div v| + |curl v|).
    const spin = lattice(7, (x, y) => [-0.2 * y, 0.2 * x, 0]);
    sphDensity(spin);
    sphEquationOfState(spin);
    sphVelocityGradients(spin);
    const mid = (spin.count - 1) / 2;
    // Rigid rotation at angular speed 0.2: no divergence, curl 0.4.
    expect(Math.abs(spin.divv[mid]!)).toBeLessThan(1e-12);
    expect(spin.curlv[mid]).toBeCloseTo(0.4, 2);
    expect(spin.balsara[mid]!).toBeLessThan(1e-10);

    const squeeze = lattice(7, (x, y, z) => [-0.1 * x, -0.1 * y, -0.1 * z]);
    sphDensity(squeeze);
    sphEquationOfState(squeeze);
    sphVelocityGradients(squeeze);
    // Uniform contraction v = -0.1 r: divergence -0.3, no curl.
    expect(squeeze.divv[mid]).toBeCloseTo(-0.3, 2);
    expect(squeeze.curlv[mid]!).toBeLessThan(1e-12);
    expect(squeeze.balsara[mid]).toBeCloseTo(1, 10);
    // At rest both vanish and the factor is 1, not 0/0.
    const still = lattice(3);
    sphAccelerations(still);
    expect(Array.from(still.balsara).every((f) => f === 1)).toBe(true);
  });
});

describe('the time step and the step', () => {
  it('obeys the Courant and force conditions', () => {
    // Price et al. 2018 (arXiv:1702.03930), eqs. 72 and 73: 0.3 h / v_sig and 0.25 sqrt(h / |a|).
    const state = lattice(5);
    sphAccelerations(state, { selfGravity: false });
    const step = sphTimeStep(state);
    let courant = Infinity;
    let force = Infinity;
    for (let a = 0; a < state.count; a++) {
      courant = Math.min(courant, (SPH_C_COURANT * state.h[a]!) / state.soundSpeed[a]!);
      const acc = Math.hypot(state.acc[3 * a]!, state.acc[3 * a + 1]!, state.acc[3 * a + 2]!);
      if (acc > 0) force = Math.min(force, SPH_C_FORCE * Math.sqrt(state.h[a]! / acc));
    }
    expect(step.courant).toBeCloseTo(courant, 14);
    expect(step.force).toBeCloseTo(force, 14);
    expect(step.dt).toBe(Math.min(step.courant, step.force));
    // Sound speed sqrt(gamma (gamma - 1) u) = sqrt(10/9) for u = 1.
    expect(state.soundSpeed[0]).toBeCloseTo(Math.sqrt(10 / 9), 14);
    // Approaching neighbours raise the signal speed.
    const closing = lattice(5, (x, y, z) => [-0.5 * x, -0.5 * y, -0.5 * z]);
    sphAccelerations(closing, { selfGravity: false });
    expect(sphTimeStep(closing).courant).toBeLessThan(step.courant);
  });

  it('moves a free particle in a straight line and conserves energy in a small blob', () => {
    const one = createSphState({ count: 1, pos: [0, 0, 0], vel: [1, 2, 3], mass: [1], u: [1], h: [1] });
    referenceStep(one, 0.5);
    expect(Array.from(one.pos)).toEqual([0.5, 1, 1.5]);
    expect(one.time).toBe(0.5);
    referenceStep(one, -1);
    referenceStep(one, Number.NaN);
    expect(one.time).toBe(0.5);

    // A blob far from balance, with shocks. The forces conserve energy exactly, so what drift
    // there is comes from the time integration and must shrink as the square of the step.
    const run = (fraction: number): { drift: number; steps: number; state: SphState; before: ReturnType<typeof sphMoments> } => {
      const state = blob(200, 21);
      for (let i = 0; i < state.vel.length; i++) state.vel[i] = 0.2 * state.vel[i]!;
      sphAccelerations(state);
      const start = sphEnergy(state).total;
      const before = sphMoments(state);
      let steps = 0;
      while (state.time < 0.2) {
        referenceStep(state, Math.min(fraction * sphTimeStep(state).dt, 0.2 - state.time));
        steps++;
      }
      return { drift: Math.abs(sphEnergy(state).total - start) / Math.abs(start), steps, state, before };
    };
    const coarse = run(1);
    const fine = run(0.5);
    expect(coarse.steps).toBeGreaterThan(5);
    expect(coarse.drift).toBeLessThan(1e-2);
    expect(fine.drift).toBeLessThan(coarse.drift / 2.5);
    const { state, before } = coarse;
    const after = sphMoments(state);
    for (let c = 0; c < 3; c++) {
      expect(after.momentum[c]).toBeCloseTo(before.momentum[c]!, 13);
      expect(after.angular[c]).toBeCloseTo(before.angular[c]!, 13);
    }
    expect(after.mass).toBeCloseTo(before.mass, 14);
    expect(Array.from(state.pos).every(Number.isFinite)).toBe(true);
    expect(Array.from(state.u).every((u) => u >= 0)).toBe(true);
    expect(sphMassRadius(state, 0.5)).toBeGreaterThan(0);
    expect(sphMassRadius(state, 0.5)).toBeLessThan(sphMassRadius(state, 0.9));
  });

  it('slows everything when damping is on', () => {
    const state = blob(60, 2);
    sphAccelerations(state);
    const free = Float64Array.from(state.acc);
    sphAccelerations(state, { damping: 2 });
    for (let i = 0; i < free.length; i++) expect(state.acc[i]).toBeCloseTo(free[i]! - 2 * state.vel[i]!, 7);
  });
});
