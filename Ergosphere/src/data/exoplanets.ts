// Planetary systems around other stars (T09 Rev 4, backlog C5): TRAPPIST-1 and its seven
// planets, the hot Jupiter WASP-12 b, and the circumbinary planet of Kepler-16. Each value with
// its uncertainty and the paper it was read from, as for the known black holes.
//
// The one thing to know before changing anything: no number here may be typed from memory, and
// the orbital elements are only meaningful with the epoch and the frame the paper gives them in
// (`epochBjd`, `orbitNote`). TRAPPIST-1's and Kepler-16's are osculating Jacobi elements of an
// N-body fit: each planet's orbit is about the centre of mass of everything inside it, not about
// the star. The masses are in the units the papers print (Earth and Jupiter masses, IAU 2015
// nominal), converted by `inSimUnits` when a scene is built.

import { type DataUnit, type MeasuredStatus, type PlanetarySystem, type PlanetMeasured, type PlanetUnit } from './types';

/** A value with a symmetric or two-sided uncertainty. `plus` and `minus` are both positive. */
function val(value: number, unit: DataUnit | PlanetUnit, source: string, status: MeasuredStatus, plus?: number, minus?: number, note?: string): PlanetMeasured {
  return {
    value,
    unit,
    source,
    status,
    ...(plus !== undefined ? { plus } : {}),
    ...(minus !== undefined ? { minus } : plus !== undefined ? { minus: plus } : {}),
    ...(note !== undefined ? { note } : {}),
  };
}

const AGOL = 'agol2021';
/** Agol et al. 2021 print transit times as BJD_TDB - 2,450,000; the table adds the 2,450,000 back. */
const AGOL_T0 = 2450000;
const SIGMA1 = 'One-sigma (68 percent) interval.';

/**
 * One TRAPPIST-1 planet. Mass, radius and semi-major axis: Agol et al. 2021, table 6 (masses
 * combine the planet-to-star ratios with the star's mass). Period, transit time, e cos w and
 * e sin w: table 2, the osculating Jacobi elements at the start of their N-body fit. Inclination:
 * table 5, from the photodynamical fit.
 */
function trappist(
  id: string,
  letter: string,
  massEarth: readonly [number, number],
  radiusEarth: readonly [number, number, number],
  aHundredthsAu: readonly [number, number],
  periodDays: readonly [number, number],
  t0: readonly [number, number],
  eCosW: readonly [number, number],
  eSinW: readonly [number, number],
  incDeg: readonly [number, number],
  color: string,
): PlanetarySystem['planets'][number] {
  return {
    id,
    name: `TRAPPIST-1 ${letter}`,
    mass: val(massEarth[0], 'mearth', AGOL, 'measured', massEarth[1], undefined, `${SIGMA1} From the planet's pull on the others' transit times, scaled by the star's mass.`),
    radius: val(radiusEarth[0], 'rearth', AGOL, 'measured', radiusEarth[1], radiusEarth[2]),
    semiMajorAxis: val(aHundredthsAu[0] / 100, 'au', AGOL, 'measured', aHundredthsAu[1] / 100, undefined, 'Printed in hundredths of an au.'),
    period: val(periodDays[0], 'd', AGOL, 'measured', periodDays[1], undefined, 'Osculating Jacobi period at the start of the N-body fit.'),
    transitTime: val(AGOL_T0 + t0[0], 'bjd', AGOL, 'measured', t0[1], undefined, 'Printed as BJD_TDB - 2,450,000.'),
    eCosW: val(eCosW[0], '1', AGOL, 'measured', eCosW[1]),
    eSinW: val(eSinW[0], '1', AGOL, 'measured', eSinW[1]),
    inclination: val(incDeg[0], 'deg', AGOL, 'measured', incDeg[1], undefined, 'To the plane of the sky: 90 degrees is edge on.'),
    color,
  };
}

const DOYLE = 'doyle2011';
const DOYLE_NOTE = 'The 15.85 to 84.15 percent range of the fit, "analogous to one-sigma".';
const COLLINS = 'collins2017';
const YEE = 'yee2020';
const MAMAJEK = 'mamajek2022';

