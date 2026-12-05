// The special radii of a Kerr hole, its equatorial circular orbits, the edge of its shadow and
// the weak-field bending angle: closed forms from the literature, each with its equation number.
//
// The one thing to know before changing anything: every radius here is the Boyer-Lindquist r,
// which is also the Kerr-Schild r of field.ts, not a distance in the picture. In the Kerr-Schild
// Cartesian coordinates the rest of the build draws in, the equatorial circle of radius r has
// cylindrical radius sqrt(r^2 + a^2); use `circularOrbitState` for a position. `sense` is the
// direction of the orbit about the hole's +z axis (+1 anticlockwise seen from +z), so an orbit
// is prograde when `sense * a` is positive: the published "direct" formulas are used with
// a -> sense * a.
import { type Vec3 } from '../../contracts/math';
import { type KerrHole } from './field';

/** +1: the orbit turns anticlockwise seen from the hole's +z axis; -1: clockwise. */
export type Sense = 1 | -1;

const clamp1 = (x: number): number => Math.min(1, Math.max(-1, x));

/** Dimensionless spin along +z as the orbit sees it: positive for a prograde orbit. */
function chiFor(hole: KerrHole, sense: Sense): number {
  return hole.mass > 0 ? clamp1((hole.a * sense) / hole.mass) : 0;
}

/** The event horizon, r+ = M + sqrt(M^2 - a^2) (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eq 2.6). */
export function horizonRadius(hole: KerrHole): number {
  return hole.mass + Math.sqrt(Math.max(0, hole.mass * hole.mass - hole.a * hole.a));
}

/**
 * The static limit, the outer edge of the ergosphere, at the polar angle whose cosine is given:
 * M + sqrt(M^2 - a^2 cos^2(theta)) (Bardeen, Press and Teukolsky 1972, eq 2.7).
 */
export function ergosphereRadius(hole: KerrHole, cosTheta: number): number {
  const c = clamp1(cosTheta);
  return hole.mass + Math.sqrt(Math.max(0, hole.mass * hole.mass - hole.a * hole.a * c * c));
}

/**
 * The equatorial circular photon orbit: 2M {1 + cos[(2/3) arccos(-+ a/M)]}, upper sign prograde
 * (Bardeen, Press and Teukolsky 1972, eq 2.18). 3M without spin; M and 4M at a = M.
 */
export function photonOrbitRadius(hole: KerrHole, sense: Sense): number {
  return 2 * hole.mass * (1 + Math.cos((2 / 3) * Math.acos(-chiFor(hole, sense))));
}

/**
 * The marginally bound circular orbit, where a body arriving from rest far away is just caught:
 * 2M -+ a + 2 sqrt(M) sqrt(M -+ a) (Bardeen, Press and Teukolsky 1972, eq 2.19).
 */
export function marginallyBoundRadius(hole: KerrHole, sense: Sense): number {
  const chi = chiFor(hole, sense);
  return hole.mass * (2 - chi + 2 * Math.sqrt(Math.max(0, 1 - chi)));
}

/**
 * The innermost stable circular orbit (Bardeen, Press and Teukolsky 1972, eq 2.21):
 *   r_ms = M {3 + Z2 -+ [(3 - Z1)(3 + Z1 + 2 Z2)]^(1/2)},
 *   Z1 = 1 + (1 - a^2/M^2)^(1/3) [(1 + a/M)^(1/3) + (1 - a/M)^(1/3)],
 *   Z2 = (3 a^2/M^2 + Z1^2)^(1/2),
 * upper sign prograde. 6M without spin; M and 9M at a = M.
 */
export function iscoRadius(hole: KerrHole, sense: Sense): number {
  const chi = chiFor(hole, sense);
  const z1 = 1 + Math.cbrt(1 - chi * chi) * (Math.cbrt(1 + chi) + Math.cbrt(1 - chi));
  const z2 = Math.sqrt(3 * chi * chi + z1 * z1);
  const root = Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
  return hole.mass * (3 + z2 - Math.sign(chi) * root);
}

