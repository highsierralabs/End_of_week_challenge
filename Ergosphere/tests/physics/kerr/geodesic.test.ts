// Geodesics from Hamilton's equations: the circular photon orbit, light bending far from the
// hole, the constants of motion along integrated paths, and the superposition of several holes.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import {
  carterConstant,
  constantsOfMotion,
  createGeodesicStepper,
  geodesicRhs,
  geodesicRhsHoles,
  hamiltonian,
  hamiltonianHoles,
  horizonRadius,
  kerrHole,
  ksRadius,
  ownFrame,
  photonMomentum,
  photonOrbitImpact,
  photonOrbitRadius,
  photonShell,
  radialPotential,
  sliceObserver,
  weakDeflection,
  type KerrHole,
} from '../../../src/physics/kerr/index';
import { follow, sceneHole, tangentialPhoton } from './helpers';

/** Largest |r - r0| while a photon started on the circle of radius r0 completes `turns` turns. */
function wander(hole: KerrHole, sense: 1 | -1, turns: number, rtol: number): number {
  const r0 = photonOrbitRadius(hole, sense);
  const { x, p } = tangentialPhoton(r0, hole, sense);
  const geo = createGeodesicStepper([ownFrame(hole)], x, p, 0.01 * hole.mass, hole.mass, { rtol });
  let phi = Math.atan2(x[1], x[0]);
  let swept = 0;
  let worst = 0;
  for (let i = 0; i < 200_000 && Math.abs(swept) < 2 * Math.PI * turns; i++) {
    if (!geo.ode.step()) break;
    const xs = geo.position();
    let d = Math.atan2(xs[1], xs[0]) - phi;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    swept += d;
    phi += d;
    if (phi > Math.PI) phi -= 2 * Math.PI;
    if (phi < -Math.PI) phi += 2 * Math.PI;
    worst = Math.max(worst, Math.abs(ksRadius(xs, hole.a) - r0));
    if (worst > 0.5 * hole.mass) break;
  }
  expect(Math.sign(swept)).toBe(sense);
  return worst / hole.mass;
}

describe('the circular photon orbit', () => {
  it('holds a photon launched along it for several turns, better the smaller the step', () => {
    // Radii from Bardeen, Press and Teukolsky 1972, eq 2.18. The orbit is unstable (a deviation
    // grows by about e^(2 pi) per turn without spin), so how long a photon stays is a direct
    // measure of the integrator's error: it must shrink with the tolerance.
    for (const [chi, sense] of [[0, 1], [0.5, 1], [0.9, 1], [0.9, -1], [0.998, -1]] as Array<[number, 1 | -1]>) {
      const hole = kerrHole(1, chi);
      const { x, p } = tangentialPhoton(photonOrbitRadius(hole, sense), hole, sense);
      expect(Math.abs(hamiltonian(x, p, hole))).toBeLessThan(1e-13);
      const c = constantsOfMotion(x, p, hole);
      expect(c.lz / c.energy).toBeCloseTo(photonOrbitImpact(hole, sense), 6);
      const tight = wander(hole, sense, 2, 1e-13);
      const loose = wander(hole, sense, 2, 1e-8);
      expect(tight).toBeLessThan(1e-4);
      expect(tight).toBeLessThan(loose);
    }
  });

  it('is smaller for light going round with the spin than against it', () => {
    // This fixes which sign of `a` means which sense: with a > 0 the hole turns anticlockwise
    // seen from +z, and the anticlockwise photon orbit is the inner one.
    const hole = kerrHole(1, 0.9);
    expect(photonOrbitRadius(hole, 1)).toBeLessThan(photonOrbitRadius(hole, -1));
    // A photon sent anticlockwise at the inner radius stays. Between the two radii (at 3M,
    // outside the ergosphere) an anticlockwise photon is outside its orbit and gets away,
    // while a clockwise one is inside its own and is lost.
    expect(wander(hole, 1, 1, 1e-12)).toBeLessThan(1e-3);
    const withSpin = tangentialPhoton(3, hole, 1);
    const against = tangentialPhoton(3, hole, -1);
    expect(follow(hole, withSpin.x, withSpin.p).outcome).toBe('escaped');
    expect(follow(hole, against.x, against.p).outcome).toBe('captured');
  });

  it('captures a photon launched just inside it and lets one just outside escape', () => {
    for (const [chi, sense] of [[0, 1], [0.7, 1], [0.7, -1], [0.998, -1]] as Array<[number, 1 | -1]>) {
      const hole = kerrHole(1, chi);
      const r = photonOrbitRadius(hole, sense);
      const inner = tangentialPhoton(r * (1 - 2e-3), hole, sense);
      const outer = tangentialPhoton(r * (1 + 2e-3), hole, sense);
      expect(follow(hole, inner.x, inner.p, { rIn: 1.001 * horizonRadius(hole) }).outcome).toBe('captured');
      expect(follow(hole, outer.x, outer.p).outcome).toBe('escaped');
    }
  });
});

