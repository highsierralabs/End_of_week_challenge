// What the throw tool computes and what it approximates, in a visitor's words (plan T20,
// architecture.md section 5.10). The notes panel (plan T18) collects this list through the
// registry.
//
// The one thing to know before changing anything: the tool's read-out, its predicted path and
// its capture ring all make promises that these notes qualify. If the prediction starts to move
// the other bodies, counts more of them, or the ring starts to follow a tilted orbit about a
// spinning hole exactly, the sentences below change in the same edit. The numbers in the first
// note are worked from plan T02's functions and the catalog's mass of Sagittarius A*, and a
// test (tests/interact/notes.test.ts) recomputes them.
import { type PhysicsNote, type Source } from '../contracts/notes';

/** The note the palette's "Why most throws miss" button opens. */
export const WHY_MISS_NOTE = 'throw-why-miss';
export const PREDICTED_PATH_NOTE = 'throw-predicted-path';
export const WORKING_PLANE_NOTE = 'throw-working-plane';

// As cited by plan T02 (src/physics/kerr/notes.ts) and plan T07 (src/physics/nbody/notes.ts),
// which hold the functions these notes describe; the entries are copied from there.
const BPT_1972: Source = {
  cite: 'Bardeen, Press and Teukolsky 1972',
  where: 'Astrophysical Journal 178, 347',
  url: 'https://articles.adsabs.harvard.edu/pdf/1972ApJ...178..347B',
};
const REIN_SPIEGEL: Source = {
  cite: 'Rein and Spiegel 2015',
  where: 'IAS15: a fast, adaptive, high-order integrator for gravitational dynamics, accurate to machine precision over a billion orbits. Monthly Notices of the Royal Astronomical Society 446, 1424',
  doi: '10.1093/mnras/stu2164',
  arxiv: '1409.4779',
};
// As cited by plan T21 (src/physics/tidal/notes.ts).
const GUILLOCHON_2013: Source = { cite: 'Guillochon and Ramirez-Ruiz 2013', where: 'Astrophysical Journal 767, 25', arxiv: '1206.2350' };

