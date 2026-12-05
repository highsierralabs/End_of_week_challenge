// How close a star's orbit will take it (plan T22): the Kepler periapsis against the textbook
// orbit, and the geodesic one against the exact turning point of a parabolic Schwarzschild orbit.
import { describe, expect, it } from 'vitest';
import { geodesicPeriapsis, newtonPeriapsis } from '../../../../src/sim/systems/tde/encounter';
import { parabolicApproach } from '../../../../src/sph/orbits';

describe('the Kepler periapsis', () => {
  it('of an ellipse seen at apoapsis is a (1 - e)', () => {
    // r_a = a (1 + e), v_a = sqrt(G M (1 - e) / (a (1 + e))) (any orbital mechanics text, e.g. Murray and Dermott 1999, eq. 2.37).
    const M = 3;
    const a = 10;
    const e = 0.5;
    const va = Math.sqrt((M * (1 - e)) / (a * (1 + e)));
    // Just past apoapsis, already falling in.
    expect(newtonPeriapsis([a * (1 + e), 0, 0], [-1e-12, va, 0], M)).toBeCloseTo(a * (1 - e), 9);
  });
  it('of a parabola is h^2 / (2 M)', () => {
    const M = 2;
    const rp = 7;
    const h = Math.sqrt(2 * M * rp);
    // At r = 4 rp on the incoming leg: v = sqrt(2 M / r), tangential part h / r.
    const r = 4 * rp;
    const v = Math.sqrt((2 * M) / r);
    const vt = h / r;
    const vr = -Math.sqrt(v * v - vt * vt);
    expect(newtonPeriapsis([r, 0, 0], [vr, vt, 0], M)).toBeCloseTo(rp, 9);
  });
  it('of a body moving outward is where it is now', () => {
    expect(newtonPeriapsis([10, 0, 0], [0.1, 0.2, 0], 1)).toBe(10);
  });
});

describe('the geodesic periapsis', () => {
  it('of a parabolic orbit about a hole without spin is the root of 2M r^2 - L^2 r + 2M L^2 = 0', () => {
    // For E = 1 the radial equation (dr/dtau)^2 = E^2 - (1 - 2M/r)(1 + L^2/r^2) (Misner, Thorne and
    // Wheeler 1973, eq. 25.16) vanishes where 2M r^2 - L^2 r + 2M L^2 = 0, so L^2 = 2M r_p^2 / (r_p - 2M).
    // Kerr-Schild and Schwarzschild radii are the same at zero spin.
    const M = 1;
    for (const rp of [12, 20, 60]) {
      const s = parabolicApproach({ mass: M, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, 300, rp)!;
      const L = Math.sqrt((2 * M * rp * rp) / (rp - 2 * M));
      expect(Math.abs(s.angMom / L - 1)).toBeLessThan(2e-4);
      expect(Math.abs(s.periapsis / rp - 1)).toBeLessThan(1e-6);
    }
  });
  it('is zero for an orbit that falls into the horizon', () => {
    expect(geodesicPeriapsis([100, 0, 0], [-0.1, 0, 0], 1, 0)).toBe(0);
    // Below the marginally bound angular momentum 4M a parabolic orbit plunges (Bardeen, Press and Teukolsky 1972).
    const s = parabolicApproach({ mass: 1, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, 300, 0)!;
    expect(geodesicPeriapsis([300, 0, 0], [s.vel[0], s.vel[1], s.vel[2]], 1, 0)).toBe(0);
  });
  it('of an unbound orbit can lie inside the marginally bound radius and still turn round (Rev 2, review finding 4)', () => {
    // The reviewer's case: unit hole, x = 8, v = (-0.6546799153, 0.5769614465, 0). Speed 0.873 c,
    // far above escape at 8 M, so the marginally bound radius (4 M, Bardeen, Press and Teukolsky
    // 1972, which is for orbits with E = 1) does not bound its turning point.
    const rp = geodesicPeriapsis([8, 0, 0], [-0.6546799153, 0.5769614465, 0], 1, 0);
    expect(rp).toBeGreaterThan(3.4);
    expect(rp).toBeLessThan(3.6);
  });
  it('is close to Kepler\'s far from the hole', () => {
    const s = parabolicApproach({ mass: 1, chi: [0, 0, 0.9], pos: [0, 0, 0], vel: [0, 0, 0] }, 2e4, 2000)!;
    const newton = newtonPeriapsis(s.pos, s.vel, 1);
    // The relativistic correction is of order M / r_p = 5e-4.
    expect(Math.abs(newton / s.periapsis - 1)).toBeLessThan(5e-3);
  });
});