/** A circular equatorial geodesic at Boyer-Lindquist radius r. */
export interface CircularOrbit {
  /** Coordinate angular velocity dphi/dt about +z, signed. */
  readonly omega: number;
  /** dt/dtau. Infinity at and inside the photon orbit, where no such orbit exists. */
  readonly ut: number;
  /** Energy per unit rest mass. Infinity at and inside the photon orbit. */
  readonly energy: number;
  /** Angular momentum about +z per unit rest mass, signed. Infinite at and inside the photon orbit. */
  readonly lz: number;
}

/**
 * Angular velocity, energy and angular momentum of the circular equatorial orbit at radius `r`
 * (Bardeen, Press and Teukolsky 1972, eqs 2.12, 2.13 and 2.16), upper signs prograde:
 *   E/mu  = (r^(3/2) - 2M r^(1/2) +- a M^(1/2)) / (r^(3/4) (r^(3/2) - 3M r^(1/2) +- 2a M^(1/2))^(1/2))
 *   L/mu  = +- M^(1/2) (r^2 -+ 2a M^(1/2) r^(1/2) + a^2) / (the same denominator)
 *   Omega = +- M^(1/2) / (r^(3/2) +- a M^(1/2))
 * and u^t = 1 / (E - Omega L), an identity of any circular orbit (u = u^t (d_t + Omega d_phi),
 * u.u = -1), which works out to (r^(3/2) +- a M^(1/2)) over the same denominator.
 */
export function circularOrbit(r: number, hole: KerrHole, sense: Sense): CircularOrbit {
  const M = hole.mass;
  const rr = Math.max(r, 0);
  const s = Math.sqrt(rr);
  const m = Math.sqrt(Math.max(M, 0));
  const ae = hole.a * sense;
  const r32 = rr * s;
  const kepler = r32 + ae * m;
  const omega = kepler > 0 ? (sense * m) / kepler : 0;
  const den2 = r32 - 3 * M * s + 2 * ae * m;
  if (!(den2 > 0) || !(kepler > 0)) return { omega, ut: Infinity, energy: Infinity, lz: sense * Infinity };
  const den = Math.sqrt(s * rr) * Math.sqrt(den2);
  return {
    omega,
    ut: kepler / den,
    energy: (r32 - 2 * M * s + ae * m) / den,
    lz: (sense * m * (rr * rr - 2 * ae * m * s + hole.a * hole.a)) / den,
  };
}

/** The angular velocity alone: Omega = +- sqrt(M) / (r^(3/2) +- a sqrt(M)) (the same eq 2.16). */
export function circularOmega(r: number, hole: KerrHole, sense: Sense): number {
  return circularOrbit(r, hole, sense).omega;
}

/**
 * Position and coordinate velocity, in the hole's own Kerr-Schild frame, of a body on the
 * circular equatorial orbit of Boyer-Lindquist radius `r`, at azimuth `phase` radians.
 *
 * Kerr-Schild Cartesian coordinates put that circle at x + i y = (r + i a) e^{i phi}, which has
 * radius sqrt(r^2 + a^2); a circular orbit has dr = 0, so its Kerr-Schild and Boyer-Lindquist
 * times and azimuths advance alike and the angular velocity is the same Omega.
 */
export function circularOrbitState(r: number, hole: KerrHole, sense: Sense, phase = 0): { pos: Vec3; vel: Vec3 } {
  const c = Math.cos(phase);
  const s = Math.sin(phase);
  const x = r * c - hole.a * s;
  const y = r * s + hole.a * c;
  const w = circularOmega(r, hole, sense);
  return { pos: [x, y, 0], vel: [-w * y, w * x, 0] };
}

/**
 * L_z / E of the equatorial circular photon orbit, signed: the impact parameter, measured in
 * the equatorial plane, that separates light that is captured from light that escapes.
 * 3 sqrt(3) M without spin; +2M (prograde) and -7M (retrograde) at a = M, the two edges of the
 * shadow an observer in the equatorial plane sees.
 *
 * It is the ratio of eqs 2.13 and 2.12 of Bardeen, Press and Teukolsky (1972) at the radius of
 * their eq 2.18, where the common denominator cancels. It agrees with the critical curve of
 * Gralla and Lupsasca (arXiv:1910.12881, eq 107), lambda = a + (r/a)[r - 2 Delta/(r - M)], at
 * that radius; the test checks that.
 */
