// Stars on measured orbits around Sagittarius A*: S2 and three more from the GRAVITY
// Collaboration's four-star fit, and four from the adaptive-optics monitoring of Gillessen et
// al. 2017. They are what the hole's mass was measured with.
//
// The one thing to know before changing anything: the elements are angles on the sky, in the
// source's convention for orbits on the sky (inclination above 90 degrees means clockwise),
// and the semi-major axis is in arcseconds. `sStarOrbit` turns it into a length with the
// distance to the hole. The two papers fitted slightly different holes; mixing their elements
// with one mass, as a scenario must, shifts the periods by about a percent.

import { AU_M, SIM_LENGTH_M } from '../contracts/units';
import { type Measured, type SStar } from './types';

const m = (value: number, plusMinus: number, unit: Measured['unit'], source: string, note?: string): Measured => ({
  value, plus: plusMinus, minus: plusMinus, unit, source, status: 'measured', ...(note ? { note } : {}),
});

/** One row of an orbit table: a ["], e, i, node, argument of the closest point [degrees], date of closest approach [year], each with its uncertainty. */
function star(id: string, name: string, source: string, a: [number, number], e: [number, number], i: [number, number], node: [number, number], arg: [number, number], t: [number, number], periodYears?: [number, number, string], note?: string): SStar {
  return {
    id,
    name,
    semiMajorAxis: m(a[0], a[1], 'arcsec', source, note),
    eccentricity: m(e[0], e[1], '1', source),
    inclination: m(i[0], i[1], 'deg', source),
    node: m(node[0], node[1], 'deg', source),
    argPeri: m(arg[0], arg[1], 'deg', source),
    tPeri: m(t[0], t[1], 'epoch-yr', source),
    ...(periodYears ? { period: m(periodYears[0], periodYears[1], 'yr', periodYears[2]) } : {}),
  };
}

const OSC = 'Elements of the Kepler orbit that touches the relativistic path near the far point of the orbit.';
const G17 = 'Fitted in the potential that paper finds from S2 alone (4.35 million solar masses at 8.33 kpc), not with the GRAVITY values.';

export const S_STARS: readonly SStar[] = [
  // GRAVITY Collaboration 2022, table B.1 (best-fit orbit parameters of the four-star fit).
  // S2's period, 16.00 +/- 0.02 yr, is from Gillessen et al. 2017, table 3.
  star('s2', 'S2', 'gravity2022', [0.12495, 0.00004], [0.88441, 0.00006], [134.70, 0.03], [228.19, 0.03], [66.25, 0.03], [2018.3789, 0.0001], [16.00, 0.02, 'gillessen2017'], OSC),
  star('s29', 'S29', 'gravity2022', [0.3975, 0.0016], [0.9693, 0.0001], [144.37, 0.07], [7.00, 0.33], [205.79, 0.33], [2021.4104, 0.0002], undefined, OSC),
  star('s38', 'S38', 'gravity2022', [0.14254, 0.00004], [0.8145, 0.0002], [166.65, 0.40], [109.45, 1.00], [27.17, 1.02], [2022.7044, 0.0080], undefined, OSC),
  star('s55', 'S55', 'gravity2022', [0.10440, 0.00005], [0.7267, 0.0002], [158.52, 0.22], [314.94, 1.14], [322.78, 1.13], [2021.6940, 0.0083], undefined, OSC),
  // Gillessen et al. 2017, table 3 (orbital parameters of the 40 stars).
  star('s1', 'S1', 'gillessen2017', [0.595, 0.024], [0.556, 0.018], [119.14, 0.21], [342.04, 0.32], [122.3, 1.4], [2001.80, 0.15], [166.0, 5.8, 'gillessen2017'], G17),
  star('s8', 'S8', 'gillessen2017', [0.4047, 0.0014], [0.8031, 0.0075], [74.37, 0.30], [315.43, 0.19], [346.70, 0.41], [1983.64, 0.24], [92.9, 0.41, 'gillessen2017'], G17),
  star('s12', 'S12', 'gillessen2017', [0.2987, 0.0018], [0.8883, 0.0017], [33.56, 0.49], [230.1, 1.8], [317.9, 1.5], [1995.59, 0.04], [58.9, 0.22, 'gillessen2017'], G17),
  star('s14', 'S14', 'gillessen2017', [0.2863, 0.0036], [0.9761, 0.0037], [100.59, 0.87], [226.38, 0.64], [334.59, 0.87], [2000.12, 0.06], [55.3, 0.48, 'gillessen2017'], G17),
];

/**
 * The size and period of a star's orbit in sim units, for a hole of `holeMass` solar masses at
 * `distancePc` parsecs. One arcsecond at one parsec is one astronomical unit, by the
 * definition of the parsec. The period is Kepler's, 2 pi sqrt(a^3 / M) with G = 1; the star's
 * own mass is left out, which changes it by a few parts in a million.
 */
export function sStarOrbit(s: SStar, holeMass: number, distancePc: number): { readonly semiMajorAxis: number; readonly period: number; readonly periapsis: number } {
  const semiMajorAxis = (s.semiMajorAxis.value * distancePc * AU_M) / SIM_LENGTH_M;
  const mass = Math.max(holeMass, Number.MIN_VALUE);
  return {
    semiMajorAxis,
    period: 2 * Math.PI * Math.sqrt((semiMajorAxis * semiMajorAxis * semiMajorAxis) / mass),
    periapsis: semiMajorAxis * (1 - s.eccentricity.value),
  };
}
