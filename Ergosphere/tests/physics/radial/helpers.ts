// Shared set-up for the radial tests (plan T35): the constants of an equatorial orbit with given
// turning points, found from R(r_p) = R(r_a) = 0, and a geodesic integrated with T02's stepper.
//
// The one thing to know before changing anything: this file is not named *.test.ts, so the
// tests that import it do not register each other's cases (AGENTS.md, T13's gotcha).
import { type Vec3 } from '../../../src/contracts/math';
import { circularOrbit, createStepper, geodesicAccelInto, ksRadius, type KerrHole, type Sense } from '../../../src/physics/kerr/index';
import { radialR, type RadialConstants } from '../../../src/physics/radial/potential';

/**
 * E and L_z (Q given) of the orbit turning at r_p and r_a: Newton on R(r_p) = R(r_a) = 0 from the
 * circular orbit at their mean, in the given sense.
 */
export function constantsForTurningPoints(rp: number, ra: number, hole: KerrHole, sense: Sense, carter = 0): RadialConstants {
  const c0 = circularOrbit(0.5 * (rp + ra), hole, sense);
  let E = c0.energy;
  let L = c0.lz;
  const f = (e: number, l: number): [number, number] => {
    const c = { energy: e, lz: l, carter };
    return [radialR(rp, c, hole) / rp ** 4, radialR(ra, c, hole) / ra ** 4];
  };
  for (let it = 0; it < 100; it++) {
    const [f1, f2] = f(E, L);
    if (Math.abs(f1) + Math.abs(f2) < 1e-30) break;
    const he = 1e-7;
    const hl = 1e-7 * Math.max(1, Math.abs(L));
    const [a1, a2] = f(E + he, L);
    const [b1, b2] = f(E - he, L);
    const [c1, c2] = f(E, L + hl);
    const [d1, d2] = f(E, L - hl);
    const j11 = (a1 - b1) / (2 * he);
    const j21 = (a2 - b2) / (2 * he);
    const j12 = (c1 - d1) / (2 * hl);
    const j22 = (c2 - d2) / (2 * hl);
    const det = j11 * j22 - j12 * j21;
    const dE = (-f1 * j22 + f2 * j12) / det;
    const dL = (-f2 * j11 + f1 * j21) / det;
    E += dE;
    L += dL;
    if (Math.abs(dE) < 1e-17 && Math.abs(dL) < 1e-15 * Math.abs(L)) break;
  }
  return { energy: E, lz: L, carter };
}

/**
 * The constants of the Schwarzschild orbit turning at r_p and r_a in closed form: R(r) = E^2 r^4
 * - (r^2 - 2Mr)(r^2 + L^2) = 0 at both radii is linear in E^2 and L^2. Exact in every digit that
 * matters for a planet, where E - 1 is about 1e-8.
 */
export function schwarzschildConstants(rp: number, ra: number, mass: number): { e21: number; l2: number; energy: number; lz: number } {
  // E^2 rp^4 - Dp L^2 = Dp rp^2 and the same at ra, D = r^2 - 2Mr. Eliminating E^2, the r^4
  // terms cancel by hand (they would cost eight digits at a planet's radius):
  //   L^2 = 2M rp^2 ra^2 / [rp ra (rp + ra) - 2M (rp^2 + rp ra + ra^2)],
  // then E^2 - 1 = (Dp L^2 - 2M rp^3) / rp^4, without forming E^2 near 1.
  const dp = rp * rp - 2 * mass * rp;
  const l2 = (2 * mass * rp * rp * ra * ra) / (rp * ra * (rp + ra) - 2 * mass * (rp * rp + rp * ra + ra * ra));
  const e21 = (dp * l2 - 2 * mass * rp ** 3) / rp ** 4;
  return { e21, l2, energy: Math.sqrt(1 + e21), lz: Math.sqrt(l2) };
}

/** Times at which the integrated geodesic's radius passes a minimum, and its z crosses zero going up. */
export function integrateEvents(x: Vec3, v: Vec3, hole: KerrHole, time: number): { periapses: number[]; upCrossings: number[]; phi: number[] } {
  const acc = new Float64Array(3);
  const stepper = createStepper(6, (y, out) => {
    out[0] = y[3]!; out[1] = y[4]!; out[2] = y[5]!;
    geodesicAccelInto(acc, 0, y[0]!, y[1]!, y[2]!, y[3]!, y[4]!, y[5]!, hole.mass, hole.a);
    out[3] = acc[0]!; out[4] = acc[1]!; out[5] = acc[2]!;
  }, { rtol: 1e-12, atol: 1e-14, hMax: time / 20000 });
  stepper.reset([...x, ...v], time / 1e6);
  const periapses: number[] = [];
  const upCrossings: number[] = [];
  const phi: number[] = [];
  const at = new Float64Array(6);
  const rdot = (y: ArrayLike<number>): number => {
    const r = ksRadius([y[0]!, y[1]!, y[2]!], hole.a);
    return y[0]! * y[3]! + y[1]! * y[4]! + (1 + (hole.a * hole.a) / (r * r)) * y[2]! * y[5]!;
  };
  let prevRdot = rdot(stepper.y);
  let prevZ = stepper.y[2]!;
  while (stepper.s < time) {
    const s0 = stepper.s;
    if (!stepper.step()) break;
    const nowRdot = rdot(stepper.y);
    const nowZ = stepper.y[2]!;
    const find = (g: (y: ArrayLike<number>) => number): number => {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 60; k++) {
        const m = 0.5 * (lo + hi);
        stepper.interpolate(m, at);
        if (g(at) < 0) lo = m;
        else hi = m;
      }
      return s0 + 0.5 * (lo + hi) * stepper.hLast;
    };
    if (prevRdot < 0 && nowRdot >= 0) {
      const t = find(rdot);
      periapses.push(t);
      stepper.interpolate((t - s0) / stepper.hLast, at);
      phi.push(Math.atan2(at[1]!, at[0]!));
    }
    if (prevZ < 0 && nowZ >= 0) upCrossings.push(find((y) => y[2]!));
    prevRdot = nowRdot;
    prevZ = nowZ;
  }
  return { periapses, upCrossings, phi };
}