export function photonOrbitImpact(hole: KerrHole, sense: Sense): number {
  const M = hole.mass;
  const r = photonOrbitRadius(hole, sense);
  const s = Math.sqrt(r);
  const m = Math.sqrt(Math.max(M, 0));
  const ae = hole.a * sense;
  const den = r * s - 2 * M * s + ae * m;
  return den > 0 ? (sense * m * (r * r - 2 * ae * m * s + hole.a * hole.a)) / den : 0;
}

/**
 * The conserved quantities lambda = L_z/E and eta = Q/E^2 of the unstable spherical photon orbit
 * at Boyer-Lindquist radius `r`, which are also those of every ray on the edge of the shadow
 * (Gralla and Lupsasca, arXiv:1910.12881, eqs 107 and 109):
 *   lambda = a + (r/a) [r - 2 Delta / (r - M)],   eta = (r^3/a^2) [4 M Delta / (r - M)^2 - r],
 * with Delta = r^2 - 2 M r + a^2. `r` runs between the two equatorial photon orbits. For a
 * hole with no spin the family collapses to r = 3M and this returns lambda = 0, eta = 27 M^2.
 */
export function photonShell(r: number, hole: KerrHole): { lambda: number; eta: number } {
  const M = hole.mass;
  const a = hole.a;
  if (Math.abs(a) < 1e-9 * M || !(M > 0)) return { lambda: 0, eta: 27 * M * M };
  const d = r - M;
  const safe = Math.abs(d) > 1e-12 * M ? d : 1e-12 * M;
  const delta = r * r - 2 * M * r + a * a;
  return { lambda: a + (r / a) * (r - (2 * delta) / safe), eta: ((r * r * r) / (a * a)) * ((4 * M * delta) / (safe * safe) - r) };
}

/**
 * The edge of the shadow on the screen of a distant observer whose line of sight makes the
 * angle `inclination` with the spin axis, as `count` points (alpha, beta) in sim length units.
 * beta is along the projected spin axis and the hole turns anticlockwise on that screen when
 * a > 0, so the flattened, prograde side is at negative alpha (-2M at a = M, seen edge-on) and
 * the retrograde side at positive alpha (+7M):
 * alpha = -lambda / sin(i) and beta = +- sqrt(eta + a^2 cos^2(i) - lambda^2 cot^2(i))
 * (Bardeen 1973, as quoted by Gralla and Lupsasca, arXiv:1910.12873, eq 55), evaluated on the
 * photon shell above. Only the upper half (beta >= 0) is returned, from the prograde end to the
 * retrograde end; the curve is symmetric in beta. On the axis or without spin it is a circle.
 */
