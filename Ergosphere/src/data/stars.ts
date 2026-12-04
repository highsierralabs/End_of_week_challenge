// The kinds of star a visitor can throw at a black hole: seven dwarfs from O to M, a brown
// dwarf, a red giant, a red supergiant and a white dwarf, each with a mass, a radius and an
// effective temperature from a cited table or paper.
//
// The one thing to know before changing anything: the dwarfs are rows of E. Mamajek's online
// table (version 2022.04.16), the kept-up-to-date form of table 5 of Pecaut and Mamajek 2013;
// they are mean values for a spectral type, with no uncertainty, and real stars of a type are
// spread around them. The three evolved stars are single named stars standing for
// their kind. The polytropic index is a modelling choice of this build, not a measurement.

import { type Measured, type StarType } from './types';

/** A mean value for a spectral type from the Mamajek table: no uncertainty is given. */
const mean = (value: number, unit: Measured['unit']): Measured => ({ value, unit, source: 'mamajek2022', status: 'measured', note: 'Mean for the spectral type; the table gives no uncertainty.' });
const meas = (value: number, unit: Measured['unit'], source: string, plus: number, minus: number, note?: string): Measured => ({ value, plus, minus, unit, source, status: 'measured', ...(note ? { note } : {}) });

function dwarf(id: string, name: string, example: string, massSolar: number, radiusSolar: number, teffKelvin: number, polytrope: 1.5 | 3, blurb: string): StarType {
  return { id, name, example, mass: mean(massSolar, 'msun'), radius: mean(radiusSolar, 'rsun'), teff: mean(teffKelvin, 'K'), polytrope, blurb };
}

export const STAR_TYPES: readonly StarType[] = [
  // Mamajek table, version 2022.04.16, columns Msun, R_Rsun, Teff of the named row.
  dwarf('o-dwarf', 'Hot blue star (O)', 'O5 V', 43, 11.45, 41400, 3, 'A very hot, very bright star of about 40 solar masses.'),
  dwarf('b-dwarf', 'Blue-white star (B)', 'B5 V', 4.7, 3.36, 15700, 3, 'A hot blue-white star of about 5 solar masses.'),
  dwarf('a-dwarf', 'White star (A)', 'A0 V', 2.18, 2.193, 9700, 3, 'A white star of about 2 solar masses.'),
  dwarf('f-dwarf', 'Yellow-white star (F)', 'F5 V', 1.33, 1.473, 6550, 3, 'A star a little heavier and hotter than the Sun.'),
  dwarf('g-dwarf', 'Sun-like star (G)', 'G2 V', 1.00, 1.012, 5770, 3, 'A star like the Sun.'),
  dwarf('k-dwarf', 'Orange dwarf (K)', 'K5 V', 0.70, 0.701, 4440, 3, 'A star of about 0.7 solar masses, cooler and dimmer than the Sun.'),
  dwarf('m-dwarf', 'Red dwarf (M)', 'M5 V', 0.162, 0.196, 3060, 1.5, 'A small, cool, dim star, stirred by convection all the way through.'),
  {
    id: 'brown-dwarf',
    name: 'Brown dwarf',
    example: 'L5',
    mass: { value: 0.05, unit: 'msun', source: 'mamajek2022', status: 'assumed', note: 'Chosen for this build: the table gives no mass for this row. It is set below the 0.085 solar masses the table gives for type M8 V.' },
    radius: mean(0.0909, 'rsun'),
    teff: mean(1710, 'K'),
    polytrope: 1.5,
    blurb: 'An object too light to shine as a star, about the size of Jupiter but far heavier. Its mass here is a round number chosen for this build.',
  },
  {
    id: 'red-giant',
    name: 'Red giant',
    example: 'Arcturus',
    // Ramirez and Allende Prieto 2011, abstract: M = 1.08 +/- 0.06, R = 25.4 +/- 0.2, Teff = 4286 +/- 30 K.
    mass: meas(1.08, 'msun', 'ramirez2011', 0.06, 0.06),
    radius: meas(25.4, 'rsun', 'ramirez2011', 0.2, 0.2),
    teff: meas(4286, 'K', 'ramirez2011', 30, 30),
    polytrope: 3,
    blurb: 'An old star of about one solar mass that has swollen to 25 times the Sun\'s width: the numbers are those of Arcturus. Loosely held together, it comes apart far from a hole.',
  },
  {
    id: 'red-supergiant',
    name: 'Red supergiant',
    example: 'Betelgeuse',
    // Joyce et al. 2020, abstract: R = 764 (+116, -62) solar radii, present-day mass 16.5 to 19
    // solar masses; the text adopts Teff = 3600 +/- 25 K from Levesque and Massey.
    mass: { value: 17.75, plus: 1.25, minus: 1.25, unit: 'msun', source: 'joyce2020', status: 'model-dependent', note: 'The middle of the range 16.5 to 19 the paper reports from models of the star\'s pulsation.' },
    radius: { value: 764, plus: 116, minus: 62, unit: 'rsun', source: 'joyce2020', status: 'model-dependent', note: 'From models of the star\'s pulsation.' },
    teff: { value: 3600, plus: 25, minus: 25, unit: 'K', source: 'joyce2020', status: 'measured', note: 'A spectroscopic value by other authors that the paper adopts; it notes the true value could be 200 K hotter.' },
    polytrope: 3,
    blurb: 'A huge, cool star near the end of its life, hundreds of times the Sun\'s width: the numbers are those of Betelgeuse.',
  },
  {
    id: 'white-dwarf',
    name: 'White dwarf',
    example: 'Sirius B',
    // Bond et al. 2017: abstract (dynamical mass 1.018 +/- 0.011) and the paragraph on the
    // spectrum (Teff = 25,369 +/- 46 K, R = 0.008098 +/- 0.000046 solar radii, internal errors).
    mass: meas(1.018, 'msun', 'bond2017', 0.011, 0.011, 'Dynamical mass from the orbit of Sirius A and B.'),
    radius: meas(0.008098, 'rsun', 'bond2017', 0.000046, 0.000046, 'Internal error of the model fit; the paper says the systematic uncertainty is modestly larger.'),
    teff: meas(25369, 'K', 'bond2017', 46, 46, 'Internal error of the model fit.'),
    polytrope: 1.5,
    blurb: 'The dense ember of a dead star: a solar mass in a ball about the size of the Earth. The numbers are those of Sirius B. A big black hole swallows it whole; only a small one can pull it apart first.',
  },
];
