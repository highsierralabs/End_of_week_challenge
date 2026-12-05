// The notes on the data: how each kind of measurement behind the catalogue is made, why spin
// is so often unknown, and what the solar system and star tables are and are not.
//
// The one thing to know before changing anything: the registry (src/registry/notes.ts) finds
// this file by its name and loads it into every build, so it must export `notes` and every id
// must be unique across the whole build. A statement of fact here is one the cited source
// makes; a number here is in the ledger of data-src/SOURCES.md.

import { type PhysicsNote } from '../contracts/notes';
import { asNoteSource } from './sources';

const cite = (...keys: string[]): PhysicsNote['sources'] => keys.map(asNoteSource);

export const notes: PhysicsNote[] = [
  {
    id: 'data-where-numbers-come-from',
    feature: 'data',
    title: 'Where the numbers come from',
    order: 0,
    body: [
      'Every mass, spin and distance in the catalogue was read from a published paper or a public catalogue, and carries its uncertainty and its source. Nothing was filled in from memory.',
      'Each value is marked as one of these:\n- *measured*: read off the sky, with an uncertainty.\n- *model-dependent*: it follows from a measurement only through a model, such as a model of a gas disk or of a merger.\n- *lower limit*: the true value is at least this.\n- *assumed*: chosen, not measured.\n- *unverified*: not yet checked against its source.',
      'Where nobody has measured a quantity, the catalogue says so and leaves it empty. That happens most often with spin.',
    ].join('\n\n'),
    approximations: [
      'A hole whose spin is unknown has no spin in the catalogue; a scene that uses it has to pick one, and that pick is a placeholder, not a measurement.',
      'A value with two-sided uncertainty is shown by its middle value; the true value may sit anywhere in the range.',
    ],
    sources: [],
  },
  {
    id: 'data-stellar-orbits',
    feature: 'data',
    title: 'Weighing a black hole by the stars around it',
    order: 1,
    body: [
      'Stars circle the black hole at the centre of our galaxy, Sagittarius A*. The star S2 goes round in 16 years on a stretched orbit and passes within about 120 times the distance from the Earth to the Sun.',
      'The size of an orbit and the time it takes give the mass at its focus: that is Kepler\'s third law. The size on the sky is an angle, so the distance is needed too. It comes from the same star: its spectrum gives its speed toward us in kilometres per second, and comparing that with its motion on the sky as an angle fixes how far away it is.',
      'Fitting four stars at once gives about 4.3 million solar masses to about a quarter of a percent, at about 8,280 parsecs. S2\'s orbit also turns slowly in its own plane, by the amount general relativity predicts.',
    ].join('\n\n'),
    approximations: [
      'The stars in the catalogue come from two papers that fitted slightly different masses and distances for the hole; a scene uses one mass for all of them, so their periods are off by about a percent.',
      'A star\'s listed orbit is the simple ellipse that touches its true path at one moment; the true path slowly turns.',
    ],
    sources: cite('gravity2022', 'gillessen2017'),
  },
  {
    id: 'data-shadow',
    feature: 'data',
    title: 'Weighing a black hole by its shadow',
    order: 2,
    body: [
      'Light that passes close to a black hole is bent into a ring around a dark middle, the shadow. For a hole of a given mass the shadow is between 9.6 and 10.4 times G M / c^2 across, whatever the spin and the viewing angle. So the ring\'s size on the sky gives the mass divided by the distance.',
      'For M87* the ring is 42 millionths of an arcsecond across. Turning the ring\'s size into the shadow\'s takes simulations of the glowing gas, which is where most of the uncertainty comes from. With the galaxy\'s distance, 16.8 million parsecs, the mass comes out at 6.5 billion solar masses, give or take 0.7 billion.',
      'For Sagittarius A* the ring is about 52 millionths of an arcsecond across, the size expected from the mass the stars give.',
    ].join('\n\n'),
    approximations: [
      'The picture this build draws of M87* and Sagittarius A* uses a thin, steady disk, not the thick, turbulent gas of the real sources, so it resembles the telescope images only in the size of the ring.',
    ],
    sources: cite('eht2019-m87-vi', 'eht2022-sgra-i'),
  },
  {
    id: 'data-companion',
    feature: 'data',
    title: 'Weighing a black hole by its companion star',
    order: 3,
    body: [
      'Many black holes of a few to a few tens of solar masses have a star in orbit around them. The star\'s spectrum shifts back and forth as it circles; the size of the shift and the period give a lowest possible mass for the unseen partner.',
      'To get the true mass the tilt of the orbit is needed. For close pairs it comes from the star\'s brightness, which varies as its stretched shape turns. For the wide pairs found by the Gaia satellite it comes from the star\'s small loop on the sky, which shows the orbit\'s shape directly.',
      'The distance matters as well. Cygnus X-1 was thought to hold a hole of about 15 solar masses until a better parallax moved it from 1.86 to 2.22 thousand parsecs away; the star then had to be bigger, and the hole came out at 21 solar masses.',
    ].join('\n\n'),
    approximations: [
      'The companion orbits listed are single ellipses; the build does not model the gas that flows from star to hole in the close pairs.',
    ],
    sources: cite('miller-jones2021', 'khargharia2010', 'miller-jones2009', 'reid2014', 'el-badry2023a', 'el-badry2023b', 'gaia2024-bh3', 'cantrell2010', 'orosz2014', 'orosz2007', 'ramachandran2022', 'liu2008'),
  },
  {
    id: 'data-waveform',
    feature: 'data',
    title: 'Weighing black holes by their gravitational waves',
    order: 4,
    body: [
      'When two black holes spiral together, the pitch of the gravitational wave rises as they close in. How fast it rises gives the masses, and how loud the wave is, compared with how loud such a pair must be, gives the distance.',
      'The masses measured at the detector are stretched by the expansion of the universe; dividing by one plus the redshift gives the masses at the source, which are the ones listed. The redshift itself comes from the distance and a model of the universe\'s expansion.',
      'The mass and spin of the hole that is left are not seen directly. They are worked out from the masses and spins of the pair, using formulas fitted to computer solutions of Einstein\'s equations. The ranges quoted for these events are wider than for other entries: they hold the true value with 90 percent probability, not 68.',
    ].join('\n\n'),
    approximations: [
      'A merger scene starts from the middle values of the published masses; any pair within the published ranges fits the signal about as well.',
      'For GW190521 a later re-analysis of the same signal gives a heavier first hole and a lighter second one; the catalogue lists the discovery paper\'s values.',
      'The smaller body of GW190814, 2.6 solar masses, may be a neutron star rather than a black hole: the signal cannot tell.',
    ],
    sources: cite('abbott2016-gw150914', 'gwtc1', 'abbott2020-gw190521', 'abbott2020-gw190814', 'abbott2017-gw170104', 'gwosc'),
  },
  {
    id: 'data-line-width',
    feature: 'data',
    title: 'Estimating the mass of a distant quasar',
    order: 5,
    body: [
      'For a quasar billions of light years away there are no orbits to follow. The mass is estimated from one spectrum: the width of an emission line shows how fast gas moves near the hole, and the quasar\'s brightness is used to guess how far from the hole that gas is, by a rule calibrated on nearby galaxies.',
      'For TON 618 this gives about 66 billion solar masses. The paper gives no uncertainty, and its two ways of measuring the same line\'s width differ enough to double the mass. Read the value as tens of billions of solar masses.',
    ].join('\n\n'),
    approximations: [
      'The distance listed for TON 618 was computed for this build from its redshift and the expansion model the paper uses.',
    ],
    sources: cite('shemmer2004'),
  },
  {
    id: 'data-spin',
    feature: 'data',
    title: 'Why spin is so often unknown',
    order: 6,
    body: [
      'Mass is felt far away: a star a thousand times farther out than the horizon still orbits according to the hole\'s mass. Spin changes things only very close in. Even the size of the shadow changes by no more than about 4 percent between no spin and the most spin possible.',
      'The usual way to measure spin needs a disk of gas. The disk\'s inner edge sits at the closest stable orbit, which moves from 6 to 1 times G M / c^2 as the spin goes from none to the most possible, and a closer edge means a hotter disk. Reading that from the disk\'s X-ray spectrum needs the mass, the distance and the tilt, and it trusts a model of the disk. That is how the high spins of Cygnus X-1 and GRS 1915+105 were found, and why they are marked as model-dependent or as a lower limit. The same method finds A0620-00 and LMC X-3 spinning slowly, at about 0.1 and 0.2.',
      'A quiet hole with no disk, like the three found by Gaia, gives no such handle, and its spin is simply not known. For Sagittarius A* and M87* the images rule some spins out but do not give a value. In a merger the wave fixes one combination of the two spins far better than either spin alone.',
    ].join('\n\n'),
    approximations: [
      'The simulation caps spin at 0.998 of the largest possible value, so Cygnus X-1, whose published lower limit is 0.9985, is run at the cap.',
    ],
    sources: cite('miller-jones2021', 'zhao2021', 'reid2014', 'gou2010', 'steiner2014', 'eht2019-m87-vi', 'eht2022-sgra-i'),
  },
  {
    id: 'data-star-motions',
    feature: 'data',
    title: 'Weighing a black hole by the motions of many stars',
    order: 7,
    body: [
      'In other galaxies single stars cannot be followed round a hole. Their light blends, and the spectrum shows how fast the stars near the centre move as a crowd. Computer models of the galaxy, with and without a black hole, are fitted to those motions and to the galaxy\'s light; the hole\'s mass is the one the best models need. That is how M31*, NGC 1277 and Holmberg 15A were weighed.',
      'In the star cluster Omega Centauri, images taken years apart follow single stars. A few near the centre move faster than the cluster could hold without a black hole, so their speed sets a least mass: at least about 8,200 solar masses, more with the stars\' accelerations.',
    ].join('\n\n'),
    approximations: [
      'These masses depend on the models of the galaxy\'s stars and of its dark matter, and on the distance; repeated with better spectra, NGC 1277\'s fell to about a third of its first value.',
      'The scene of Omega Centauri\'s hole uses the least mass, 8,200 solar masses; the true mass is probably several times that.',
    ],
    sources: cite('bender2005', 'walsh2016', 'mehrgan2019', 'haberle2024', 'henault-brunet2026'),
  },
  {
    id: 'data-maser',
    feature: 'data',
    title: 'Weighing a black hole by its masers',
    order: 8,
    body: [
      'In the galaxy NGC 4258 water molecules in a thin disk round the hole amplify microwaves like a laser: a maser. Radio telescopes spread across the Earth locate each bright spot, and its spectrum gives its speed.',
      'The disk turns as the planets do, faster close in, exactly as a single central mass requires. The speeds give the mass, about 40 million solar masses, and the slow drift of the spots across the sky, against their change of speed, gives the galaxy\'s distance to about one and a half percent.',
    ].join('\n\n'),
    approximations: [
      'The maser disk is warped; its tilt, 87 degrees, is the one measured at one radius, and the scene uses it for its whole thin disk.',
    ],
    sources: cite('reid2019'),
  },
  {
    id: 'data-flare-timing',
    feature: 'data',
    title: 'Weighing a pair of black holes by the timing of flares',
    order: 9,
    body: [
      'The blazar OJ 287 brightens in flares whose dates one model explains with a pair of black holes: a smaller hole on a stretched 12 year orbit round a larger one, whose orbit turns by about 39 degrees a turn as general relativity requires. Fitting the dates of the flares gives the masses, about 18 billion and 150 million solar masses, and even a spin for the larger hole, 0.38.',
    ].join('\n\n'),
    approximations: [
      'The masses and spin hold only if the model is right, and the small uncertainties quoted are the spread of the model\'s solutions. Other astronomers dispute it: a precursor flare the model predicted for 2021 was not seen.',
      'The 12 year period is as seen from the Earth; at the source it is about 9.2 years, and the scene uses that.',
    ],
    sources: cite('dey2018', 'komossa2023'),
  },
  {
    id: 'data-light-curve',
    feature: 'data',
    title: 'Weighing a black hole by a star it tore apart',
    order: 10,
    body: [
      'When a star passes too close to a black hole of a few million solar masses it is torn apart, and about half its gas falls back and shines for months. How fast the light rises, how bright it gets and how fast it fades depend on the hole\'s mass, the star\'s mass and how deep the star went. A fit to the light curve gives all three.',
      'For ASASSN-14li the fit gives a hole of about 9 million solar masses and a star of about 0.2; for AT2018hyz a hole of about 5 million and a star of a tenth of a solar mass, on a pass too wide to destroy it completely.',
    ].join('\n\n'),
    approximations: [
      'The fits\' systematic uncertainties are large: a factor of about 1.6 in the hole\'s mass and of about 4.6 in the star\'s. Weighing the same holes by their galaxies\' stars gives masses several times smaller.',
      'The fits do not print the size of the star they assume; the scenes use a main-sequence star of about the fitted mass from a standard table.',
    ],
    sources: cite('mockler2019', 'gomez2020', 'holoien2016', 'wevers2017', 'short2020', 'mamajek2022'),
  },
  {
    id: 'data-solar-system',
    feature: 'data',
    title: 'Where the planets are',
    order: 11,
    body: [
      'The planets are placed with the Jet Propulsion Laboratory\'s approximate formulae: six numbers that describe each orbit in the year 2000, and how each number drifts per century. They are meant for 1800 to 2050.',
      'They are approximate on purpose. In that span the positions are good to about 15 arcseconds for Mercury and about 600 arcseconds, a sixth of a degree, for Saturn. Once a scene starts, the planets move under the simulation\'s own gravity, not by the formulae.',
      'The row for the Earth is really the balance point of the Earth and the Moon. Pluto is no longer in the laboratory\'s table; its numbers are from the same table as it stood in 2018.',
    ].join('\n\n'),
    approximations: [
      'Starting speeds come from each orbit\'s ellipse on the starting day and leave out the slow drift of the orbit itself, a few parts in a million.',
      'Each planet carries the mass of its moons, because the formulae place the balance point of each planet with its moons. A planet you throw uses the mass of the planet alone where that is known separately.',
      'For Uranus, Neptune and Pluto the formulae give the place relative to the balance point of the whole solar system more closely than relative to the Sun, which itself strays about a million kilometres from that point; this build takes them as places relative to the Sun all the same, as the laboratory describes them.',
      'The colours of the planets were chosen by hand.',
    ],
    sources: cite('jpl-approx-pos', 'jpl-approx-pos-2018', 'jpl-astro-par', 'jpl-phys-par', 'iau2015-b3'),
  },
  {
    id: 'data-star-types',
    feature: 'data',
    title: 'The stars you can throw',
    order: 12,
    body: [
      'The ordinary stars, from hot blue to cool red, use the average mass, radius and temperature of their spectral type from a standard table. Real stars of one type are spread around the average.',
      'The red giant, the red supergiant and the white dwarf are three real stars standing in for their kind: Arcturus, Betelgeuse and Sirius B. The brown dwarf\'s size and temperature are from the table; its mass is a round number chosen for this build.',
    ].join('\n\n'),
    approximations: [
      'When a star is torn apart it is modelled as a ball of gas with one of two standard density profiles (polytropes of index 1.5 or 3); which one each type gets is a choice of this build.',
    ],
    sources: cite('mamajek2022', 'ramirez2011', 'joyce2020', 'bond2017'),
  },
  {
    id: 'data-moons',
    feature: 'data',
    title: 'Where the moons are',
    order: 13,
    body: [
      'The Moon and the larger moons of Jupiter and Saturn are placed where the Jet Propulsion Laboratory\'s Horizons system puts them at noon on 4 December 2026, the day the solar-system scenes start. Horizons computes each place from an ephemeris: DE441 for the Moon, JUP365 for Jupiter\'s moons and SAT441 for Saturn\'s.',
      'Their masses are the mass parameters G M the same replies list. The planets\' table gives each planet together with its moons, so in a scene with moons the planet is given that total less its moons, which leaves the smaller moons inside it.',
    ].join('\n\n'),
    approximations: [
      'The moons are known only on the one starting day: a scene with moons cannot start on another date.',
      'Each moon starts relative to the planet\'s centre as the ephemeris gives it, while the planet\'s own place comes from the simple formulae; the system\'s balance point is kept where those formulae put it.',
      'The colours of the moons were chosen by hand.',
    ],
    sources: cite('jpl-horizons-moons', 'jpl-astro-par'),
  },
  {
    id: 'data-exoplanets',
    feature: 'data',
    title: 'How planets of other stars are weighed',
    order: 14,
    body: [
      'A planet crossing its star dims it a little: the depth of the dip gives the planet\'s size compared with the star\'s, and the time between dips its year. That is how the planets of TRAPPIST-1, WASP-12 and Kepler-16 were found and measured.',
      'Weighing them takes something more. WASP-12 b pulls its star round in a small circle, and the star\'s light shifts back and forth in colour with it. The seven planets of TRAPPIST-1 are too small for that; instead they nudge each other, so each crosses its star a little early or late, and the pattern of those shifts gives their masses. Kepler-16\'s two stars eclipse each other, and the planet\'s pull shifts the times of those eclipses by about a minute: with the eclipses of both stars by the planet, that weighs all three bodies at once.',
      'The masses that come out are measured relative to the star\'s, so a star whose own mass is estimated from models carries that uncertainty into its planets.',
    ].join('\n\n'),
    approximations: [
      'Each value is the central one of its paper\'s fit; the uncertainties are shown with the values but not used in the scenes.',
      'Kepler-16\'s smaller star has no temperature in its paper; an ordinary star of its mass gives the one used.',
    ],
    sources: cite('agol2021', 'collins2017', 'yee2020', 'doyle2011', 'mamajek2022'),
  },
];