export const PLANETARY_SYSTEMS: readonly PlanetarySystem[] = [
  {
    id: 'trappist-1',
    name: 'TRAPPIST-1',
    aka: [],
    stars: [
      {
        id: 'trappist-1',
        name: 'TRAPPIST-1',
        // Agol et al. 2021, table 7.
        mass: val(0.0898, 'msun', AGOL, 'model-dependent', 0.0023, undefined, 'From a relation between the brightness and the mass of M dwarfs (Mann et al. 2019, as the paper adopts) and the star\'s Gaia parallax.'),
        radius: val(0.1192, 'rsun', AGOL, 'measured', 0.0013),
        teff: val(2566, 'K', AGOL, 'measured', 26),
        description: 'a small, cool red dwarf (an M dwarf)',
        polytrope: 1.5,
      },
    ],
    planets: [
      // Agol et al. 2021: table 6 (mass, radius, a), table 2 (P, t0, e cos w, e sin w), table 5 (I).
      trappist('trappist-1b', 'b', [1.374, 0.069], [1.116, 0.014, 0.012], [1.154, 0.01], [1.510826, 0.000006], [7257.55044, 0.00015], [-0.00215, 0.00332], [0.00217, 0.00244], [89.728, 0.165], '#c98b5e'),
      trappist('trappist-1c', 'c', [1.308, 0.056], [1.097, 0.014, 0.012], [1.58, 0.013], [2.421937, 0.000018], [7258.58728, 0.00027], [0.00055, 0.00232], [0.00001, 0.00171], [89.778, 0.118], '#b88a6a'),
      trappist('trappist-1d', 'd', [0.388, 0.012], [0.788, 0.011, 0.01], [2.227, 0.019], [4.049219, 0.000026], [7257.06768, 0.00067], [-0.00496, 0.00186], [0.00267, 0.00112], [89.896, 0.077], '#a7a08e'),
      trappist('trappist-1e', 'e', [0.692, 0.022], [0.92, 0.013, 0.012], [2.925, 0.025], [6.101013, 0.000035], [7257.82771, 0.00041], [0.00433, 0.00149], [-0.00461, 0.00087], [89.793, 0.048], '#6f8fa8'),
      trappist('trappist-1f', 'f', [1.039, 0.031], [1.045, 0.013, 0.012], [3.849, 0.033], [9.20754, 0.000032], [7257.07426, 0.00085], [-0.0084, 0.0013], [-0.00051, 0.00087], [89.74, 0.019], '#8aa0b4'),
      trappist('trappist-1g', 'g', [1.321, 0.038], [1.129, 0.015, 0.013], [4.683, 0.04], [12.352446, 0.000054], [7257.71462, 0.00103], [0.0038, 0.00112], [0.00128, 0.0007], [89.742, 0.012], '#9fb3c2'),
      trappist('trappist-1h', 'h', [0.326, 0.02], [0.755, 0.014, 0.014], [6.189, 0.053], [18.772866, 0.000214], [7249.60676, 0.00272], [-0.00365, 0.00077], [-0.00002, 0.00044], [89.805, 0.013], '#c4cdd4'),
    ],
    epochBjd: 2457257.93115525,
    epochSource: AGOL,
    orbitNote: 'Osculating Jacobi elements at the start of the N-body fit (BJD_TDB 2,457,257.93115525, late August 2015): each orbit is about the centre of mass of the star and the planets inside it. The eccentricity is given as e cos w and e sin w, and the phase by a time of mid-transit near that date. The fit is plane-parallel: the orbits share one plane.',
    method: 'The planets were weighed by the tiny shifts in the times at which they cross the star, caused by each other\'s pull.',
    blurb: 'A small red dwarf with seven rocky planets about the size of the Earth, all closer to it than Mercury is to the Sun: a year there lasts from 1.5 to 19 days. Their masses come from the way they nudge each other\'s transits. Neighbouring planets go round in near whole-number ratios of their periods, a chain of near resonances.',
  },
  {
    id: 'wasp-12',
    name: 'WASP-12',
    aka: [],
    stars: [
      {
        id: 'wasp-12',
        name: 'WASP-12',
        // Collins et al. 2017, table 3: the global fit, median and 68 percent interval.
        mass: val(1.434, 'msun', COLLINS, 'model-dependent', 0.11, 0.09, '68 percent interval. The fit takes the star\'s mass and radius from stellar models (Demarque et al. 2004).'),
        radius: val(1.657, 'rsun', COLLINS, 'model-dependent', 0.046, 0.044, '68 percent interval, from the same fit and stellar models.'),
        teff: val(6360, 'K', COLLINS, 'measured', 130, 140, '68 percent interval.'),
        description: 'a late F star, a little heavier and hotter than the Sun (Yee et al. 2020)',
        polytrope: 3,
      },
    ],
    planets: [
      {
        id: 'wasp-12b',
        name: 'WASP-12 b',
        mass: val(1.47, 'mjup', COLLINS, 'measured', 0.076, 0.069, '68 percent interval.'),
        radius: val(1.9, 'rjup', COLLINS, 'measured', 0.057, 0.055, '68 percent interval. Unusually large even for a hot Jupiter.'),
        semiMajorAxis: val(0.0234, 'au', COLLINS, 'model-dependent', 0.00056, 0.0005, '68 percent interval; about 3.04 times the star\'s radius (table 3).'),
        period: val(1.0914203, 'd', COLLINS, 'measured', 1.4432653e-7, undefined, 'The period of the linear ephemeris from the transits.'),
        transitTime: val(2456176.668258, 'bjd', COLLINS, 'measured', 7.7650773e-5, undefined, 'T0 of the linear ephemeris.'),
        eccentricity: val(0, '1', COLLINS, 'assumed', undefined, undefined, 'Fixed at zero in the fit; Yee et al. 2020 find the orbit most likely circular.'),
        inclination: val(83.37, 'deg', COLLINS, 'measured', 0.72, 0.64, 'To the plane of the sky.'),
        // Yee et al. 2020, table 6 (orbital decay model) and section 6.
        periodChangePerOrbit: val(-10.04e-10, 'd', YEE, 'measured', 0.69e-10, undefined, 'Per orbit: the period shrinks by about 29 milliseconds a year. Orbital decay is favoured over a slowly turning eccentric orbit by a Bayes factor of 70,000.'),
        decayTime: val(3.25e6, 'yr', YEE, 'measured', 0.24e6, 0.21e6, 'P over dP/dt.'),
        color: '#d9774a',
      },
    ],
    epochBjd: 2456176.668258,
    epochSource: COLLINS,
    orbitNote: 'A circular orbit (eccentricity fixed at zero) with the planet in front of the star at the transit time T0 (BJD_TDB 2,456,176.668258, September 2012).',
    method: 'The planet was weighed by the wobble it gives its star, and sized by the shadow it casts crossing it.',
    blurb: 'A gas giant a little heavier than Jupiter and nearly twice as wide, going round its star in 26 hours at only about three times the star\'s radius from its centre. Its orbit is shrinking: its 26-hour year gets about 29 milliseconds shorter every one of ours, and at that pace the orbit would close in about 3 million years.',
  },
  {
    id: 'kepler-16',
    name: 'Kepler-16',
    aka: ['Kepler-16 (AB) b'],
    stars: [
      {
        id: 'kepler-16a',
        name: 'Kepler-16 A',
        // Doyle et al. 2011, table 1.
        mass: val(0.6897, 'msun', DOYLE, 'measured', 0.0035, 0.0034, DOYLE_NOTE),
        radius: val(0.6489, 'rsun', DOYLE, 'measured', 0.0013, undefined, DOYLE_NOTE),
        teff: val(4450, 'K', DOYLE, 'measured', 150, undefined, 'From spectra (the paper\'s supplement).'),
        description: 'the larger star, about 69 percent of the Sun\'s mass',
        polytrope: 3,
      },
      {
        id: 'kepler-16b-star',
        name: 'Kepler-16 B',
        mass: val(0.20255, 'msun', DOYLE, 'measured', 0.00066, 0.00065, DOYLE_NOTE),
        radius: val(0.22623, 'rsun', DOYLE, 'measured', 0.00059, 0.00053, DOYLE_NOTE),
        teff: val(3110, 'K', MAMAJEK, 'assumed', undefined, undefined, 'Not in the paper. The temperature of an ordinary main-sequence star of about this mass: the M4.5V row of the table (0.184 solar masses), the nearest row read.'),
        description: 'the smaller star, a fifth of the Sun\'s mass',
        polytrope: 1.5,
      },
    ],
    starOrbit: {
      period: val(41.07922, 'd', DOYLE, 'measured', 0.000078, 0.000077, DOYLE_NOTE),
      semiMajorAxis: val(0.22431, 'au', DOYLE, 'measured', 0.00035, 0.00034, DOYLE_NOTE),
      eccentricity: val(0.15944, '1', DOYLE, 'measured', 0.00061, 0.00062, DOYLE_NOTE),
      argPeri: val(263.464, 'deg', DOYLE, 'measured', 0.026, 0.027, DOYLE_NOTE),
      meanLongitude: val(92.352, 'deg', DOYLE, 'measured', 0.0011, undefined, DOYLE_NOTE),
      inclination: val(90.3401, 'deg', DOYLE, 'measured', 0.0016, 0.0019, `${DOYLE_NOTE} To the plane of the sky.`),
      node: val(0, 'deg', DOYLE, 'assumed', undefined, undefined, 'Zero by definition: the other angles are measured from it.'),
    },
    planets: [
      {
        id: 'kepler-16b',
        name: 'Kepler-16 b',
        mass: val(0.333, 'mjup', DOYLE, 'measured', 0.016, undefined, DOYLE_NOTE),
        radius: val(0.7538, 'rjup', DOYLE, 'measured', 0.0026, 0.0023, DOYLE_NOTE),
        period: val(228.776, 'd', DOYLE, 'measured', 0.02, 0.037, DOYLE_NOTE),
        semiMajorAxis: val(0.7048, 'au', DOYLE, 'measured', 0.0011, undefined, DOYLE_NOTE),
        eccentricity: val(0.0069, '1', DOYLE, 'measured', 0.001, 0.0015, DOYLE_NOTE),
        argPeri: val(318, 'deg', DOYLE, 'measured', 10, 22, DOYLE_NOTE),
        meanLongitude: val(106.51, 'deg', DOYLE, 'measured', 0.32, 0.16, DOYLE_NOTE),
        inclination: val(90.0322, 'deg', DOYLE, 'measured', 0.0022, 0.0023, `${DOYLE_NOTE} To the plane of the sky.`),
        node: val(0.003, 'deg', DOYLE, 'measured', 0.013, undefined, DOYLE_NOTE),
        color: '#c9b48a',
      },
    ],
    epochBjd: 2455212.12316,
    epochSource: DOYLE,
    orbitNote: 'Osculating Jacobi elements at BJD 2,455,212.12316 (January 2010): the stars\' orbit is that of B about A, the planet\'s that about the centre of mass of the two stars. Angles are on the sky, with the stars\' node at zero by definition; the mean longitude is measured from that node.',
    method: 'All three bodies were weighed from the eclipses they make of each other and the timing of those eclipses, with the larger star\'s wobble.',
    blurb: 'A planet about as heavy and as wide as Saturn going round two stars, with two suns in its sky as in science fiction. The stars circle each other every 41 days on a stretched orbit; the planet circles both every 229 days. All three move within half a degree of one plane.',
  },
];

/** The system with this id. Throws on an unknown id. */
export function planetarySystem(id: string): PlanetarySystem {
  const s = PLANETARY_SYSTEMS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown planetary system "${id}"`);
  return s;
}
