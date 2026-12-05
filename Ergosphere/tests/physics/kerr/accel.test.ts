// The coordinate-time acceleration of a test body and its clock rate: against the Hamiltonian
// flow, against the circular orbits of Bardeen, Press and Teukolsky (1972), and against the
// textbook fall into a hole with no spin.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3 } from '../../../src/contracts/math';
import {
  circularOrbit,
  circularOrbitState,
  constantsOfMotion,
  createStepper,
  geodesicAccel,
  geodesicAccelInto,
  geodesicRhs,
  kerrHole,
  ksRadius,
  metricAt,
  metricDot,
  isTimelikeVelocity,
  momentumFromVelocity,
  properTimeRate,
  velocityFromMomentum,
  type KerrHole,
} from '../../../src/physics/kerr/index';

/** A body in coordinate time: state (x, v, tau), integrated with `geodesicAccel` and `properTimeRate`. */
function bodyStepper(hole: KerrHole, x: Vec3, v: Vec3, rtol = 1e-12) {
  const acc = new Float64Array(3);
  const ode = createStepper(
    7,
    (y, out) => {
      geodesicAccelInto(acc, 0, y[0]!, y[1]!, y[2]!, y[3]!, y[4]!, y[5]!, hole.mass, hole.a);
      out[0] = y[3]!;
      out[1] = y[4]!;
      out[2] = y[5]!;
      out[3] = acc[0]!;
      out[4] = acc[1]!;
      out[5] = acc[2]!;
      out[6] = properTimeRate([y[0]!, y[1]!, y[2]!], [y[3]!, y[4]!, y[5]!], hole);
    },
    { rtol, atol: rtol * hole.mass },
  );
  ode.reset([x[0], x[1], x[2], v[0], v[1], v[2], 0], 1e-3 * hole.mass);
  return ode;
}