describe('light bending far from the hole', () => {
  /** Total turning of a photon that passes a hole of unit mass with (about) the given impact parameter. */
  function bend(b0: number): { b: number; angle: number } {
    const hole = kerrHole(1, 0);
    const X = 1e7;
    const start: Vec3 = [-X, b0, 0];
    const frame = sliceObserver(start, [sceneHole(1, 0)], { right: [0, 1, 0], up: [0, 0, 1], forward: [1, 0, 0] });
    // The photon that arrives from behind the observer is the one travelling forwards.
    const p = photonMomentum(frame, [0, 0, -1]);
    const c = constantsOfMotion(start, p, hole);
    const d0 = geodesicRhs(start, p, hole).dx;
    const end = follow(hole, start, p, { rOut: 2 * X, affineMax: 10 * X, rtol: 1e-13, h0: 1e3 });
    expect(end.outcome).toBe('escaped');
    const d1 = geodesicRhs(end.x, end.p, hole).dx;
    return { b: Math.abs(c.lz / c.energy), angle: Math.abs(Math.atan2(d1[2], d1[1]) - Math.atan2(d0[2], d0[1])) };
  }

  it('approaches 4M/b at large impact parameter', () => {
    // Keeton and Petters 2005, arXiv:gr-qc/0511019, eq 25: the series starts 4 (M/b), and the
    // next term, (15 pi/4)(M/b)^2, is 0.29 percent of it at b = 1000 M and 0.029 percent at
    // 1e4 M; the one after is (128/3)(M/b)^3.
    const far = bend(1000);
    expect((far.angle * far.b) / 4).toBeCloseTo(1 + (15 * Math.PI) / 16 / far.b + 32 / 3 / (far.b * far.b), 7);
    expect(Math.abs((far.angle * far.b) / 4 - 1)).toBeLessThan(3e-3);
    const farther = bend(1e4);
    expect(Math.abs((farther.angle * farther.b) / 4 - 1)).toBeLessThan(3e-4);
    expect((farther.angle * farther.b) / 4).toBeCloseTo(1 + (15 * Math.PI) / 16 / farther.b + 32 / 3 / (farther.b * farther.b), 8);
  });

  it('is within a third of a milliradian of the third-order formula at 30 M, and matches the series to sixth order', () => {
    // The same eq 25: A3 = 128/3, A4 = 3465 pi/64, A5 = 3584/5, A6 = 255255 pi/256.
    // `weakDeflection` keeps three terms (since Rev 2); at b = 30 M what it leaves out is about
    // 0.21 + 0.03 mrad, 0.17 percent of the 0.148 rad bend. The lens pass takes this shortcut
    // beyond the tier's far limit (20 to 40 M).
    const { b, angle } = bend(30);
    const u = 1 / b;
    const series = 4 * u + ((15 * Math.PI) / 4) * u * u + (128 / 3) * u ** 3 + ((3465 * Math.PI) / 64) * u ** 4 + (3584 / 5) * u ** 5 + ((255255 * Math.PI) / 256) * u ** 6;
    expect(angle).toBeCloseTo(series, 5);
    const error = angle - weakDeflection(b, 1);
    expect(error).toBeGreaterThan(2e-4);
    expect(error).toBeLessThan(3e-4);
    expect(error / angle).toBeLessThan(0.002);
  });
});

