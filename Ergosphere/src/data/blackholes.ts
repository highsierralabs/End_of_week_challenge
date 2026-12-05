// The known black holes of the catalogue (architecture.md section 5.9): eleven objects, each
// mass, spin and distance with its uncertainty and the paper it was read from.
//
// The one thing to know before changing anything: no number here may be typed from memory.
// Open the paper, write the value, its uncertainty and where it stands into the ledger of
// data-src/SOURCES.md, then copy it here with the source key. Where a paper gives no value
// (spin, most often) the field is null and the note says so; a guess is a defect.

import { type DataUnit, type KnownHole, type Measured, type MeasuredStatus } from './types';

/** A value with a symmetric or two-sided uncertainty. `plus` and `minus` are both positive. */
function val(value: number, unit: DataUnit, source: string, status: MeasuredStatus, plus?: number, minus?: number, note?: string): Measured {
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

const CI90 = '90 percent credible interval.';

export const KNOWN_HOLES: readonly KnownHole[] = [
  {
    id: 'sgr-a-star',
    name: 'Sagittarius A*',
    aka: ['Sgr A*', 'the Milky Way\'s central black hole'],
    kind: 'supermassive',
    // GRAVITY Collaboration 2022, section 6 and table B.1: M = (4.297 +/- 0.012) x 10^6 solar
    // masses, R0 = (8277 +/- 9) pc, statistical; systematics about 40,000 solar masses and 30 pc.
    mass: val(4.297e6, 'msun', 'gravity2022', 'measured', 0.012e6, 0.012e6, 'Statistical uncertainty of the fit to four stars; the paper puts the systematic uncertainty at about 0.04 million solar masses.'),
    spin: null,
    spinNote: 'Not measured. The Event Horizon Telescope image disfavours a hole with no spin and a disk turning against the spin, but gives no value (Event Horizon Telescope Collaboration 2022, paper I). It also disfavours a view from more than 50 degrees off the axis.',
    distance: val(8277, 'pc', 'gravity2022', 'measured', 9, 9, 'Statistical uncertainty; the paper puts the systematic uncertainty at about 30 pc.'),
    method: 'stellar-orbits',
    blurb: 'The black hole at the centre of our galaxy, about 4.3 million solar masses and about 27,000 light years away. Its mass comes from thirty years of watching stars swing around it. Its ring of light is about 52 millionths of an arcsecond across.',
  },
  {
    id: 'm87-star',
    name: 'M87*',
    aka: ['Messier 87*', 'the black hole of the galaxy M87'],
    kind: 'supermassive',
    // EHT Collaboration 2019, paper VI, abstract and table 7: M = (6.5 +/- 0.2 stat +/- 0.7 sys)
    // x 10^9 solar masses for D = 16.8 (+0.8, -0.7) Mpc; theta_g = 3.8 +/- 0.4 microarcseconds.
    mass: val(6.5e9, 'msun', 'eht2019-m87-vi', 'model-dependent', 0.7e9, 0.7e9, 'From the size of the ring of light, 42 millionths of an arcsecond, through simulations of the glowing gas and the distance. The uncertainty is the systematic one; the statistical one is 0.2 billion.'),
    spin: null,
    spinNote: 'Not measured. The shadow\'s size depends on spin by only about 4 percent, less than the uncertainty of the measurement.',
    distance: val(16.8, 'Mpc', 'eht2019-m87-vi', 'measured', 0.8, 0.7, 'Combined from three measurements of the galaxy\'s distance by other authors.'),
    // Paper VI, section 9.5: "the ~17 degree inclination of M87 (and assuming that the
    // large-scale jet points along the spin axis)".
    inclination: val(17, 'deg', 'eht2019-m87-vi', 'assumed', undefined, undefined, 'The angle between the jet and the line of sight, taken as the spin axis. The paper gives no uncertainty.'),
    method: 'shadow',
    blurb: 'The first black hole whose shadow was photographed, in the galaxy M87, about 55 million light years away. It is about 6.5 billion solar masses and launches a jet of fast gas that points about 17 degrees away from us.',
  },
  {
    id: 'cygnus-x-1',
    name: 'Cygnus X-1',
    aka: ['Cyg X-1', 'V1357 Cyg'],
    kind: 'stellar',
    // Miller-Jones et al. 2021, abstract and table 1.
    mass: val(21.2, 'msun', 'miller-jones2021', 'measured', 2.2, 2.2),
    // Main text and supplement 1.10: a* > 0.9985 at 3 sigma, from fitting the disk's spectrum.
    spin: val(0.9985, '1', 'miller-jones2021', 'lower-limit', undefined, undefined, 'Lower limit at 3 sigma from the X-ray spectrum of the disk, assuming a thin disk that ends at the innermost stable orbit and a spin aligned with the orbit. The paper warns of systematic effects; a 15 degree tilt would give 0.97. The simulation caps spin at 0.998.'),
    spinNote: 'A lower limit from the disk\'s spectrum, not a direct measurement: it rests on a model of the disk.',
    distance: val(2.22, 'kpc', 'miller-jones2021', 'measured', 0.18, 0.17, 'From a radio parallax of 0.46 +/- 0.04 thousandths of an arcsecond.'),
    inclination: val(27.51, 'deg', 'miller-jones2021', 'measured', 0.77, 0.57, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of Cygnus X-1',
      description: 'A blue supergiant of type O that nearly fills its Roche lobe.',
      mass: val(40.6, 'msun', 'miller-jones2021', 'measured', 7.7, 7.1),
      radius: val(22.3, 'rsun', 'miller-jones2021', 'measured', 1.8, 1.8),
      teff: val(31138, 'K', 'miller-jones2021', 'measured', 702, 740),
      semiMajorAxis: val(0.244, 'au', 'miller-jones2021', 'measured', 0.012, 0.013),
      period: val(5.6, 'd', 'miller-jones2021', 'measured', undefined, undefined, 'As rounded in the paper\'s text; the ephemeris it cites was not read.'),
      eccentricity: val(0.0189, '1', 'miller-jones2021', 'measured', 0.0028, 0.0026),
    },
    method: 'companion',
    blurb: 'A black hole of about 21 solar masses, about 7,200 light years away, that pulls gas off a blue supergiant in a 5.6 day orbit. When it was weighed in 2021 it was the heaviest black hole known in an X-ray binary.',
  },
  {
    id: 'v404-cygni',
    name: 'V404 Cygni',
    aka: ['V404 Cyg'],
    kind: 'stellar',
    // Khargharia, Froning and Robinson 2010, abstract and section 4.1.1.
    mass: val(9.0, 'msun', 'khargharia2010', 'measured', 0.2, 0.6, 'From the companion\'s orbital speed and an inclination found from its changing brightness. The authors ask for caution: the light curve and the spectra were taken years apart.'),
    spin: null,
    spinNote: 'Not recorded here: no spin measurement was read for this build.',
    // Miller-Jones et al. 2009, abstract: parallax 0.418 +/- 0.024 mas, 2.39 +/- 0.14 kpc.
    distance: val(2.39, 'kpc', 'miller-jones2009', 'measured', 0.14, 0.14, 'From a radio parallax: the first accurate parallax distance to a black hole.'),
    inclination: val(67, 'deg', 'khargharia2010', 'measured', 3, 1, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of V404 Cygni',
      description: 'An orange giant of type K3 III that fills its Roche lobe.',
      mass: val(0.54, 'msun', 'khargharia2010', 'model-dependent', undefined, undefined, 'Computed here as the mass ratio 0.060 (+0.004, -0.005) the paper adopts times the hole\'s mass; the paper does not print it.'),
    },
    method: 'companion',
    blurb: 'A black hole of about 9 solar masses with an orange giant for a companion, about 7,800 light years away. It was found when it flared up in X-rays in 1989.',
  },
  {
    id: 'grs-1915-105',
    name: 'GRS 1915+105',
    aka: [],
    kind: 'stellar',
    // Reid et al. 2014, abstract and sections 2.2, 3.1 to 3.3.
    mass: val(12.4, 'msun', 'reid2014', 'measured', 2.0, 1.8),
    spin: val(0.98, '1', 'reid2014', 'model-dependent', 0.01, 0.01, 'From the X-ray spectrum of the disk. Statistical uncertainty only, and called preliminary by the authors; with systematic uncertainty they give above 0.92 at 3 sigma.'),
    spinNote: 'Estimated from the disk\'s spectrum; it rests on a model of the disk and on the distance, mass and inclination.',
    distance: val(8.6, 'kpc', 'reid2014', 'measured', 2.0, 1.6, 'From a radio parallax.'),
    inclination: val(60, 'deg', 'reid2014', 'measured', 5, 5, 'Angle between the jet and the line of sight.'),
    companion: {
      name: 'the companion of GRS 1915+105',
      description: 'An orange giant of type K that fills its Roche lobe.',
      period: val(33.8, 'd', 'reid2014', 'measured', undefined, undefined, 'As quoted in the paper; it gives no uncertainty.'),
    },
    method: 'companion',
    blurb: 'A fast-spinning black hole of about 12 solar masses, about 28,000 light years away, known for jets that seem to move faster than light. A giant star circles it every 34 days.',
  },
  {
    id: 'gaia-bh1',
    name: 'Gaia BH1',
    aka: [],
    kind: 'stellar',
    // El-Badry et al. 2023, table 1 (astrometry and radial velocities) and section 2.
    mass: val(9.62, 'msun', 'el-badry2023a', 'measured', 0.18, 0.18),
    spin: null,
    spinNote: 'Not measured. The hole is dormant: no disk of infalling gas is seen whose light could show the spin.',
    distance: val(477, 'pc', 'el-badry2023a', 'measured', 4, 4, 'From the parallax of the Gaia orbital solution.'),
    inclination: val(126.6, 'deg', 'el-badry2023a', 'measured', 0.4, 0.4, 'Inclination of the orbit; above 90 degrees means the star goes round clockwise on the sky.'),
    companion: {
      name: 'the companion of Gaia BH1',
      description: 'A star much like the Sun, of type G.',
      mass: val(0.93, 'msun', 'el-badry2023a', 'measured', 0.05, 0.05),
      radius: val(0.99, 'rsun', 'el-badry2023a', 'measured', 0.05, 0.05),
      teff: val(5850, 'K', 'el-badry2023a', 'measured', 50, 50),
      semiMajorAxis: val(1.40, 'au', 'el-badry2023a', 'measured', 0.01, 0.01),
      period: val(185.59, 'd', 'el-badry2023a', 'measured', 0.05, 0.05),
      eccentricity: val(0.451, '1', 'el-badry2023a', 'measured', 0.005, 0.005),
    },
    method: 'companion',
    blurb: 'A quiet black hole of about 9.6 solar masses with a Sun-like star circling it every 186 days, about 1,560 light years away. It was found by the wobble of the star, not by any light from the hole.',
  },
  {
    id: 'gaia-bh2',
    name: 'Gaia BH2',
    aka: [],
    kind: 'stellar',
    // El-Badry et al. 2023b, table 2 (Gaia and radial velocities) and section 2.
    mass: val(8.94, 'msun', 'el-badry2023b', 'measured', 0.34, 0.34),
    spin: null,
    spinNote: 'Not measured. The hole is dormant: no disk of infalling gas is seen whose light could show the spin.',
    distance: val(1.16, 'kpc', 'el-badry2023b', 'measured', 0.02, 0.02, 'From the parallax of the Gaia orbital solution.'),
    inclination: val(34.87, 'deg', 'el-badry2023b', 'measured', 0.34, 0.34, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of Gaia BH2',
      description: 'A red giant of about one solar mass.',
      mass: val(1.07, 'msun', 'el-badry2023b', 'measured', 0.19, 0.19),
      radius: val(7.77, 'rsun', 'el-badry2023b', 'measured', 0.25, 0.25),
      teff: val(4604, 'K', 'el-badry2023b', 'measured', 87, 87),
      semiMajorAxis: val(4.96, 'au', 'el-badry2023b', 'measured', 0.08, 0.08),
      period: val(1276.7, 'd', 'el-badry2023b', 'measured', 0.6, 0.6),
      eccentricity: val(0.5176, '1', 'el-badry2023b', 'measured', 0.0009, 0.0009),
    },
    method: 'companion',
    blurb: 'A quiet black hole of about 9 solar masses with a red giant on a three and a half year orbit, about 3,800 light years away.',
  },
  {
    id: 'gaia-bh3',
    name: 'Gaia BH3',
    aka: [],
    kind: 'stellar',
    // Gaia Collaboration, Panuzzo et al. 2024: abstract, tables 2 (combined solution) and 3.
    mass: val(32.70, 'msun', 'gaia2024-bh3', 'measured', 0.82, 0.82),
    spin: null,
    spinNote: 'Not measured. The hole is dormant: no disk of infalling gas is seen whose light could show the spin.',
    distance: val(590, 'pc', 'gaia2024-bh3', 'measured', undefined, undefined, 'As rounded in the paper, which gives no uncertainty for it; its parallax, 1.6933 +/- 0.0164 thousandths of an arcsecond, implies about 6 pc either way.'),
    inclination: val(110.580, 'deg', 'gaia2024-bh3', 'measured', 0.095, 0.095, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of Gaia BH3',
      description: 'An old giant star of the galaxy\'s halo, very poor in metals.',
      mass: val(0.76, 'msun', 'gaia2024-bh3', 'model-dependent', 0.05, 0.05, 'From stellar evolution tracks of 12 to 14 billion years.'),
      radius: val(4.936, 'rsun', 'gaia2024-bh3', 'measured', 0.016, 0.016),
      teff: val(5212, 'K', 'gaia2024-bh3', 'measured', 80, 80),
      period: val(4253.1, 'd', 'gaia2024-bh3', 'measured', 98.5, 98.5),
      eccentricity: val(0.7291, '1', 'gaia2024-bh3', 'measured', 0.0048, 0.0048),
    },
    method: 'companion',
    blurb: 'The heaviest black hole known in our galaxy that was born from a star: about 33 solar masses, about 1,900 light years away, with an ancient giant star circling it every 11.6 years.',
  },
  {
    id: 'ton-618',
    name: 'TON 618',
    aka: [],
    kind: 'supermassive',
    // Shemmer et al. 2004, table 2: log M_BH = 10.82, L/L_Edd = 0.14, FWHM(H beta) 10527 km/s
    // (best fit) or 14905 km/s (direct); table 1: z = 2.219.
    mass: val(6.6e10, 'msun', 'shemmer2004', 'model-dependent', undefined, undefined, 'A single-epoch estimate from the width of one emission line and the quasar\'s brightness, with no stated uncertainty. The same table\'s other width for the line would double it, and other authors\' estimates differ: read it as tens of billions of solar masses.'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(5.48, 'Gpc', 'shemmer2004', 'model-dependent', undefined, undefined, 'Comoving distance computed for this build from the redshift 2.219 with the paper\'s cosmology (Hubble constant 70 km/s/Mpc, matter 0.3, dark energy 0.7). The luminosity distance is 17.6 Gpc; the light left about 10.6 billion years ago.'),
    redshift: val(2.219, '1', 'shemmer2004', 'measured'),
    accretion: val(0.14, '1', 'shemmer2004', 'model-dependent', undefined, undefined, 'Luminosity over the Eddington luminosity, which depends on the mass estimate.'),
    method: 'line-width',
    blurb: 'A very bright quasar, seen as it was about 10.6 billion years ago. Its black hole is estimated at tens of billions of solar masses from the width of a single line in its spectrum, an estimate that could be off by a factor of two or more.',
  },
  {
    id: 'gw150914',
    name: 'GW150914',
    aka: ['the first detection of gravitational waves'],
    kind: 'merger',
    // GWTC-1 (Abbott et al. 2019), table III, row GW150914; 90 percent credible intervals.
    mass: val(63.1, 'msun', 'gwtc1', 'model-dependent', 3.4, 3.0, `Mass of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spin: val(0.69, '1', 'gwtc1', 'model-dependent', 0.05, 0.04, `Spin of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spinNote: 'The spin of the remnant, which follows from the masses and spins of the pair through fits to numerical relativity. The spins of the two holes before the merger were poorly measured.',
    distance: val(440, 'Mpc', 'gwtc1', 'measured', 150, 170, `Luminosity distance. ${CI90}`),
    redshift: val(0.09, '1', 'gwtc1', 'model-dependent', 0.03, 0.03, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(35.6, 'msun', 'gwtc1', 'measured', 4.7, 3.1, CI90),
        spin: null,
        spinNote: 'Not measured on its own. The discovery paper constrains it to below 0.7 (Abbott et al. 2016).',
      },
      secondary: {
        mass: val(30.6, 'msun', 'gwtc1', 'measured', 3.0, 4.4, CI90),
        spin: null,
        spinNote: 'Not measured on its own: "only weakly constrained" (Abbott et al. 2016).',
      },
      effectiveSpin: val(-0.01, '1', 'gwtc1', 'measured', 0.12, 0.13, CI90),
      remnant: {
        mass: val(63.1, 'msun', 'gwtc1', 'model-dependent', 3.4, 3.0, CI90),
        spin: val(0.69, '1', 'gwtc1', 'model-dependent', 0.05, 0.04, CI90),
      },
      radiatedEnergy: val(3.1, 'msun', 'gwtc1', 'model-dependent', 0.4, 0.4, `Energy carried off by the waves, as a mass. ${CI90}`),
      peakLuminosity: val(3.6e56, 'erg/s', 'gwtc1', 'model-dependent', 0.4e56, 0.4e56, CI90),
      // Abbott et al. 2016, abstract: "a peak gravitational-wave strain of 1.0 x 10^-21".
      peakStrain: val(1.0e-21, '1', 'abbott2016-gw150914', 'measured'),
      redshift: val(0.09, '1', 'gwtc1', 'model-dependent', 0.03, 0.03, CI90),
    },
    method: 'waveform',
    blurb: 'Two black holes of about 36 and 31 solar masses that merged about 1.4 billion light years away. About three solar masses of energy left as gravitational waves, which reached the detectors on 14 September 2015: the first ever detected.',
  },
  {
    id: 'gw190521',
    name: 'GW190521',
    aka: [],
    kind: 'merger',
    // Abbott et al. 2020, abstract and table I (NRSur7dq4 model); 90 percent credible intervals.
    mass: val(142, 'msun', 'abbott2020-gw190521', 'model-dependent', 28, 16, `Mass of the hole left by the merger. ${CI90} A later re-analysis (GWTC-2.1) gives 147 (+40, -16).`),
    spin: val(0.72, '1', 'abbott2020-gw190521', 'model-dependent', 0.09, 0.12, `Spin of the hole left by the merger. ${CI90}`),
    spinNote: 'The spin of the remnant. The spins of the two holes before the merger are only weakly constrained.',
    distance: val(5.3, 'Gpc', 'abbott2020-gw190521', 'measured', 2.4, 2.6, `Luminosity distance. ${CI90} A later re-analysis (GWTC-2.1) gives 3.3 (+2.8, -1.8) Gpc.`),
    redshift: val(0.82, '1', 'abbott2020-gw190521', 'model-dependent', 0.28, 0.34, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(85, 'msun', 'abbott2020-gw190521', 'measured', 21, 14, `${CI90} A later re-analysis (GWTC-2.1) gives 98 (+34, -22).`),
        spin: val(0.69, '1', 'abbott2020-gw190521', 'model-dependent', 0.27, 0.62, `Weakly constrained: the interval covers most of the range from 0 to 1. ${CI90}`),
      },
      secondary: {
        mass: val(66, 'msun', 'abbott2020-gw190521', 'measured', 17, 18, `${CI90} A later re-analysis (GWTC-2.1) gives 57 (+27, -30).`),
        spin: val(0.73, '1', 'abbott2020-gw190521', 'model-dependent', 0.24, 0.64, `Weakly constrained: the interval covers most of the range from 0 to 1. ${CI90}`),
      },
      effectiveSpin: val(0.08, '1', 'abbott2020-gw190521', 'measured', 0.27, 0.36, CI90),
      remnant: {
        mass: val(142, 'msun', 'abbott2020-gw190521', 'model-dependent', 28, 16, CI90),
        spin: val(0.72, '1', 'abbott2020-gw190521', 'model-dependent', 0.09, 0.12, CI90),
      },
      redshift: val(0.82, '1', 'abbott2020-gw190521', 'model-dependent', 0.28, 0.34, CI90),
    },
    method: 'waveform',
    blurb: 'Two holes of about 85 and 66 solar masses that made one of about 142: an intermediate-mass black hole, heavier than those born from single stars and far lighter than the giants in galaxies. The signal, detected on 21 May 2019, was short and low in pitch.',
  },

  // Added in plan T09, Rev 3 (2026-12-05). Each value read from the paper named in the ledger of
  // data-src/SOURCES.md, which says where in the paper it stands.
  {
    id: 'a0620-00',
    name: 'A0620-00',
    aka: ['A0620'],
    kind: 'stellar',
    // Cantrell et al. 2010, sections 4.2 and 7: i = 50.98 +/- 0.87 degrees, M = 6.61 +/- 0.25.
    mass: val(6.61, 'msun', 'cantrell2010', 'measured', 0.25, 0.25, 'From the companion\'s orbital speed and an inclination found from its changing brightness, after the light of the disk was taken out.'),
    // Gou et al. 2010, abstract and section 3: a* = 0.12 +/- 0.19 (1 sigma).
    spin: val(0.12, '1', 'gou2010', 'model-dependent', 0.19, 0.19, 'From the X-ray spectrum of the disk (continuum fitting). One sigma; at 3 sigma between -0.59 and 0.49, where a negative spin would turn against the orbit.'),
    spinNote: 'Estimated from the disk\'s spectrum; it rests on a model of the disk and on the mass, distance and inclination.',
    distance: val(1.06, 'kpc', 'cantrell2010', 'model-dependent', 0.12, 0.12, 'From the companion\'s brightness, size and colour, for a star of type K5.'),
    inclination: val(50.98, 'deg', 'cantrell2010', 'measured', 0.87, 0.87, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of A0620-00',
      description: 'An orange dwarf of type K, most likely K5, that fills its Roche lobe.',
      mass: val(0.4, 'msun', 'cantrell2010', 'measured', 0.045, 0.045),
      teff: val(4600, 'K', 'cantrell2010', 'assumed', undefined, undefined, 'Held fixed in the fit at the value of Gelino and colleagues (2001); other authors find 4,000 to 4,400 K.'),
      period: val(0.323016, 'd', 'cantrell2010', 'measured', undefined, undefined, 'Held fixed in the fit, from Johannsen and colleagues (2009), not read for this build.'),
    },
    method: 'companion',
    blurb: 'A black hole of about 6.6 solar masses with an orange dwarf star on a 7.75 hour orbit, about 3,500 light years away. It was found in 1975, when it flared up to nearly fifty times the X-ray brightness of the Crab nebula.',
  },
  {
    id: 'lmc-x-3',
    name: 'LMC X-3',
    aka: [],
    kind: 'stellar',
    // Orosz et al. 2014, abstract and table 10 (the adopted model with X-ray heating).
    mass: val(6.98, 'msun', 'orosz2014', 'measured', 0.56, 0.56),
    // Steiner et al. 2014, table 1: 0.21 +/- 0.12 at 68 percent.
    spin: val(0.21, '1', 'steiner2014', 'model-dependent', 0.12, 0.12, 'From the X-ray spectra of the disk (continuum fitting), 68 percent; at 90 percent, +0.18 and -0.22. Computed with the preliminary mass of 6.95 solar masses.'),
    spinNote: 'Estimated from the disk\'s spectrum; it rests on a model of the disk and on the mass, distance and inclination.',
    distance: val(48.1, 'kpc', 'steiner2014', 'measured', 2.2, 2.2, 'The distance to the Large Magellanic Cloud, as quoted from Orosz and colleagues (2009).'),
    inclination: val(69.24, 'deg', 'orosz2014', 'measured', 0.72, 0.72, 'Inclination of the orbit.'),
    companion: {
      name: 'the companion of LMC X-3',
      description: 'A hot star of type B that fills its Roche lobe.',
      mass: val(3.63, 'msun', 'orosz2014', 'measured', 0.57, 0.57),
      radius: val(4.25, 'rsun', 'orosz2014', 'measured', 0.24, 0.24),
      teff: val(15500, 'K', 'orosz2014', 'assumed', undefined, undefined, 'The paper adopts no single value: fits to single spectra give 15,000 to 18,085 K, and the radius agrees with the distance for 15,500 K, the value used here.'),
      semiMajorAxis: val(13.13, 'rsun', 'orosz2014', 'measured', 0.45, 0.45),
      period: val(1.7048089, 'd', 'orosz2014', 'measured', 0.0000011, 0.0000011, 'Held fixed in the fit, from Song and colleagues (2010), not read for this build.'),
    },
    method: 'companion',
    blurb: 'A black hole of about 7 solar masses in the Large Magellanic Cloud, about 160,000 light years away, pulling gas off a hot blue star that circles it every 1.7 days. It spins slowly, at about 0.2.',
  },
  {
    id: 'm33-x-7',
    name: 'M33 X-7',
    aka: [],
    kind: 'stellar',
    // Ramachandran et al. 2022, table 4: M_BH = 11.4 (+3.3, -1.7); the latest dynamical analysis.
    mass: val(11.4, 'msun', 'ramachandran2022', 'measured', 3.3, 1.7, 'From the companion\'s orbit and a new model of its spectrum. The discovery paper (Orosz and colleagues 2007) gave 15.65 +/- 1.45; the new analysis finds a lighter companion and a smaller inclination.'),
    // Ramachandran et al. 2022, section 7: "the updated spin of M33 X-7 is around a* ~ 0.6".
    spin: val(0.6, '1', 'ramachandran2022', 'model-dependent', undefined, undefined, 'About 0.6: the continuum fit of Liu and colleagues (2008; 0.84 +/- 0.05 after its erratum, for 15.65 solar masses) rescaled to the new mass. Not a new fit, and no uncertainty is given.'),
    spinNote: 'Estimated from the disk\'s spectrum with the old mass and scaled to the new one: a rough value.',
    distance: val(840, 'kpc', 'ramachandran2022', 'measured', 40, 40, 'The distance to the galaxy M33.'),
    inclination: val(65, 'deg', 'ramachandran2022', 'model-dependent', undefined, undefined, 'Inclination of the orbit, from the length of the X-ray eclipse; no uncertainty given. The discovery paper had 74.6 +/- 1.0.'),
    companion: {
      name: 'the companion of M33 X-7',
      description: 'A giant star of type O9 II that eclipses the hole once an orbit.',
      mass: val(38, 'msun', 'ramachandran2022', 'model-dependent', 22, 10, 'From the star\'s spectrum.'),
      radius: val(20.5, 'rsun', 'ramachandran2022', 'measured', 2, 2),
      teff: val(31000, 'K', 'ramachandran2022', 'measured', 2000, 2000),
      semiMajorAxis: val(35.3, 'rsun', 'ramachandran2022', 'model-dependent', undefined, undefined, 'Recalculated in the paper with the new masses; no uncertainty given.'),
      period: val(3.45301, 'd', 'ramachandran2022', 'measured', undefined, undefined, 'From the X-ray eclipses, as measured by Orosz and colleagues (2007).'),
      eccentricity: val(0.0185, '1', 'ramachandran2022', 'measured', 0.0077, 0.0077, 'As measured by Orosz and colleagues (2007).'),
    },
    method: 'companion',
    blurb: 'A black hole of about 11 solar masses in the galaxy M33, about 2.7 million light years away, eclipsed every 3.45 days by a giant blue star of about 38 solar masses. It was first weighed at 15.65 solar masses in 2007; a 2022 study of the star brought both down.',
  },
  {
    id: 'omega-cen',
    name: 'The black hole in Omega Centauri',
    aka: ['Omega Centauri'],
    kind: 'intermediate',
    // Haberle et al. 2024, abstract: "a firm lower limit of the black hole mass of ~8,200 M_sun".
    mass: val(8200, 'msun', 'haberle2024', 'lower-limit', undefined, undefined, 'The lowest mass that holds the fastest stars, from their speeds alone. With their accelerations it is at least 21,100 (99 percent); comparisons with simulations of the cluster favour 39,000 to 47,000. A later fit, not yet peer reviewed when read, gives about 45,000 (Henault-Brunet and colleagues 2026).'),
    spin: null,
    spinNote: 'Not measured. No gas is known to be falling into it whose light could show the spin.',
    distance: val(5.43, 'kpc', 'haberle2024', 'measured', 0.05, 0.05, 'The distance to the cluster, as the paper takes it from Baumgardt and Vasiliev (2021).'),
    method: 'star-motions',
    blurb: 'The star cluster Omega Centauri, about 17,700 light years away, holds stars moving too fast to stay unless something heavy holds them: a black hole of at least 8,200 solar masses, more likely several times that. A rare intermediate-mass black hole.',
  },
  {
    id: 'ngc-4258',
    name: 'NGC 4258',
    aka: [],
    kind: 'supermassive',
    // Reid, Pesce and Riess 2019, table 2: M_BH = 3.98 +/- 0.04 (10^7 M_sun).
    mass: val(3.98e7, 'msun', 'reid2019', 'measured', 0.04e7, 0.04e7, 'From the motions of water masers in a thin disk around the hole, fitted with the distance.'),
    spin: null,
    spinNote: 'Not measured.',
    // Reid, Pesce and Riess 2019, abstract: 7.576 +/- 0.082 (stat.) +/- 0.076 (sys.) Mpc.
    distance: val(7.576, 'Mpc', 'reid2019', 'measured', 0.112, 0.112, 'The statistical (0.082) and systematic (0.076) uncertainties combined. One of the most precise distances to another galaxy, a rung of the ladder that measures the expansion of the universe.'),
    inclination: val(87.05, 'deg', 'reid2019', 'measured', 0.09, 0.09, 'Inclination of the disk of masers, measured 6.1 thousandths of an arcsecond, about 0.2 pc, from the hole: we see it almost edge on. The disk is warped.'),
    method: 'maser',
    blurb: 'A galaxy about 25 million light years away where water molecules in a thin disk round the black hole shine like lasers (masers). Following them gives both the hole\'s mass, about 40 million solar masses, and the galaxy\'s distance, to about one and a half percent.',
  },
  {
    id: 'm31-star',
    name: 'M31*',
    aka: ['Andromeda\'s black hole', 'the black hole of the Andromeda galaxy', 'M31'],
    kind: 'supermassive',
    // Bender et al. 2005, section 7: M = 1.4 (+0.9, -0.3) x 10^8 M_sun; 1 sigma 1.1 to 2.3 x 10^8.
    mass: val(1.4e8, 'msun', 'bender2005', 'model-dependent', 0.9e8, 0.3e8, 'From a small disk of stars that orbits the hole, fitted with models of the disk. One sigma.'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(0.76, 'Mpc', 'bender2005', 'assumed', undefined, undefined, 'The distance scale the paper quotes for comparing earlier masses (Kormendy 2004); the paper\'s own conversion of angle to length implies about 0.78. No uncertainty given.'),
    inclination: val(55, 'deg', 'bender2005', 'model-dependent', 2, 2, 'Inclination of the disk of stars in the best-fitting model.'),
    method: 'star-motions',
    blurb: 'The black hole at the centre of the Andromeda galaxy, about 2.5 million light years away. It weighs about 140 million solar masses, measured from a small disk of stars that circles it.',
  },
  {
    id: 'ngc-1277',
    name: 'NGC 1277',
    aka: [],
    kind: 'supermassive',
    // Walsh et al. 2016, abstract: (4.9 +/- 1.6) x 10^9 M_sun (1 sigma).
    mass: val(4.9e9, 'msun', 'walsh2016', 'model-dependent', 1.6e9, 1.6e9, 'From models of the motions of the stars near the centre, seen with adaptive optics. One sigma, systematic uncertainties included; the fit alone gives +/-0.2 billion.'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(71, 'Mpc', 'walsh2016', 'assumed', undefined, undefined, 'Assumed in the paper from the galaxy\'s redshift, with a Hubble constant of 70.5 km/s/Mpc.'),
    method: 'star-motions',
    blurb: 'A galaxy about 230 million light years away whose black hole was claimed in 2012 to weigh 17 billion solar masses. Sharper spectra, taken with adaptive optics, later gave about 4.9 billion, about a third of that.',
  },
  {
    id: 'holm-15a',
    name: 'Holmberg 15A',
    aka: ['Holm 15A', 'the central galaxy of Abell 85'],
    kind: 'supermassive',
    // Mehrgan et al. 2019, abstract and table 1: (4.0 +/- 0.80) x 10^10 M_sun.
    mass: val(4.0e10, 'msun', 'mehrgan2019', 'model-dependent', 0.8e10, 0.8e10, 'From models of the motions of the stars in the galaxy\'s core. The uncertainty is the spread between the four quarters of the galaxy fitted separately. A 2025 paper (arXiv:2501.01493, not read for this build) reports about half this mass in its title.'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(252.8, 'Mpc', 'mehrgan2019', 'model-dependent', undefined, undefined, 'Luminosity distance from the redshift 0.055 and the Planck cosmology; the angular-diameter distance is 227.2 Mpc.'),
    redshift: val(0.055, '1', 'mehrgan2019', 'measured'),
    method: 'star-motions',
    blurb: 'A black hole of about 40 billion solar masses, weighed by the motions of the stars in the extreme core of Holm 15A, the central galaxy of the cluster Abell 85.',
  },
  {
    id: 'oj-287',
    name: 'OJ 287',
    aka: [],
    kind: 'supermassive',
    // Dey et al. 2018, table 2: m1 = 18348 x 10^6 M_sun +/- 7.92, chi1 = 0.381 +/- 0.004.
    mass: val(1.8348e10, 'msun', 'dey2018', 'model-dependent', 7.92e6, 7.92e6, 'Mass of the larger hole in one model of a pair of black holes, fitted to the timing of the blazar\'s flares. The uncertainty is the spread of the model\'s solutions, not of the model; the model is disputed.'),
    spin: val(0.381, '1', 'dey2018', 'model-dependent', 0.004, 0.004, 'Spin of the larger hole in the same model, from how the orbit turns and the flares are timed.'),
    spinNote: 'Found only within one model of the pair, which other astronomers dispute: a precursor flare one binary model predicted for 2021 was not seen (Komossa and colleagues 2023).',
    distance: val(1.6, 'Gpc', 'dey2018', 'model-dependent', undefined, undefined, 'Luminosity distance for the redshift 0.306.'),
    redshift: val(0.306, '1', 'dey2018', 'measured'),
    companion: {
      name: 'the smaller black hole of OJ 287',
      kind: 'blackhole',
      description: 'A second black hole of about 150 million solar masses, in the same model.',
      mass: val(1.5013e8, 'msun', 'dey2018', 'model-dependent', 0.25e6, 0.25e6, 'From the same model of the pair; the uncertainty is the spread of its solutions.'),
      period: val(12.062, 'yr', 'dey2018', 'model-dependent', 0.007, 0.007, 'As seen from the Earth, stretched by the expansion of the universe; at the source it is 12.062 / 1.306, about 9.24 years.'),
      periodIsObserved: true,
      eccentricity: val(0.657, '1', 'dey2018', 'model-dependent', 0.001, 0.001, 'From the same model of the pair; the uncertainty is the spread of its solutions.'),
    },
    method: 'flare-timing',
    blurb: 'A blazar: a galaxy whose jet points at us. In one model its flares are timed by a second black hole of about 150 million solar masses on a 12 year orbit round one of about 18 billion. The model is disputed.',
  },
  {
    id: 'asassn-14li',
    name: 'ASASSN-14li',
    aka: [],
    kind: 'supermassive',
    // Mockler, Guillochon and Ramirez-Ruiz 2019, table 2: M_h = 9 (+2, -3) x 10^6 M_sun (1 sigma).
    mass: val(9e6, 'msun', 'mockler2019', 'model-dependent', 2e6, 3e6, 'From a fit to how the light of the disrupted star rose and faded. The fit\'s systematic uncertainty is a further 0.2 in the logarithm. From the host galaxy\'s stars, about 1.7 million (Wevers and colleagues 2017; log 6.23 +/- 0.4).'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(90.3, 'Mpc', 'holoien2016', 'model-dependent', undefined, undefined, 'Luminosity distance for the redshift 0.0206, with a Hubble constant of 73 km/s/Mpc.'),
    redshift: val(0.0206, '1', 'holoien2016', 'measured'),
    disruption: {
      starMass: val(0.2, 'msun', 'mockler2019', 'model-dependent', 0.1, 0.1, 'From the light-curve fit; systematic uncertainty a further 0.66 in the logarithm.'),
      beta: val(0.9, '1', 'mockler2019', 'model-dependent', 0.15, 0.04, 'From the light-curve fit; systematic uncertainty a further 0.35.'),
      starRadius: val(0.217, 'rsun', 'mamajek2022', 'assumed', undefined, undefined, 'The radius of a main-sequence star of type M4.5 (0.184 solar masses), the table\'s row nearest 0.2: the fit\'s own relation of mass to radius is not printed.'),
      starTeff: val(3110, 'K', 'mamajek2022', 'assumed', undefined, undefined, 'The temperature of the same row.'),
      polytrope: 1.5,
      description: 'A small red dwarf, of about a fifth of a solar mass in the fit, whose gas behaves as a fully convective star\'s (adiabatic index 5/3).',
    },
    method: 'light-curve',
    blurb: 'A star torn apart by a black hole of about 9 million solar masses in a galaxy about 290 million light years away, seen in 2014. A fit to how its light rose and faded gives a star of about a fifth of a solar mass that passed close to the distance at which it comes apart.',
  },
  {
    id: 'at2018hyz',
    name: 'AT2018hyz',
    aka: ['AT 2018hyz'],
    kind: 'supermassive',
    // Gomez et al. 2020, table 2 (all data): log M_BH = 6.72 +/- 0.04; 10^6.72 = 5.25e6, computed here.
    mass: val(5.25e6, 'msun', 'gomez2020', 'model-dependent', 0.51e6, 0.46e6, 'From a fit to how the light of the disrupted star rose and faded: log10 6.72 +/- 0.04, converted here. The fit\'s systematic uncertainty is a further 0.2 in the logarithm.'),
    spin: null,
    spinNote: 'Not measured.',
    distance: val(205, 'Mpc', 'gomez2020', 'model-dependent', undefined, undefined, 'Luminosity distance for the redshift 0.04573, with a Hubble constant of 69.3 km/s/Mpc.'),
    redshift: val(0.04573, '1', 'gomez2020', 'measured'),
    disruption: {
      starMass: val(0.1, 'msun', 'gomez2020', 'model-dependent', 0.002, 0.001, 'From the light-curve fit; systematic uncertainty a further 0.66 in the logarithm.'),
      beta: val(0.61, '1', 'gomez2020', 'model-dependent', 0.01, 0.03, 'From the light-curve fit; systematic uncertainty a further 0.35. Below about 1 the star is only partly torn apart.'),
      impactParameter: val(0.39, '1', 'gomez2020', 'model-dependent', 0.03, 0.03, 'The fit\'s scaled impact parameter: 1 is a full disruption, 0 none.'),
      starRadius: val(0.137, 'rsun', 'mamajek2022', 'assumed', undefined, undefined, 'The radius of a main-sequence star of type M6 (0.102 solar masses): the fit\'s own relation of mass to radius is not printed.'),
      starTeff: val(2810, 'K', 'mamajek2022', 'assumed', undefined, undefined, 'The temperature of the same row.'),
      polytrope: 1.5,
      description: 'A red dwarf of about a tenth of a solar mass. Index 1.5 is this build\'s rule for a star that convects all the way through; the paper does not name one.',
    },
    method: 'light-curve',
    blurb: 'A star of about a tenth of a solar mass partly torn apart by a black hole of about 5 million solar masses, about 670 million light years away, seen in 2018. The fit to its light says the star did not come close enough to be torn apart completely.',
  },
  {
    id: 'gw190814',
    name: 'GW190814',
    aka: [],
    kind: 'merger',
    // Abbott et al. 2020 (GW190814), table 1, combined column; 90 percent credible intervals.
    mass: val(25.6, 'msun', 'abbott2020-gw190814', 'model-dependent', 1.1, 0.9, `Mass of the hole left by the merger. ${CI90}`),
    spin: val(0.28, '1', 'abbott2020-gw190814', 'model-dependent', 0.02, 0.02, `Spin of the hole left by the merger. ${CI90}`),
    spinNote: 'The spin of the remnant. The big hole spun slowly before the merger: at most 0.07.',
    distance: val(241, 'Mpc', 'abbott2020-gw190814', 'measured', 41, 45, `Luminosity distance. ${CI90}`),
    redshift: val(0.053, '1', 'abbott2020-gw190814', 'model-dependent', 0.009, 0.01, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(23.2, 'msun', 'abbott2020-gw190814', 'measured', 1.1, 1.0, CI90),
        spin: null,
        spinNote: 'At most 0.07 (90 percent upper bound).',
      },
      secondary: {
        mass: val(2.59, 'msun', 'abbott2020-gw190814', 'measured', 0.08, 0.09, `${CI90} Either the lightest black hole or the heaviest neutron star known in such a pair; the paper cannot tell which.`),
        spin: null,
        spinNote: 'Not measured.',
      },
      effectiveSpin: val(-0.002, '1', 'abbott2020-gw190814', 'measured', 0.06, 0.061, CI90),
      remnant: {
        mass: val(25.6, 'msun', 'abbott2020-gw190814', 'model-dependent', 1.1, 0.9, CI90),
        spin: val(0.28, '1', 'abbott2020-gw190814', 'model-dependent', 0.02, 0.02, CI90),
      },
      redshift: val(0.053, '1', 'abbott2020-gw190814', 'model-dependent', 0.009, 0.01, CI90),
    },
    method: 'waveform',
    blurb: 'A black hole of about 23 solar masses that swallowed an object of 2.6 solar masses about 800 million light years away, heard on 14 August 2019. The small one is either the lightest black hole or the heaviest neutron star known in such a pair: nobody can yet say which.',
  },
  {
    id: 'gw170104',
    name: 'GW170104',
    aka: [],
    kind: 'merger',
    // GWTC-1 (Abbott et al. 2019), table III, row GW170104; 90 percent credible intervals.
    mass: val(48.9, 'msun', 'gwtc1', 'model-dependent', 5.1, 4.0, `Mass of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spin: val(0.66, '1', 'gwtc1', 'model-dependent', 0.08, 0.11, `Spin of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spinNote: 'The spin of the remnant. The spins of the two holes before the merger were poorly measured; both lined up with the orbit is disfavoured (Abbott et al. 2017).',
    distance: val(990, 'Mpc', 'gwtc1', 'measured', 440, 430, `Luminosity distance. ${CI90}`),
    redshift: val(0.2, '1', 'gwtc1', 'model-dependent', 0.08, 0.08, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(30.8, 'msun', 'gwtc1', 'measured', 7.3, 5.6, CI90),
        spin: null,
        spinNote: 'Not measured on its own: at most 0.84 (90 percent upper bound; Abbott et al. 2017).',
      },
      secondary: {
        mass: val(20.0, 'msun', 'gwtc1', 'measured', 4.9, 4.6, CI90),
        spin: null,
        spinNote: 'Not measured on its own: at most 0.88 (90 percent upper bound; Abbott et al. 2017).',
      },
      effectiveSpin: val(-0.04, '1', 'gwtc1', 'measured', 0.17, 0.21, CI90),
      remnant: {
        mass: val(48.9, 'msun', 'gwtc1', 'model-dependent', 5.1, 4.0, CI90),
        spin: val(0.66, '1', 'gwtc1', 'model-dependent', 0.08, 0.11, CI90),
      },
      radiatedEnergy: val(2.2, 'msun', 'gwtc1', 'model-dependent', 0.5, 0.5, `Energy carried off by the waves, as a mass. ${CI90}`),
      peakLuminosity: val(3.3e56, 'erg/s', 'gwtc1', 'model-dependent', 0.6e56, 1.0e56, CI90),
      redshift: val(0.2, '1', 'gwtc1', 'model-dependent', 0.08, 0.08, CI90),
    },
    method: 'waveform',
    blurb: 'Two black holes of about 31 and 20 solar masses that merged about 3 billion light years away, heard on 4 January 2017. About two solar masses left as gravitational waves.',
  },
  // T09 Rev 4 (backlog C1, the rest): an unequal pair and the two neutron star and black hole
  // mergers. GW170817's pair is left out: its remnant is not known to be a black hole, and this
  // build has no neutron star to show.
  {
    id: 'gw190412',
    name: 'GW190412',
    aka: [],
    kind: 'merger',
    // Abbott et al. 2020 (GW190412), table II, "Combined" column (two precessing waveform models
    // with higher multipoles, equal weight); 90 percent credible intervals.
    mass: val(37.3, 'msun', 'abbott2020-gw190412', 'model-dependent', 3.8, 4.0, `Mass of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spin: val(0.67, '1', 'abbott2020-gw190412', 'model-dependent', 0.06, 0.05, `Spin of the hole left by the merger, from fits to numerical relativity. ${CI90}`),
    spinNote: 'The spin of the remnant. The larger hole spun before the merger too, at between about 0.22 and 0.60: one of the first spins of a merging hole told apart from zero.',
    distance: val(740, 'Mpc', 'abbott2020-gw190412', 'measured', 130, 160, `Luminosity distance. ${CI90}`),
    redshift: val(0.15, '1', 'abbott2020-gw190412', 'model-dependent', 0.03, 0.03, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(30.1, 'msun', 'abbott2020-gw190412', 'measured', 4.6, 5.3, CI90),
        spin: val(0.44, '1', 'abbott2020-gw190412', 'measured', 0.16, 0.22, `${CI90} The abstract gives it as between 0.22 and 0.60.`),
      },
      secondary: {
        mass: val(8.3, 'msun', 'abbott2020-gw190412', 'measured', 1.6, 0.9, CI90),
        spin: null,
        spinNote: 'Not measured: the small hole\'s spin leaves too faint a mark on the waves.',
      },
      effectiveSpin: val(0.25, '1', 'abbott2020-gw190412', 'measured', 0.08, 0.11, CI90),
      remnant: {
        mass: val(37.3, 'msun', 'abbott2020-gw190412', 'model-dependent', 3.8, 4.0, CI90),
        spin: val(0.67, '1', 'abbott2020-gw190412', 'model-dependent', 0.06, 0.05, CI90),
      },
      redshift: val(0.15, '1', 'abbott2020-gw190412', 'model-dependent', 0.03, 0.03, CI90),
    },
    method: 'waveform',
    blurb: 'A black hole of about 30 solar masses that swallowed one of about 8, some 2.4 billion light years away, heard on 12 April 2019. The first clearly unequal pair: its waves carried a measurable tone above the main one, at one and a half times its pitch. This build\'s sound plays it as a second voice in the last orbits; the wave pictures show the main tone only.',
  },
  {
    id: 'gw200105',
    name: 'GW200105',
    aka: ['GW200105_162426'],
    kind: 'merger',
    // GWTC-3 (Abbott et al. 2023), table IV, row GW200105_162426; 90 percent credible intervals.
    mass: val(10.8, 'msun', 'gwtc3', 'model-dependent', 1.5, 1.4, `Mass of the hole left by the merger. The catalogue computes it with fits made for two merging black holes. ${CI90}`),
    spin: val(0.43, '1', 'gwtc3', 'model-dependent', 0.05, 0.02, `Spin of the hole left by the merger, from the same fits. ${CI90}`),
    spinNote: 'The spin of the remnant, from fits made for two black holes: the catalogue quotes every event with waveforms for black-hole pairs. The black hole spun slowly, if at all, before the merger.',
    distance: val(0.27, 'Gpc', 'gwtc3', 'measured', 0.12, 0.11, `Luminosity distance. ${CI90}`),
    redshift: val(0.06, '1', 'gwtc3', 'model-dependent', 0.02, 0.02, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(9.1, 'msun', 'gwtc3', 'measured', 1.7, 1.7, CI90),
        spin: val(0.08, '1', 'abbott2021-nsbh', 'measured', 0.22, 0.08, `${CI90} From the discovery paper (table 2, high-spin prior): consistent with zero, below 0.23 at 90 percent, its direction unknown.`),
      },
      secondary: {
        mass: val(1.91, 'msun', 'gwtc3', 'measured', 0.33, 0.24, CI90),
        spin: null,
        spinNote: 'Not measured: the waves do not constrain it.',
        kind: 'neutron-star',
        kindNote: 'Most likely a neutron star, by its mass alone: 89 to 96 percent likely to be below the heaviest a neutron star can be (Abbott et al. 2021). No sign of its matter was seen in the waves and no light was seen, as expected this far away; a light black hole is not ruled out.',
      },
      effectiveSpin: val(0, '1', 'gwtc3', 'measured', 0.13, 0.18, CI90),
      remnant: {
        mass: val(10.8, 'msun', 'gwtc3', 'model-dependent', 1.5, 1.4, CI90),
        spin: val(0.43, '1', 'gwtc3', 'model-dependent', 0.05, 0.02, CI90),
      },
      redshift: val(0.06, '1', 'gwtc3', 'model-dependent', 0.02, 0.02, CI90),
    },
    method: 'waveform',
    blurb: 'A black hole of about 9 solar masses that swallowed an object of about 1.9, most likely a neutron star, about 900 million light years away, heard on 5 January 2020. Only one detector heard it clearly, so its confidence is hard to state, but nothing like it appears in the noise.',
  },
  {
    id: 'gw200115',
    name: 'GW200115',
    aka: ['GW200115_042309'],
    kind: 'merger',
    // GWTC-3 (Abbott et al. 2023), table IV, row GW200115_042309; 90 percent credible intervals.
    mass: val(7.2, 'msun', 'gwtc3', 'model-dependent', 1.8, 1.7, `Mass of the hole left by the merger. The catalogue computes it with fits made for two merging black holes. ${CI90}`),
    spin: val(0.42, '1', 'gwtc3', 'model-dependent', 0.09, 0.04, `Spin of the hole left by the merger, from the same fits. ${CI90}`),
    spinNote: 'The spin of the remnant, from fits made for two black holes: the catalogue quotes every event with waveforms for black-hole pairs. The black hole\'s own spin before the merger probably pointed partly against the orbit.',
    distance: val(0.29, 'Gpc', 'gwtc3', 'measured', 0.15, 0.1, `Luminosity distance. ${CI90}`),
    redshift: val(0.06, '1', 'gwtc3', 'model-dependent', 0.03, 0.02, `From the distance and an assumed cosmology. ${CI90}`),
    merger: {
      primary: {
        mass: val(5.9, 'msun', 'gwtc3', 'measured', 2.0, 2.5, `${CI90} About a 29 percent chance that it is below 5 solar masses, in the gap where few black holes are known.`),
        spin: val(0.33, '1', 'abbott2021-nsbh', 'measured', 0.48, 0.29, `${CI90} From the discovery paper (table 2, high-spin prior). Its part along the orbit's axis is negative at 88 percent probability: the spin was tilted against the orbit.`),
      },
      secondary: {
        mass: val(1.44, 'msun', 'gwtc3', 'measured', 0.85, 0.28, CI90),
        spin: null,
        spinNote: 'Not measured: the waves do not constrain it.',
        kind: 'neutron-star',
        kindNote: 'Most likely a neutron star, by its mass alone: 87 to 98 percent likely to be below the heaviest a neutron star can be (Abbott et al. 2021). No sign of its matter was seen in the waves and no light was seen, as expected this far away; a light black hole is not ruled out.',
      },
      effectiveSpin: val(-0.15, '1', 'gwtc3', 'measured', 0.23, 0.42, CI90),
      remnant: {
        mass: val(7.2, 'msun', 'gwtc3', 'model-dependent', 1.8, 1.7, CI90),
        spin: val(0.42, '1', 'gwtc3', 'model-dependent', 0.09, 0.04, CI90),
      },
      redshift: val(0.06, '1', 'gwtc3', 'model-dependent', 0.03, 0.02, CI90),
    },
    method: 'waveform',
    blurb: 'A black hole of about 6 solar masses that swallowed an object of about 1.4, most likely a neutron star, about 950 million light years away, heard on 15 January 2020 by three detectors. With GW200105 ten days before, the first sure sighting of a neutron star and black hole pair.',
  },
];
