// What the visitor is told about how bodies move: the integrator, the three laws of gravity and
// where each is used, and what each leaves out (architecture.md section 5.10). The notes panel
// (plan T18) collects this file by its name.
//
// The one thing to know before changing anything: every number in these texts is one that a test
// in tests/physics/nbody measures or asserts. Change the physics and the test, and the sentence
// here must change with them. Text is plain: `*emphasis*` and lines starting with "- " are the
// only markup.
import { type PhysicsNote, type Source } from '../../contracts/notes';
import { lawWeights } from '../../contracts/physics';

const REIN_SPIEGEL: Source = {
  cite: 'Rein and Spiegel 2015',
  where: 'IAS15: a fast, adaptive, high-order integrator for gravitational dynamics, accurate to machine precision over a billion orbits. Monthly Notices of the Royal Astronomical Society 446, 1424',
  doi: '10.1093/mnras/stu2164',
  arxiv: '1409.4779',
};
const BLANCHET: Source = {
  cite: 'Blanchet 2014, revised 2024',
  where: 'Post-Newtonian theory for gravitational waves. Living Reviews in Relativity 17, 2; revised as 27, 4',
  arxiv: '1310.1528',
};
const WILL: Source = {
  cite: 'Will 2014',
  where: 'The confrontation between general relativity and experiment. Living Reviews in Relativity 17, 4',
  doi: '10.12942/lrr-2014-4',
  arxiv: '1403.7377',
};
const WEISBERG_HUANG: Source = {
  cite: 'Weisberg and Huang 2016',
  where: 'Relativistic measurements from timing the binary pulsar PSR B1913+16. The Astrophysical Journal 829, 55',
  doi: '10.3847/0004-637X/829/1/55',
  arxiv: '1606.02744',
};
const GRAVITY_2020: Source = {
  cite: 'GRAVITY Collaboration 2020',
  where: 'Detection of the Schwarzschild precession in the orbit of the star S2 near the Galactic centre massive black hole. Astronomy and Astrophysics 636, L5',
  doi: '10.1051/0004-6361/202037813',
  arxiv: '2004.07187',
};
const BPT: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Rotating black holes: locally nonrotating frames, energy extraction, and scalar synchrotron radiation. The Astrophysical Journal 178, 347',
  url: 'https://ui.adsabs.harvard.edu/abs/1972ApJ...178..347B',
};
const KIDDER: Source = {
  cite: 'Kidder 1995',
  where: 'Coalescing binary systems of compact objects to (post)^5/2-Newtonian order. V. Spin effects. Physical Review D 52, 821',
  arxiv: 'gr-qc/9506022',
};
const CAMPANELLI: Source = {
  cite: 'Campanelli, Lousto and Zlochower 2006',
  where: 'Spinning-black-hole binaries: the orbital hang up',
  arxiv: 'gr-qc/0604012',
};
const HORIZONS: Source = {
  cite: 'Jet Propulsion Laboratory, Horizons system',
  where: 'Planetary ephemeris DE441, positions of the planets for 2000 and 2026',
  url: 'https://ssd.jpl.nasa.gov/horizons/',
};

/**
 * True while the contract hands a light body back to the corrected Newtonian law beyond a band
 * of radius. Rev 2 of plan T07 asks for the band to go; the text follows the rule as it is.
 */
const BANDED = lawWeights(0, 'probe', 1, 'blackhole', 1500).geodesic < 1;

/** What the join between the exact law and the others leaves out, as the rule stands. */
const JOIN: string[] = BANDED
  ? [
    'The exact law and the corrected Newtonian law describe positions in slightly different coordinates, which differ by about one gravitational radius, and are mixed between 1,000 and 2,000 gravitational radii from a hole. A body that passes through that band loses energy each time, from about 1 part in 10,000 of its orbital energy to a few parts in 1,000 for a very elongated orbit: a star that keeps passing there, such as S14 round the hole at the centre of our galaxy, slowly spirals in when it should not.',
  ]
  : [
    'The exact law describes positions in slightly different coordinates from the other laws, differing by about one gravitational radius (1.5 km for the Sun). So a planet given the same starting numbers round a star and round a hole of the same mass is on two very slightly different orbits: Mercury ends about 4 parts in 100,000 of its orbit apart after ten years.',
    'Where a body on the exact paths is also pulled by a third body, that pull is applied as if the coordinates were the same.',
  ];