describe('constants of motion', () => {
  it('are L^2 - L_z^2 and friends without spin', () => {
    const hole = kerrHole(1, 0);
    const x: Vec3 = [3, -2, 5];
    const p: Vec4 = [-1.1, 0.3, 0.2, -0.4];
    const c = constantsOfMotion(x, p, hole);
    const L: Vec3 = [x[1] * p[3] - x[2] * p[2], x[2] * p[1] - x[0] * p[3], x[0] * p[2] - x[1] * p[1]];
    expect(c.energy).toBe(1.1);
    expect(c.lz).toBeCloseTo(L[2], 14);
    expect(c.carter).toBeCloseTo(L[0] * L[0] + L[1] * L[1], 12);
  });

  it('stay fixed along integrated geodesics, null and timelike, at every spin', () => {
    // Hm, E, L_z and Carter's Q (BPT 1972, eq 2.8) along 1,000 random geodesics, spins from 0
    // to 0.998 of either sign, followed until they fall well inside the horizon, leave, or
    // have gone 300 M. The plan's bound is a drift below 1e-9.
    const rng = createRng(20261204);
    const worst = { hm: 0, lz: 0, carter: 0 };
    let captured = 0;
    let escaped = 0;
    for (let n = 0; n < 1000; n++) {
      const chi = 0.998 * rng.next() * (rng.next() < 0.5 ? -1 : 1);
      const hole = kerrHole(1, chi);
      const r0 = 3 + 27 * rng.next();
      const ct = 2 * rng.next() - 1;
      const st = Math.sqrt(1 - ct * ct);
      const ph = 2 * Math.PI * rng.next();
      const x: Vec3 = [r0 * st * Math.cos(ph), r0 * st * Math.sin(ph), r0 * ct];
      const frame = sliceObserver(x, [sceneHole(1, chi)], { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] });
      const dc = 2 * rng.next() - 1;
      const ds = Math.sqrt(1 - dc * dc);
      const dp = 2 * Math.PI * rng.next();
      const dir: Vec3 = [ds * Math.cos(dp), ds * Math.sin(dp), dc];
      let p: Vec4;
      if (n % 2 === 0) {
        p = photonMomentum(frame, dir);
      } else {
        // A body moving at speed beta along -dir in the slice observer's frame.
        const beta = 0.8 * rng.next();
        const gamma = 1 / Math.sqrt(1 - beta * beta);
        const k = photonMomentum(frame, dir);
        const e0 = frame.lower[0];
        p = [gamma * (e0[0] + beta * (k[0] - e0[0])), gamma * (e0[1] + beta * (k[1] - e0[1])), gamma * (e0[2] + beta * (k[2] - e0[2])), gamma * (e0[3] + beta * (k[3] - e0[3]))];
        expect(hamiltonian(x, p, hole)).toBeCloseTo(-0.5, 12);
      }
      const end = follow(hole, x, p, { rOut: 100, affineMax: 300, maxSteps: 20_000, rtol: 1e-12 });
      if (end.outcome === 'captured') captured++;
      if (end.outcome === 'escaped') escaped++;
      worst.hm = Math.max(worst.hm, end.drift.hm);
      worst.lz = Math.max(worst.lz, end.drift.lz);
      worst.carter = Math.max(worst.carter, end.drift.carter);
    }
    // The sample must really contain both fates, or the test proves less than it says.
    expect(captured).toBeGreaterThan(50);
    expect(escaped).toBeGreaterThan(50);
    expect(worst.hm).toBeLessThan(1e-9);
    expect(worst.lz).toBeLessThan(1e-9);
    expect(worst.carter).toBeLessThan(1e-9);
  });
});