describe('geodesicAccel', () => {
  it('agrees with differentiating the Hamiltonian trajectory', () => {
    const rng = createRng(2024);
    let worst = 0;
    let n = 0;
    while (n < 300) {
      const M = 0.5 + 2 * rng.next();
      const hole = kerrHole(M, 0.998 * (2 * rng.next() - 1));
      const x: Vec3 = [M * (16 * rng.next() - 8), M * (16 * rng.next() - 8), M * (16 * rng.next() - 8)];
      const v: Vec3 = [1.2 * rng.next() - 0.6, 1.2 * rng.next() - 0.6, 1.2 * rng.next() - 0.6];
      // Inside the horizon too, as long as the velocity is one a body can have there.
      if (ksRadius(x, hole.a) < 0.5 * M || properTimeRate(x, v, hole) < 0.05) continue;
      n++;
      const p = momentumFromVelocity(x, v, hole);
      const back = velocityFromMomentum(x, p, hole);
      for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(v[i]!, 11);
      // d/dt of dx/dt along the flow: step the phase-space point a little way both ways.
      const { dx, dp } = geodesicRhs(x, p, hole);
      const eps = 1e-5 * M;
      const at = (s: number): Vec3 =>
        velocityFromMomentum([x[0] + s * dx[1], x[1] + s * dx[2], x[2] + s * dx[3]], [p[0], p[1] + s * dp[0], p[2] + s * dp[1], p[3] + s * dp[2]], hole);
      const vp = at(eps);
      const vm = at(-eps);
      const a = geodesicAccel(x, v, hole);
      const scale = Math.hypot(a[0], a[1], a[2]) + 1e-3 / M;
      for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs((vp[i]! - vm[i]!) / (2 * eps * dx[0]) - a[i]!) / scale);
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('is Newton\'s -M x / r^3 for a slow body far away', () => {
    const hole = kerrHole(3, 0.7);
    const x: Vec3 = [3e6, -4e6, 12e6];
    const r = 13e6;
    const a = geodesicAccel(x, [0, 0, 0], hole);
    for (let i = 0; i < 3; i++) expect(a[i]! / ((-3 * x[i]!) / r ** 3)).toBeCloseTo(1, 5);
  });

  it('holds a body on a circular orbit with the Omega, E and L of Bardeen, Press and Teukolsky', () => {
    // BPT 1972 eqs 2.12, 2.13 and 2.16. A circular orbit needs exactly the centripetal
    // acceleration -Omega^2 x, and its momentum must carry their E and L. This is also what
    // fixes the signs of the +- in those equations and of `a` in the metric.
    for (const chi of [0, 0.5, 0.9, 0.998, -0.7]) {
      for (const sense of [1, -1] as const) {
        const hole = kerrHole(1.3, chi);
        for (const rM of [10, 20, 100]) {
          const r = rM * hole.mass;
          const orbit = circularOrbit(r, hole, sense);
          const { pos, vel } = circularOrbitState(r, hole, sense, 0.7);
          const a = geodesicAccel(pos, vel, hole);
          const w2 = orbit.omega * orbit.omega;
          const scale = w2 * Math.hypot(pos[0], pos[1]);
          expect(Math.abs(a[0] + w2 * pos[0]) / scale).toBeLessThan(1e-11);
          expect(Math.abs(a[1] + w2 * pos[1]) / scale).toBeLessThan(1e-11);
          expect(Math.abs(a[2])).toBe(0);
          const c = constantsOfMotion(pos, momentumFromVelocity(pos, vel, hole), hole);
          expect(c.energy).toBeCloseTo(orbit.energy, 11);
          expect(c.lz / hole.mass).toBeCloseTo(orbit.lz / hole.mass, 10);
          expect(c.carter / (hole.mass * hole.mass)).toBeCloseTo(0, 10);
          expect(c.mu2).toBeCloseTo(1, 11);
          expect(properTimeRate(pos, vel, hole)).toBeCloseTo(1 / orbit.ut, 12);
        }
      }
    }
  });

  it('never returns NaN, at the ring or for a velocity faster than light, except the momentum of an impossible velocity', () => {
    const hole = kerrHole(1, 0.9);
    for (const x of [[0.9, 0, 0], [0, 0, 0], [0, 0, 1e-9], [0.2, 0.2, 0]] as Vec3[]) {
      for (const v of [[0, 0, 0], [0.5, 0.5, 0.5], [3, 0, 0]] as Vec3[]) {
        for (const c of geodesicAccel(x, v, hole)) expect(Number.isFinite(c)).toBe(true);
        expect(Number.isFinite(properTimeRate(x, v, hole))).toBe(true);
        // A velocity outside the light cone has no momentum: four NaNs, by design (Rev 2).
        const ok = isTimelikeVelocity(x, v, hole);
        expect(ok).toBe(properTimeRate(x, v, hole) > 0);
        for (const c of momentumFromVelocity(x, v, hole)) expect(Number.isFinite(c)).toBe(ok);
      }
    }
  });

  it('gives no momentum, rather than a huge one, for a velocity no body can have', () => {
    // The case of the review (Rev 2): a planet at 1.99 M from a unit hole without spin, inside
    // the horizon, moving at (-0.3, 0.9, 0). There 1 - v^2 - 2H(1 + l.v)^2 < 0, and the
    // floored normalisation used to give an energy of about 1e143.
    const hole = kerrHole(1, 0);
    const x: Vec3 = [1.99, 0, 0];
    const v: Vec3 = [-0.3, 0.9, 0];
    expect(isTimelikeVelocity(x, v, hole)).toBe(false);
    for (const c of momentumFromVelocity(x, v, hole)) expect(c).toBeNaN();
    // Just inside the light cone the momentum is finite and future-directed (E > 0 outside the ergosphere).
    const slow: Vec3 = [0, 0.5, 0];
    expect(isTimelikeVelocity([10, 0, 0], slow, hole)).toBe(true);
    expect(-momentumFromVelocity([10, 0, 0], slow, hole)[0]).toBeGreaterThan(0);
    // Light speed exactly: not a body.
    expect(isTimelikeVelocity([1e9, 0, 0], [1, 0, 0], kerrHole(1e-9, 0))).toBe(false);
  });
});

describe('properTimeRate', () => {
  it('is sqrt(1 - 2M/r) at rest and sqrt(1 - 3M/r) on a circular orbit, without spin', () => {
    // Architecture.md section 10; the first is g_tt of Visser 2007 eq 40, the second follows
    // from BPT eq 2.16 with a = 0: v^2 = M/r, so 1 - v^2 - 2M/r = 1 - 3M/r.
    const hole = kerrHole(2, 0);
    for (const rM of [3.5, 6, 10, 1000]) {
      const r = rM * hole.mass;
      expect(properTimeRate([0, r, 0], [0, 0, 0], hole)).toBeCloseTo(Math.sqrt(1 - 2 / rM), 14);
      const { pos, vel } = circularOrbitState(r, hole, 1);
      expect(properTimeRate(pos, vel, hole)).toBeCloseTo(Math.sqrt(1 - 3 / rM), 13);
    }
  });

  it('is 0, not NaN, where no body can be at rest', () => {
    expect(properTimeRate([1.5, 0, 0], [0, 0, 0], kerrHole(1, 0))).toBe(0);
  });
});

describe('falling in', () => {
  it('takes proper time (4/3) M from r = 2M to the centre when dropped from rest far away, without spin', () => {
    // A radial fall with E = 1 has dr/dtau = -sqrt(2M/r) (the "rain" of the Painleve form,
    // Visser 2007 eq 91), so tau(r1 -> r2) = (2/3)(r1^(3/2) - r2^(3/2))/sqrt(2M): 4M/3 from 2M
    // to 0. In Kerr-Schild time, u_t = -1 with g = eta + (2M/r)(dt + dr)^2 gives, with
    // s = sqrt(2M/r), dt/dtau = (1 + s + s^2)/(1 + s), so dr/dt = -s (1 + s)/(1 + s + s^2).
    const hole = kerrHole(1, 0);
    const r0 = 50;
    const s0 = Math.sqrt(2 / r0);
    const ode = bodyStepper(hole, [r0, 0, 0], [(-s0 * (1 + s0)) / (1 + s0 + s0 * s0), 0, 0]);
    const tmp = new Float64Array(7);
    let tauAt2 = Number.NaN;
    let tAt2 = Number.NaN;
    let steps = 0;
    const rStop = 0.05;
    let tauStop = Number.NaN;
    while (steps++ < 100_000 && Number.isNaN(tauStop)) {
      expect(ode.step()).toBe(true);
      for (const [target, set] of [
        [2, (tau: number, t: number) => { tauAt2 = tau; tAt2 = t; }],
        [rStop, (tau: number) => { tauStop = tau; }],
      ] as Array<[number, (tau: number, t: number) => void]>) {
        if (ode.yPrev[0]! > target && ode.y[0]! <= target) {
          let lo = 0;
          let hi = 1;
          for (let i = 0; i < 60; i++) {
            const m = 0.5 * (lo + hi);
            ode.interpolate(m, tmp);
            if (tmp[0]! > target) lo = m;
            else hi = m;
          }
          ode.interpolate(hi, tmp);
          set(tmp[6]!, ode.s - ode.hLast * (1 - hi));
        }
      }
    }
    // The horizon is crossed at a finite coordinate time, smoothly.
    expect(Number.isFinite(tAt2)).toBe(true);
    // dt/dr = -(1 + s + s^2)/(s (1 + s)) integrates in closed form; compare with a quadrature.
    let quad = 0;
    const n = 200_000;
    for (let i = 0; i < n; i++) {
      const r = 2 + ((r0 - 2) * (i + 0.5)) / n;
      const s = Math.sqrt(2 / r);
      quad += ((1 + s + s * s) / (s * (1 + s))) * ((r0 - 2) / n);
    }
    expect(tAt2).toBeCloseTo(quad, 6);
    expect(tauStop - tauAt2).toBeCloseTo((4 / 3) * (1 - Math.pow(rStop / 2, 1.5)), 8);
    // The remaining (2/3) rStop^(3/2)/sqrt(2) to the centre brings the total to 4/3.
    expect(tauStop - tauAt2 + ((2 / 3) * Math.pow(rStop, 1.5)) / Math.SQRT2).toBeCloseTo(4 / 3, 8);
  });

  it('crosses the horizon in finite coordinate time when dropped from rest, keeping its energy', () => {
    const hole = kerrHole(1, 0);
    const r0 = 10;
    const ode = bodyStepper(hole, [0, r0, 0], [0, 0, 0]);
    let steps = 0;
    while (ode.y[1]! > 1 && steps++ < 100_000) expect(ode.step()).toBe(true);
    expect(ode.y[1]!).toBeLessThanOrEqual(1);
    expect(ode.s).toBeLessThan(200);
    const x: Vec3 = [ode.y[0]!, ode.y[1]!, ode.y[2]!];
    const v: Vec3 = [ode.y[3]!, ode.y[4]!, ode.y[5]!];
    // E = sqrt(1 - 2M/r0) for a body released at rest (g_tt u^t).
    expect(constantsOfMotion(x, momentumFromVelocity(x, v, hole), hole).energy).toBeCloseTo(Math.sqrt(1 - 2 / r0), 9);
  });

  it('is dragged round in the hole\'s own sense of rotation', () => {
    // Frame dragging: a body released at rest has no velocity relative to the static observers
    // (the ones who stay at fixed coordinates), and as it falls it passes them moving in the
    // hole's sense of rotation. "Passing a static observer sideways" is u.w with
    // w = psi - [g(psi, xi)/g(xi, xi)] xi: the rotation Killing vector psi made orthogonal to
    // the static observers' direction xi = d_t. That sign does not depend on the coordinates,
    // unlike the rate of the Kerr-Schild azimuth, which also contains the twist of the
    // coordinates themselves. With the spin along +z (a > 0) the sense is anticlockwise seen
    // from +z, which is what makes the prograde photon orbit the smaller one.
    for (const chi of [0.9, -0.9, 0.3]) {
      const hole = kerrHole(1, chi);
      const ode = bodyStepper(hole, [8, 0, 0], [0, 0, 0]);
      const sideways = (): number => {
        const x: Vec3 = [ode.y[0]!, ode.y[1]!, ode.y[2]!];
        const g = metricAt(x, [{ mass: 1, chi: [0, 0, chi], pos: [0, 0, 0], vel: [0, 0, 0] }]);
        const psi = [0, -x[1], x[0], 0];
        const xi = [1, 0, 0, 0];
        const k = metricDot(g, psi, xi) / metricDot(g, xi, xi);
        return metricDot(g, [1, ode.y[3]!, ode.y[4]!, ode.y[5]!], [psi[0]! - k, psi[1]!, psi[2]!, psi[3]!]);
      };
      expect(Math.abs(sideways())).toBeLessThan(1e-12);
      let steps = 0;
      // Down to 3M: outside the ergosphere (2M on the equator), where static observers exist.
      while (ksRadius([ode.y[0]!, ode.y[1]!, ode.y[2]!], hole.a) > 3 && steps++ < 100_000) {
        expect(ode.step()).toBe(true);
        expect(Math.sign(sideways())).toBe(Math.sign(chi));
      }
      // In these coordinates too the body has turned the hole's way by then.
      expect(Math.sign(Math.atan2(ode.y[1]!, ode.y[0]!))).toBe(Math.sign(chi));
      expect(Math.abs(ode.y[2]!)).toBe(0);
    }
  });
});