export function shadowCurve(hole: KerrHole, inclination: number, count: number): Array<readonly [number, number]> {
  const n = Math.max(2, Math.floor(count));
  const M = hole.mass;
  const a = hole.a;
  const si = Math.sin(inclination);
  const ci = Math.cos(inclination);
  const out: Array<readonly [number, number]> = [];
  if (Math.abs(a) < 1e-9 * M || Math.abs(si) < 1e-9 || !(M > 0)) {
    // No spin: radius sqrt(27) M. On the axis lambda = 0 and the radius is sqrt(eta + a^2)
    // (arXiv:1910.12873, eq 61), with eta from the one orbit of the shell that has lambda = 0.
    let radius = Math.sqrt(27) * M;
    if (Math.abs(a) >= 1e-9 * M && M > 0) {
      let lo = photonOrbitRadius(hole, a > 0 ? 1 : -1);
      let hi = photonOrbitRadius(hole, a > 0 ? -1 : 1);
      for (let i = 0; i < 200; i++) {
        const mid = 0.5 * (lo + hi);
        if (photonShell(mid, hole).lambda * a > 0) lo = mid;
        else hi = mid;
      }
      radius = Math.sqrt(Math.max(0, photonShell(0.5 * (lo + hi), hole).eta + a * a));
    }
    for (let i = 0; i < n; i++) {
      const t = (Math.PI * i) / (n - 1);
      out.push([radius * Math.cos(t), radius * Math.sin(t)]);
    }
    return out;
  }
  // Away from the equatorial plane only part of the shell reaches the observer: the orbits with
  // beta^2 >= 0, an interval of radii round the orbit with lambda = 0 (where beta^2 =
  // eta + a^2 cos^2 i > 0). Its ends, where beta^2 = 0, are the curve's ends on the alpha axis;
  // each is found by bisection between that inner orbit and an equatorial photon orbit (the end
  // itself when beta^2 >= 0 there, as seen edge-on). Before Rev 2 the equatorial orbits were
  // always taken as the ends, and seen near the axis their alpha = -lambda / sin(i) ran off to
  // hundreds of M.
  const rPro = photonOrbitRadius(hole, a > 0 ? 1 : -1);
  const rRetro = photonOrbitRadius(hole, a > 0 ? -1 : 1);
  const beta2 = (r: number): number => {
    const { lambda, eta } = photonShell(r, hole);
    return eta + a * a * ci * ci - (lambda * lambda * ci * ci) / (si * si);
  };
  let lo = rPro;
  let hi = rRetro;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (photonShell(mid, hole).lambda * a > 0) lo = mid;
    else hi = mid;
  }
  const rZero = 0.5 * (lo + hi);
  const edge = (from: number): number => {
    if (beta2(from) >= 0) return from;
    let bad = from;
    let good = rZero;
    for (let i = 0; i < 200; i++) {
      const mid = 0.5 * (bad + good);
      if (beta2(mid) >= 0) good = mid;
      else bad = mid;
      if (mid === bad && mid === good) break;
    }
    return good;
  };
  const r1 = edge(rPro);
  const r2 = edge(rRetro);
  for (let i = 0; i < n; i++) {
    // Cosine spacing puts more points near the two ends, where the curve meets the axis.
    const u = 0.5 * (1 - Math.cos((Math.PI * i) / (n - 1)));
    const r = r1 + (r2 - r1) * u;
    const lambda = photonShell(r, hole).lambda;
    out.push([-lambda / si, Math.sqrt(Math.max(0, beta2(r)))]);
  }
  return out;
}

/**
 * The bending angle of light passing a mass M with impact parameter b, to third order in M/b:
 * 4 M/b + (15 pi/4) (M/b)^2 + (128/3) (M/b)^3 (Keeton and Petters 2005, arXiv:gr-qc/0511019,
 * eqs 24 and 25, the Schwarzschild coefficients A1 = 4, A2 = 15 pi/4, A3 = 128/3; the test
 * also recovers A3 from the exact bend of sweep.ts). Since Rev 2 it carries the third term;
 * before, it stopped at the second. Spin terms are left out: they depend on the ray's direction
 * against the spin, which this signature does not have, and are of order a M / b^2. Used for
 * rays that stay far from every hole. Radians. The series means nothing for b below a few M;
 * there M/b is held at 1 so the result stays finite.
 */
export function weakDeflection(b: number, mass: number): number {
  const u = Math.min(1, Math.max(mass, 0) / Math.max(Math.abs(b), 1e-300));
  return u * (4 + u * ((15 * Math.PI) / 4 + u * (128 / 3)));
}

/**
 * The impact parameter below which a body arriving in the equatorial plane with speed `vInf`
 * (in units of c) far away is captured. A body with energy E = 1/sqrt(1 - v^2) is caught when
 * its angular momentum is below that of the unstable circular orbit with the same energy, which
 * lies between the photon orbit and the marginally bound orbit; that radius is found by
 * bisection on eq 2.12 of Bardeen, Press and Teukolsky (1972) and b = L / sqrt(E^2 - 1).
 * At light speed it is the photon value; for a slow body it grows as 1/v.
 */
export function captureImpactParameter(vInf: number, hole: KerrHole, sense: Sense): number {
  if (!(vInf > 0)) return Infinity;
  if (!(vInf < 1)) return Math.abs(photonOrbitImpact(hole, sense));
  const energy = 1 / Math.sqrt(1 - vInf * vInf);
  let lo = photonOrbitRadius(hole, sense);
  let hi = marginallyBoundRadius(hole, sense);
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (circularOrbit(mid, hole, sense).energy > energy) lo = mid;
    else hi = mid;
  }
  const orbit = circularOrbit(hi, hole, sense);
  return Math.abs(orbit.lz) / Math.sqrt(energy * energy - 1);
}