describe('several holes superposed', () => {
  const x: Vec3 = [3.1, -4.2, 2.3];
  const p: Vec4 = [-1, 0.31, -0.52, 0.77];

  it('is exactly the single-hole right-hand side when there is one hole', () => {
    for (const chi of [0, 0.37, 0.998]) {
      const single = geodesicRhs(x, p, kerrHole(1.75, chi));
      const listed = geodesicRhsHoles(x, p, [sceneHole(1.75, chi)]);
      // Bit for bit: not close, equal.
      expect(listed.dx).toEqual(single.dx);
      expect(listed.dp).toEqual(single.dp);
      expect(hamiltonianHoles(x, p, [sceneHole(1.75, chi)])).toBe(hamiltonian(x, p, kerrHole(1.75, chi)));
    }
  });

  it('is flat space when there are none', () => {
    const flat = geodesicRhsHoles(x, p, []);
    expect(flat.dx).toEqual([1, 0.31, -0.52, 0.77]);
    expect(flat.dp).toEqual([0, 0, 0]);
  });

  it('moves and turns with the hole', () => {
    // A hole displaced to `pos` with its spin along +x must give, at a point and momentum
    // carried along by the same shift and rotation, the same derivative rotated.
    const chi = 0.8;
    const own = geodesicRhs(x, p, kerrHole(2, chi));
    // The rotation that takes z to x, x to y and y to z (a cyclic turn) maps the own frame to the scene.
    const turn = (v: readonly number[]): Vec3 => [v[2]!, v[0]!, v[1]!];
    const pos: Vec3 = [10, -20, 5];
    const xs = turn(x);
    const ps = turn([p[1], p[2], p[3]]);
    const moved = geodesicRhsHoles([xs[0] + pos[0], xs[1] + pos[1], xs[2] + pos[2]], [p[0], ps[0], ps[1], ps[2]], [{ mass: 2, chi: [chi, 0, 0], pos, vel: [0, 0, 0] }]);
    // `basisFromAxis` may pick different x and y axes about the spin than this turn does, and
    // the Kerr metric does not care: it is symmetric about the spin axis. So compare the
    // parts that do not depend on that choice: along the spin, and the lengths across it.
    const ownT = turn([own.dx[1], own.dx[2], own.dx[3]]);
    const ownF = turn(own.dp);
    expect(moved.dx[0]).toBeCloseTo(own.dx[0], 13);
    expect(moved.dx[1]).toBeCloseTo(ownT[0], 13);
    expect(Math.hypot(moved.dx[2], moved.dx[3])).toBeCloseTo(Math.hypot(ownT[1], ownT[2]), 13);
    expect(moved.dp[0]).toBeCloseTo(ownF[0], 13);
    expect(Math.hypot(moved.dp[1], moved.dp[2])).toBeCloseTo(Math.hypot(ownF[1], ownF[2]), 13);
  });

  it('adds the holes\' terms', () => {
    // g^{mu nu} = eta - sum 2 H l l (architecture.md section 5.4): the departure from flat
    // space is the sum of each hole's own departure.
    const holes: HoleParams[] = [
      { mass: 1, chi: [0, 0, 0.6], pos: [-6, 0, 0], vel: [0, 0, 0] },
      { mass: 0.5, chi: [0.3, 0.2, -0.1], pos: [7, 1, -2], vel: [0, 0.1, 0] },
      { mass: 2, chi: [0, 0, 0], pos: [0, 30, 0], vel: [0, 0, 0] },
    ];
    const all = geodesicRhsHoles(x, p, holes);
    const flat = geodesicRhsHoles(x, p, []);
    const sum = [0, 0, 0, 0, 0, 0, 0];
    for (const h of holes) {
      const one = geodesicRhsHoles(x, p, [h]);
      for (let i = 0; i < 4; i++) sum[i] = sum[i]! + one.dx[i]! - flat.dx[i]!;
      for (let i = 0; i < 3; i++) sum[4 + i] = sum[4 + i]! + one.dp[i]!;
    }
    for (let i = 0; i < 4; i++) expect(all.dx[i]! - flat.dx[i]!).toBeCloseTo(sum[i]!, 14);
    for (let i = 0; i < 3; i++) expect(all.dp[i]).toBeCloseTo(sum[4 + i]!, 14);
  });
});