export const notes: PhysicsNote[] = [
  {
    id: WHY_MISS_NOTE,
    feature: 'motion',
    title: 'Why most throws miss the hole',
    order: 60,
    body: [
      'A black hole is a small target, and gravity alone does not steer things into it. A body that is thrown past a hole swings round it and comes out again, however strong the pull, unless it was aimed almost straight at it. What decides is *angular momentum*: how much sideways motion the body has about the hole. A body keeps its angular momentum all the way in, and with too much of it the body is flung past before it can reach the horizon.',
      'For a body that falls from far away, starting slowly, the limit is an angular momentum of 4 in units of the hole\'s mass. That turns into a simple rule for aiming. A body arriving at a speed that is a fraction v of light speed falls in only if its line of flight would have passed within about 4 / v gravitational radii of the hole. At a thousandth of light speed, 300 km/s, that is about 4,000 gravitational radii. For Sagittarius A* this is about 170 au: a wide target by the measure of the solar system, and a pinprick against the light years between stars. Light itself, the fastest thing there is, must pass within about 5.2 gravitational radii.',
      'A body already in orbit has far more than that. On a circular orbit 100 gravitational radii out its angular momentum is about 10, two and a half times the limit, and no small push will send it in. To hit the hole you must take angular momentum away: throw the body almost straight at the hole, or backwards along its orbit so that it has little sideways motion left.',
      'While you aim at a hole, the tool draws this limit as a dashed ring about it, in the plane of the throw. If the line of your arrow, carried on, would cross the ring, the throw falls in; aim it to pass outside and the body goes round. The ring is worked out for the speed of the throw from where the body starts, so it grows as you slow the throw down. Below a certain speed no aim can miss, and the read-out says so.',
    ].join('\n\n'),
    approximations: [
      'The ring is exact for a hole without spin. For a spinning hole it uses only the part of the spin along the axis of the throw\'s own orbit: right for a throw in the hole\'s equator, about right for any other.',
      'The ring takes the throw to be a small body moving round one hole. Other bodies, and the hole\'s own recoil, are left out of it.',
      'The read-out\'s "of escape speed" uses Newton\'s escape speed, which close to a hole is only about right.',
    ],
    sources: [BPT_1972],
  },
  {
    id: PREDICTED_PATH_NOTE,
    feature: 'motion',
    title: 'The predicted path of a throw',
    order: 61,
    body: [
      'While you drag, the dotted line shows where the body would go. It is not a formula for an orbit: the tool runs the simulation\'s own laws of motion ahead of time for the new body, with the same integrator, so close to a hole the path precesses, plunges or whirls as the real one will.',
      'To be quick enough to follow your hand, the prediction moves only two bodies: the new one and the body that pulls hardest on it where it starts. For those two it is the simulation\'s own answer. Every other body is held still relative to that one, and only the eight with the strongest pull at the starting point are counted. That is why the line is labelled *predicted, ignoring the motion of other bodies*: thrown among planets or stars that move, the real path drifts away from the line as they do.',
      'The line follows a closed orbit for a little over one round and an open path until it has clearly left. It stops at the first thing that ends the body\'s flight: a cross where it falls into a hole, a square where it hits a star or a planet. A small circle marks its closest approach, and for a star or a gas cloud a diamond marks where it first comes inside its tidal radius, the distance at which the hole starts to pull it apart. What happens to the pieces after that is not predicted.',
      'The snaps set a throw up for you. *Circular orbit* and *Escape speed* give exactly those. *Closest approach* turns your aim, at the speed of your drag, until the body would turn round at the distance you asked for; near a hole it uses the hole\'s own orbits, not Kepler\'s, which would put the closest approach about twice too far out for a throw that nearly falls in.',
    ].join('\n\n'),
    approximations: [
      'Only the new body and the body it goes round are moved; the rest are frozen where they are, moving along with that body, and at most eight of them are counted.',
      'The path is cut short when it would take too long to compute within one frame; it then simply ends early.',
      'The closest-approach snap is exact about a hole without spin and about right about one with spin; about anything that is not a hole it uses Kepler\'s orbits.',
      'What the read-out says will happen to a star (unharmed, partly stripped, torn apart, swallowed whole) uses thresholds from simulations of stars passing a hole once on a parabola; a real pass can differ. It is the same judgement the simulation makes when the star gets there. A star that falls straight in is called swallowed whole, though the tide stretches it on the way: no stream forms. A star heavier than a tenth of the hole is not torn apart at all here: the two are comparable bodies, and that line is this build\'s choice, not a published limit.',
      'A gas cloud\'s starting mass, size and temperature are round numbers chosen for this build, not a measured cloud.',
    ],
    sources: [REIN_SPIEGEL, BPT_1972, GUILLOCHON_2013],
  },
  {
    id: WORKING_PLANE_NOTE,
    feature: 'overlays',
    title: 'The working plane and the speed arrow',
    order: 62,
    body: [
      'A pointer has two directions and space has three, so the tools place things on a *working plane*. By default it passes through the body the camera follows, at right angles to that body\'s spin if it is a spinning hole, else to the axis of its orbit, else to the scene\'s own upright axis. You can switch it to face the camera, and it does so by itself when you look along the plane too nearly edge-on to aim. The faint rings on it are a ruler: the label says how far apart they are.',
      'The arrow you drag out of a new body is its velocity, on a scale tied to where the body is: a drag of 120 pixels is the speed of a circular orbit there, whether that is a third of light speed beside a hole or a few kilometres a second far from a star. A little over 1.4 times as long is escape speed. A press with no drag gives a circular orbit.',
      'A body is never placed inside a horizon or inside another body: it is moved back towards you along your line of sight until it is clear, and the read-out says so.',
    ].join('\n\n'),
    approximations: [
      'The plane, the grid and the arrow are drawn at coordinate positions along straight lines from the camera, as a diagram: near a hole they do not follow the bent light of the picture behind them.',
      'A hole is kept clear of out to the farthest reach of its horizon, a star or a planet out to its radius. A gas cloud is not solid: it may be put over other bodies, and the simulation then treats whatever it overlaps as having met it.',
    ],
    sources: [BPT_1972],
  },
];