export const notes: PhysicsNote[] = [
  {
    id: 'motion-not-sucked-in',
    feature: 'motion',
    title: 'Why a black hole does not suck things in',
    order: 10,
    body: [
      'From far away a black hole pulls exactly as a star of the same mass does. If the Sun were swapped for a black hole of one solar mass, the planets would carry on round it on the same orbits, in the dark.',
      'What is different is how close you can get. A star stops you at its surface. A black hole of the Sun\'s mass is about 6 km across, so you can go a hundred thousand times closer, and there gravity is strong in a way no star\'s ever is.',
      'Close in, orbits stop being safe. For a hole that does not spin, no circular orbit is stable inside three times the horizon\'s radius: nudge a body there and it spirals in. And a body falling from far away is caught only if it is aimed well enough to pass within about twice the horizon\'s radius. Miss by more than that and it swings round and leaves again.',
      'So to feed a black hole you have to aim, or lose energy somehow: by friction in a disk of gas, by a close pass of a third body, or by giving off gravitational waves.',
    ].join('\n\n'),
    approximations: [
      'The limits quoted (three and two times the horizon\'s radius) are for a hole without spin and a slow, light body; a spinning hole lets bodies moving the way it turns come closer.',
    ],
    sources: [BPT],
  },
  {
    id: 'motion-three-laws',
    feature: 'motion',
    title: 'Three laws of gravity, and where each is used',
    order: 20,
    body: [
      'Every body here is pulled by every other. Which law gives the pull depends on the pair.',
      '- *Newton\'s law*, for bodies far apart and slow: planets round a star, stars passing each other. It is the starting point for every pair.',
      `- *The exact path round a black hole*, for a body at least a thousand times lighter than a hole${BANDED ? ' and within about a thousand of the hole\'s gravitational radii of it' : ', at any distance from it'}. The body follows a geodesic of the spinning hole's spacetime: the innermost stable orbit, capture, and the dragging of orbits round by the hole's spin all come out of this one law, with nothing added by hand.`,
      '- *Relativistic corrections to Newton* (post-Newtonian terms), for every other pair where gravity is strong enough to notice: two black holes, two neutron stars, a planet close to its star. They turn orbits slowly round and, for close heavy pairs, drain the orbit\'s energy into gravitational waves.',
      'A probe is a test body under all three laws: it is pulled by everything and pulls on nothing, whatever mass it is given, so near a hole it always follows the exact path.',
      'Where the choice of law changes with distance, there is a band in which the two are mixed, so that nothing jumps as a body crosses over. A gravitational radius is the hole\'s mass written as a length, half the radius of the horizon of a hole that does not spin: 1.5 km for each solar mass.',
    ].join('\n\n'),
    approximations: [
      ...JOIN,
      'A light body and its hole move as a pair whose separation follows the exact path round a hole with the mass of both, each moving the other in proportion to its weight; whatever else the light body\'s own weight would do is left out, at most a part in a thousand of the relativistic effects.',
      'For a hole that is itself moving, the body\'s position and velocity are taken relative to the hole by plain subtraction, which is right only while the hole moves much slower than light.',
      'The relativistic corrections are worked out pair by pair; the parts that involve three bodies at once are left out.',
      'Gravity acts instantly between bodies; the delay of light-travel time appears only through the correction terms.',
      'Bodies are points: tides raised on one body by another do not change the orbits (stars are pulled apart by a separate model).',
      'Two ordinary bodies that overlap attract each other as if each were spread through a ball, so the pull stays finite until they are merged.',
    ],
    sources: [BLANCHET, BPT],
  },
  {
    id: 'motion-perihelion',
    feature: 'motion',
    title: 'Orbits that do not close',
    order: 30,
    body: [
      'Under Newton\'s law a lone planet retraces the same ellipse for ever. In general relativity the ellipse itself turns slowly in its own plane, in the direction the planet moves, so the point of closest approach creeps forward on every orbit.',
      'For Mercury the creep is about 43 arcseconds per century, a hundredth of a degree. It was the first thing Einstein\'s theory explained that Newton\'s could not. This simulation gives 42.98, the accepted value, with either of its two relativistic laws.',
      'Near a black hole the effect is large. The star S2 goes round the hole at the centre of our galaxy every 16 years, and its orbit turns by about 12 arcminutes each time, which has been measured. Closer still, an orbit can turn by a whole circle or more before the body moves out again.',
      'As a further check, the planets are started where the Jet Propulsion Laboratory\'s ephemeris has them on 1 January 2000 and run forward 27 years: all but one end within about 50 km of where the ephemeris has them, and Mercury does so only with the relativistic terms switched on.',
    ].join('\n\n'),
    approximations: [
      'The size of the turn per orbit is 6 pi G M / (c^2 a (1 - e^2)) only to first order; the simulation follows the equations themselves and for S2 differs from the formula by about 2 parts in 1,000.',
      'In the 27-year check the Earth and the Moon are one point, and end about 3,000 km off; asteroids and the Sun\'s slight flattening are left out.',
    ],
    sources: [WILL, GRAVITY_2020, HORIZONS],
  },
  {
    id: 'motion-post-newtonian',
    feature: 'motion',
    title: 'What a post-Newtonian term is',
    order: 40,
    body: [
      'Nobody has an exact formula for two bodies of similar mass in general relativity. What exists is a series: Newton\'s law first, then corrections that grow with the square of the bodies\' speed compared with light. Each step in the series is called a post-Newtonian order.',
      'This simulation uses four of them. The first and second orders turn orbits and shift their periods (see "Orbits that do not close"). The orders called two and a half and three and a half take energy away: they are the reaction of the orbit to the gravitational waves it sends out, and they are what makes two black holes spiral together.',
      'The decay is real and has been measured. Two neutron stars found in 1974, the Hulse-Taylor pulsar, circle each other in under eight hours, and their orbit shortens by 76 millionths of a second every year. The same pair simulated here loses time at the measured rate.',
      'The series works while the bodies are many gravitational radii apart. In the last few orbits before two holes merge the speeds approach that of light and the series fails; a separate model takes over there.',
    ].join('\n\n'),
    approximations: [
      'The series is cut off after the order three and a half. The terms that depend on the bodies\' spins are included only at their lowest order (see "Spinning holes turn each other").',
      'A circular pair of equal masses 50 gravitational radii apart closes at the published rate to within 1 percent. Closer than about 12 radii the highest order is faded out, because cut off there it would push the pair apart, and the last orbits before the merger model takes over are only roughly right, tens of percent too fast.',
      'The part of the wave reaction that depends on the orbit\'s whole past (the "tail") is put in by its formula for a circular orbit, whatever the orbit\'s shape.',
      'The mass carried away by the waves is not taken off the bodies during the inspiral.',
      'The formulas are those for a pair in its own centre-of-mass frame, used with plain differences of position and velocity; for a pair moving fast through the scene they are slightly off.',
    ],
    sources: [BLANCHET, WEISBERG_HUANG],
  },
  {
    id: 'motion-spins',
    feature: 'motion',
    title: 'Spinning holes turn each other',
    order: 45,
    body: [
      'A spinning black hole drags space round with it. Two spinning holes in orbit therefore pull on each other sideways as well as inwards, and three things follow, all of which this simulation computes.',
      '- *The spins turn.* Each hole\'s spin axis slowly wheels round, like a tilted top, driven by the orbit and by the other hole\'s spin. Its speed of spin never changes, only its direction.',
      '- *The orbit tilts and turns.* What the spins lose in one direction the orbit gains, so if the spins are not lined up with the orbit, the plane of the orbit itself wobbles round. The total, orbit plus spins, keeps pointing the same way. For one spinning hole the orbit and the spin turn round that total at the rate Kidder worked out in 1995, which the simulation matches to a few parts in 1,000 at 100 gravitational radii.',
      '- *The merger comes later or sooner.* Spins pointing the same way as the orbit push the holes apart a little, so they circle longer before they meet; spins pointing the other way pull them together sooner. Supercomputer simulations of merging holes found this "hang-up" in 2006. Here, two equal holes with spins of 0.757 started at the same orbital speed meet after about 4.5 orbits with the spins along the orbit, 3.6 without spin and 2.4 with the spins against it.',
      'Watch a pair with tilted spins from the side: the orbit\'s plane rocks and the spin arrows sweep round, faster as the holes close in. When they merge, the spins they have at that moment decide the remnant\'s spin and its kick.',
    ].join('\n\n'),
    approximations: [
      'The pull of the spins is included only at its lowest order (the spin-orbit term, about one and a half orders past Newton, and the spin-spin term, two orders); the next order is left out, so the total angular momentum drifts by about 3 parts in 100 of what the spins exchange with the orbit at 100 gravitational radii, less further out.',
      'A spinning hole is also slightly flattened, which pulls at the same order as the spin-spin term; that flattening is left out, as Kidder left it out.',
      'The gravitational waves carry away energy as if the holes did not spin: the spins change the orbit, but not yet the rate at which the waves drain it. So the delay or hastening of the merger is roughly, not exactly, right.',
      'A light body moving on a hole\'s exact path does not turn the hole\'s spin, and its own spin, if it is a small hole, does not turn either.',
    ],
    sources: [KIDDER, CAMPANELLI],
  },
  {
    id: 'motion-integrator',
    feature: 'motion',
    title: 'How the motion is computed',
    order: 50,
    body: [
      'Everything that moves is advanced together, in one common time, by a method called IAS15. It fits the changing forces over each step with a polynomial of seventh degree through eight chosen instants, and from that gets positions good to fifteenth order in the step.',
      'It chooses the step itself, from microseconds near a black hole to days in a planetary system, and shortens it by itself when two bodies pass close. Over a thousand turns of a very eccentric orbit it keeps the energy to a few parts in a hundred million million, which is the limit set by the 16 digits a computer carries.',
      'The time shown is that of a clock far from every hole. Clocks close to a hole or moving fast run slower; a probe carries its own.',
    ].join('\n\n'),
    approximations: [
      'When the simulation is run faster than the computer can follow, it does not take bigger steps: it falls behind, and the time bar shows the speed actually reached.',
      'Close to a hole the common time is the hole\'s own regular time coordinate, which differs from a far clock\'s by an amount that depends only on the distance from the hole.',
    ],
    sources: [REIN_SPIEGEL],
  },
];
