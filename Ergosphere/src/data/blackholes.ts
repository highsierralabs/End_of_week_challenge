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
];