describe('Carter\'s constant and the radial potential (Rev 2)', () => {
  it('are those of constantsOfMotion, and R is (Sigma dr/dlambda)^2 along a geodesic', () => {
    // R(r) = [E (r^2 + a^2) - a L]^2 - Delta [mu^2 r^2 + (L - a E)^2 + Q] (Bardeen, Press and
    // Teukolsky 1972, eq 2.9), with Sigma dr/dlambda = +- sqrt(R), Sigma = r^2 + a^2 cos^2(theta)
    // (their eq 2.9 again). dr/dlambda from the Hamiltonian flow, by r's gradient: r is the
    // Kerr-Schild radius, which is Boyer-Lindquist r.
    const rng = createRng(7);
    let worst = 0;
    for (let n = 0; n < 200; n++) {
      const chi = 0.998 * (2 * rng.next() - 1);
      const hole = kerrHole(1, chi);
      const x: Vec3 = [20 * rng.next() - 10, 20 * rng.next() - 10, 20 * rng.next() - 10];
      const p: Vec4 = [-(0.9 + 0.3 * rng.next()), rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5];
      const c = constantsOfMotion(x, p, hole);
      expect(carterConstant(x, p, c.mu2, hole)).toBe(c.carter);
      const r = ksRadius(x, hole.a);
      if (r < 2.5) continue;
      // dr/dlambda = grad r . dx/dlambda, by a central difference of ksRadius.
      const { dx } = geodesicRhs(x, p, hole);
      const h = 1e-6;
      let dr = 0;
      for (let k = 0; k < 3; k++) {
        const xp = [x[0], x[1], x[2]];
        const xm = [x[0], x[1], x[2]];
        xp[k]! += h;
        xm[k]! -= h;
        dr += ((ksRadius(xp as unknown as Vec3, hole.a) - ksRadius(xm as unknown as Vec3, hole.a)) / (2 * h)) * dx[k + 1]!;
      }
      const ct = x[2] / r;
      const sigma = r * r + hole.a * hole.a * ct * ct;
      const R = radialPotential(r, c.energy, c.lz, c.carter, c.mu2, hole);
      const want = (sigma * dr) ** 2;
      worst = Math.max(worst, Math.abs(R - want) / Math.max(want, r ** 4 * c.energy ** 2));
    }
    expect(worst).toBeLessThan(1e-8);
  });

  it('vanishes with its slope on the spherical photon orbits', () => {
    // A ray on the photon shell at radius r has lambda = L/E and eta = Q/E^2 from Gralla and
    // Lupsasca (arXiv:1910.12881, eqs 107 and 109), the double root of R.
    const hole = kerrHole(1, 0.9);
    const lo = photonOrbitRadius(hole, 1);
    const hi = photonOrbitRadius(hole, -1);
    for (const t of [0.1, 0.5, 0.9]) {
      const r = lo + (hi - lo) * t;
      const { lambda, eta } = photonShell(r, hole);
      const R = (s: number): number => radialPotential(s, 1, lambda, eta, 0, hole);
      expect(Math.abs(R(r)) / r ** 4).toBeLessThan(1e-12);
      expect(Math.abs((R(r + 1e-5) - R(r - 1e-5)) / 2e-5) / r ** 3).toBeLessThan(1e-8);
      expect(R(r + 0.5)).toBeGreaterThan(0);
    }
  });
});
