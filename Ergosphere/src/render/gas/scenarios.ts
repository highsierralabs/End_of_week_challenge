// The disruption scenes of the catalog (plan T23): stars thrown at black holes on orbits chosen
// by their penetration factor, so that each shows one outcome of architecture.md section 5.7.
// The registry finds this file by its name.
//
// The one thing to know before changing anything: every orbit comes from T22's
// `parabolicApproach`, which finds the state that falls from rest far away and turns round at
// the wanted radius on the hole's own geodesics; nothing here is a formula for an orbit. That
// costs a few thousand geodesic steps per star, once, when a scene is built. The stars are the
// data module's (T09) where a type fits; the hole masses and penetration factors are this
// build's choices, picked to show each outcome, and the blurbs say so.
import { type Vec3 } from '../../contracts/math';
import { type ScenarioDef } from '../../contracts/scenario';
import { type BlackHoleBody, type Body, type StarBody } from '../../contracts/scene';
import { R_SUN_M, SIM_LENGTH_M, SIM_TIME_S, T_EFF_SUN_K } from '../../contracts/units';
import { STAR_TYPES } from '../../data/index';
import { inSimUnits } from '../../data/types';
import { mostBoundReturnTime, tidalRadius } from '../../physics/tidal/index';
import { defaultView, inHoleCoordinates, orbiting, sceneOf, viewFrom } from '../../scenarios/helpers';
import { parabolicApproach } from '../../sph/orbits';

/** Where a star starts, in its tidal radii from the hole: outside the fluid's watch radius of 3. */
export const START_TIDAL_RADII = 3.3;

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

interface StarSpec {
  readonly id: string;
  readonly name: string;
  readonly mass: number;
  readonly radius: number;
  readonly teff: number;
  readonly polytrope: 1.5 | 3;
  readonly type?: string;
}

/** One solar mass and radius at the Sun's temperature, with the polytrope of a fully convective star (index 1.5) or of the Sun (index 3). */
function sunLike(id: string, name: string, polytrope: 1.5 | 3): StarSpec {
  return { id, name, mass: 1, radius: SUN_RADIUS, teff: T_EFF_SUN_K, polytrope };
}

/** A star type of the data module (T09) by id. */
function typed(typeId: string, id: string, name: string): StarSpec {
  const t = STAR_TYPES.find((s) => s.id === typeId);
  if (!t) throw new Error(`no star type "${typeId}"`);
  return { id, name, mass: inSimUnits(t.mass), radius: inSimUnits(t.radius), teff: t.teff.value, polytrope: t.polytrope, type: t.id };
}

function hole(mass: number, chi: Vec3 = [0, 0, 0]): BlackHoleBody {
  return { id: 'hole', kind: 'blackhole', name: 'Black hole', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi, disk: null };
}

/**
 * The star `s` started at `start` tidal radii from the hole along `radial`, moving in the plane
 * of `radial` and `tangent`, set to pass at the penetration factor `beta` (0: straight in).
 */
function thrown(h: BlackHoleBody, s: StarSpec, beta: number, start = START_TIDAL_RADII, radial: Vec3 = [1, 0, 0], tangent: Vec3 = [0, 1, 0]): StarBody {
  const rt = tidalRadius(h.mass, s.mass, s.radius);
  const r0 = Math.max(start * rt, 12 * h.mass);
  const periapsis = beta > 0 ? rt / beta : 0;
  const state = parabolicApproach({ mass: h.mass, chi: h.chi, pos: h.pos, vel: h.vel }, r0, periapsis, radial, tangent);
  if (!state) throw new Error(`no orbit for "${s.id}"`);
  return { id: s.id, kind: 'star', name: s.name, mass: s.mass, pos: state.pos, vel: state.vel, radius: s.radius, teff: s.teff, polytrope: s.polytrope, ...(s.type ? { type: s.type } : {}) };
}

/**
 * The half-height of view, as a tangent, of the scenes' cameras: viewFrom's default field of view
 * of 0.8 radians (src/scenarios/helpers.ts).
 */
const VIEW_TAN = Math.tan(0.4);

/**
 * Rev 8 (visitor QA, 2026-12-05): how far the camera must stand back from the hole for the debris
 * of star `s` to stay in the picture, sim lengths. Debris that comes back `returns` most-bound
 * return times after the pass (T21's `mostBoundReturnTime`) is on a Kepler orbit of that period,
 * semi-major axis a = (M (T / 2 pi)^2)^(1/3) (Kepler's third law; Lodato, King and Pringle 2009,
 * eq. 1, is the same relation), and swings out to about 2a from the hole on its nearly parabolic
 * orbit. The camera sees that radius at the edge of the picture's half height. Before Rev 8 the
 * camera stood 80 tidal radii out in "A star torn apart" (half the most-bound apocentre: the
 * stream left the picture within three days, measured with the gas layer's `particles` read-out)
 * and 30 in "Three stars" (the debris of three stars passed round and through the camera). The
 * cost: the closest approach and the ring are a few pixels across; the panel's camera buttons go
 * close.
 */
export function debrisViewDistance(holeMass: number, s: Pick<StarSpec, 'mass' | 'radius'>, returns: number): number {
  const period = returns * mostBoundReturnTime(holeMass, s.mass, s.radius);
  const a = Math.cbrt(holeMass * Math.pow(period / (2 * Math.PI), 2));
  return (2 * a) / VIEW_TAN;
}

/**
 * Rev 8: the direction in which the debris of a star on a parabolic orbit leaves the hole: the
 * outgoing asymptote, opposite to the periapsis, i.e. minus the unit eccentricity vector
 * e = ((v^2 - M / r) r - (r . v) v) / M of the Newtonian orbit (any mechanics text; for a parabola
 * the true anomaly tends to 180 degrees). Null when the orbit has no periapsis direction. Newtonian:
 * a pass near the horizon turns further (the deep plunge does not use it).
 */
export function debrisDirection(h: Pick<BlackHoleBody, 'mass' | 'pos' | 'vel'>, s: Pick<StarBody, 'pos' | 'vel'>): Vec3 | null {
  const r: Vec3 = [s.pos[0] - h.pos[0], s.pos[1] - h.pos[1], s.pos[2] - h.pos[2]];
  const v: Vec3 = [s.vel[0] - h.vel[0], s.vel[1] - h.vel[1], s.vel[2] - h.vel[2]];
  const rn = Math.hypot(r[0], r[1], r[2]);
  const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const rv = r[0] * v[0] + r[1] * v[1] + r[2] * v[2];
  if (!(rn > 0) || !(h.mass > 0)) return null;
  const e: Vec3 = [0, 1, 2].map((i) => ((v2 - h.mass / rn) * r[i]! - rv * v[i]!) / h.mass) as unknown as Vec3;
  const en = Math.hypot(e[0], e[1], e[2]);
  // `+ 0` turns a negative zero into zero, so share links round-trip exactly.
  return en > 1e-9 ? [-e[0] / en + 0, -e[1] / en + 0, -e[2] / en + 0] : null;
}

/** Rev 8: the share of the picture's half height by which the camera looks past the hole along the debris. */
export const DEBRIS_VIEW_LEAD = 0.5;

/** A scene of a hole and stars, the camera on the hole from `distance` (sim lengths) seen from `polar` off the orbit's axis. */
function scene(name: string, bodies: readonly Body[], distance: number, polar = 0.55, lead: Vec3 | null = null) {
  const pose = viewFrom({ target: 'hole', distance, polar, azimuth: -Math.PI / 2 });
  // Rev 8: look past the hole along the debris, so the hole sits near the edge and the stream fills the picture.
  const k = DEBRIS_VIEW_LEAD * distance * VIEW_TAN;
  const camera = lead ? { ...pose, offset: [k * lead[0] + 0, k * lead[1] + 0, k * lead[2] + 0] as Vec3 } : pose;
  return sceneOf(name, bodies, 'hole', camera, defaultView(bodies, { orbitPaths: false, trails: false }));
}

/** The time warp that shows `simTime` (sim times) in about `wallSeconds`, in sim seconds per wall second. The gas may hold time back below it. */
function warpOver(simTime: number, wallSeconds: number): number {
  const raw = (simTime * SIM_TIME_S) / wallSeconds;
  const exponent = Math.floor(Math.log10(raw));
  const mantissa = raw / Math.pow(10, exponent);
  const rung = mantissa < 1.5 ? 1 : mantissa < 3.5 ? 2 : mantissa < 7.5 ? 5 : 10;
  return Number(`${rung}e${exponent}`);
}

function buildBeta1() {
  const h = hole(1e6);
  const star = thrown(h, sunLike('star', 'Sun-like star', 1.5), 1);
  // Rev 8: far enough out that debris returning within 1.5 most-bound return times (the first
  // minute at this warp) stays in the picture: about 310 tidal radii, 14,600 M, looking down on the orbit.
  return scene('A star torn apart', [h, star], debrisViewDistance(h.mass, star, 1.5), 0.3, debrisDirection(h, star));
}

function buildDeep() {
  // Spin 0.9 about an axis tilted 45 degrees out of the orbit's plane: the returning stream misses itself.
  const h = hole(1e6, [0, 0.9 * Math.sin(Math.PI / 4), 0.9 * Math.cos(Math.PI / 4)]);
  const star = thrown(h, sunLike('star', 'Sun-like star', 1.5), 3);
  // Rev 8: the stream's first loop in view (was 8 tidal radii: the stream left it within a day).
  return scene('A deep plunge past a spinning hole', [h, star], debrisViewDistance(h.mass, star, 1), 0.7);
}

function buildPartial() {
  const h = hole(1e6);
  const star = thrown(h, sunLike('star', 'The Sun', 3), 1);
  return scene('A star that survives', [h, star], debrisViewDistance(h.mass, star, 1), 0.55, debrisDirection(h, star));
}

function buildGiant() {
  const h = hole(1e6);
  const s = typed('red-giant', 'giant', 'Red giant');
  const star = thrown(h, s, 1);
  return scene('A red giant loses its envelope', [h, star], debrisViewDistance(h.mass, s, 1.5), 0.55, debrisDirection(h, star));
}

function buildWhiteDwarf() {
  const h = hole(2000);
  const s = typed('white-dwarf', 'dwarf', 'White dwarf');
  const star = thrown(h, s, 1);
  return scene('A white dwarf and a small black hole', [h, star], debrisViewDistance(h.mass, s, 1.5), 0.55, debrisDirection(h, star));
}

function buildThree() {
  const h = hole(1e6);
  const plan: { id: string; name: string; start: number; beta: number; radial: Vec3; tangent: Vec3 }[] = [
    { id: 'star-a', name: 'First star', start: 3.3, beta: 1, radial: [1, 0, 0], tangent: [0, 1, 0] },
    { id: 'star-b', name: 'Second star', start: 4.2, beta: 1.5, radial: [0, 1, 0.2], tangent: [-1, 0, 0] },
    { id: 'star-c', name: 'Third star', start: 5.2, beta: 1.2, radial: [-0.8, -0.5, -0.3], tangent: [0.3, -0.6, 1] },
  ];
  const stars = plan.map((p) => thrown(h, sunLike(p.id, p.name, 1.5), p.beta, p.start, p.radial, p.tangent));
  // Rev 8: was 30 tidal radii, inside the debris of the first star by day 18 (QA: a red disc over the screen).
  return scene('Three stars, one after another', [h, ...stars], debrisViewDistance(h.mass, sunLike('star-a', '', 1.5), 1.5), 0.9);
}

/**
 * The bound star of Bonnerot, Rossi, Lodato and Price (2016, arXiv:1501.04635, model RA5e.8):
 * a Sun-like star on an orbit of eccentricity 0.8 whose closest approach is a fifth of the tidal
 * radius (9.4 gravitational radii), started at its farthest point. Its debris return within one
 * orbit (2.8 hours in the paper) instead of a month, so the stream's self-crossing and the
 * thick ring it builds are seen within a visit.
 */
function buildEccentric() {
  const h = hole(1e6);
  const s = sunLike('star', 'Sun-like star', 1.5);
  const rt = tidalRadius(h.mass, s.mass, s.radius);
  const e = 0.8;
  const a = rt / 5 / (1 - e);
  const star: StarBody = { id: s.id, kind: 'star', name: s.name, mass: s.mass, pos: [0, 0, 0], vel: [0, 0, 0], radius: s.radius, teff: s.teff, polytrope: s.polytrope };
  const placed = inHoleCoordinates(orbiting(star, h, { a, e, meanAnomaly: Math.PI }), h);
  return scene('A star on a tight orbit', [h, placed], 4.5 * rt, 0.35);
}

function buildSwallowed() {
  const h = hole(1e9);
  const star = thrown(h, sunLike('star', 'Sun-like star', 3), 0);
  return scene('A star swallowed whole', [h, star], 40 * h.mass, 1.1);
}

const tMin = mostBoundReturnTime(1e6, 1, SUN_RADIUS);

export const scenarios: ScenarioDef[] = [
  {
    id: 'tde-star-torn-apart',
    title: 'A star torn apart',
    caption: 'A star like the Sun meets a hole of a million solar masses and is pulled into a stream.',
    blurb: 'A star of one solar mass and radius falls from far away towards a black hole of a million solar masses, aimed to pass just at its tidal radius (penetration factor 1). It is modelled as a star stirred all the way through, which comes apart completely at this depth. Watch it stretch into a thin stream: about half the gas leaves for good, the rest swings out and comes back, the first of it about 41 days after the pass, strikes itself and starts to wind into a ring. The disruption panel plots how fast the gas returns against the t to the -5/3 law. The gas sets the pace of time, so the clock runs slower than the warp asks while it is being worked out. The hole and the star are not real objects.',
    group: 'disruption',
    order: 100,
    needs: ['tde'],
    warp: warpOver(3 * tMin, 120),
    build: buildBeta1,
  },
  {
    id: 'tde-tight-orbit',
    title: 'A star on a tight orbit',
    caption: 'How a hole eats a star: a bound star is torn apart, and its stream winds round the hole and feeds it.',
    blurb: 'A star like the Sun on a stretched orbit round a hole of a million solar masses, passing at about 9 gravitational radii, a fifth of its tidal radius. Stars do not usually arrive on such orbits; simulations use this one (after Bonnerot and colleagues, 2016) because the gas comes back within hours instead of a month. So close in, each pass swings the stream round by most of a right angle, and the returning gas crashes into the gas still falling in. Shown with the gas radiating the heat of those collisions, so the stream winds into thin loops round the hole that close towards a ring at about twice the closest distance, and the hole starts to eat: the disruption panel shows the rate against the Eddington rate, and the hole gains a disk while it feeds. Choose "keeps its heat" in the panel to see the gas puff up into a hot cloud instead. The collisions need tiny time steps, so time runs slowly once they begin. The hole and the star are not real objects.',
    group: 'disruption',
    order: 105,
    needs: ['tde'],
    // Ten orbits of the star in about a minute (Rev 2): the ring of Bonnerot et al.'s model RI5e.8
    // settles by about eight. The gas holds time back below this while it needs small steps.
    warp: warpOver(10 * 2 * Math.PI * Math.sqrt(Math.pow(tidalRadius(1e6, 1, SUN_RADIUS) / 5 / 0.2, 3) / 1e6), 60),
    build: buildEccentric,
  },
  {
    id: 'tde-deep-plunge',
    title: 'A deep plunge past a spinning hole',
    caption: 'A star dives three times deeper than its tidal radius past a hole spinning at 0.9.',
    blurb: 'The same star and hole mass, but the pass goes three times deeper (penetration factor 3), to about 16 gravitational radii, and the hole spins at 0.9 about an axis tilted out of the star\'s path. So close in, the hole\'s gravity is far from Newton\'s: the stream\'s orbit swings round by tens of degrees on each pass, and the spin drags its plane, so the returning gas can miss itself instead of colliding. The hole and the star are not real objects.',
    group: 'disruption',
    order: 110,
    needs: ['tde'],
    warp: warpOver(3 * tMin, 120),
    build: buildDeep,
  },
  {
    id: 'tde-partial',
    title: 'A star that survives',
    caption: 'The Sun passes at its tidal radius and loses only its outer layers.',
    blurb: 'A star with the Sun\'s mass, size and inner structure (polytropic index 3, a dense core in a thin outer part) passes the hole at its tidal radius. Simulations find such a star is only partly disrupted at this depth: the outer layers are torn off into two thin tails while the core holds together and flies on, a smaller star. When the core has held its mass for a while it is turned back into a point star. The hole is not a real object.',
    group: 'disruption',
    order: 120,
    needs: ['tde'],
    warp: warpOver(tMin, 120),
    build: buildPartial,
  },
  {
    id: 'tde-red-giant',
    title: 'A red giant loses its envelope',
    caption: 'A swollen giant with the numbers of Arcturus comes apart far from the hole.',
    blurb: 'A red giant of about one solar mass and 25 solar radii, the numbers of the star Arcturus, passes a hole of a million solar masses at its tidal radius, about 1,200 gravitational radii out: twenty-five times farther than the Sun would have to come. Its thin outer layers are pulled away into a broad, slow stream. A real giant has a tiny, dense core that would survive any pass; the model here does not have one (see the note on what the star is made of). The hole is not a real object.',
    group: 'disruption',
    order: 130,
    needs: ['tde'],
    warp: warpOver(3 * mostBoundReturnTime(1e6, 1.08, (25.4 * R_SUN_M) / SIM_LENGTH_M), 120),
    build: buildGiant,
  },
  {
    id: 'tde-white-dwarf',
    title: 'A white dwarf and a small black hole',
    caption: 'Only a small hole can pull a white dwarf apart: here, one of 2,000 solar masses.',
    blurb: 'A white dwarf with the mass and size of Sirius B meets a black hole of 2,000 solar masses, the kind thought to live in the centres of some star clusters. A white dwarf is so dense that a hole of a million solar masses would swallow it whole; this one pulls it apart at about 24 gravitational radii, where its gravity is strongly relativistic. Everything happens in minutes rather than months. The hole and the meeting are not real objects.',
    group: 'disruption',
    order: 140,
    needs: ['tde'],
    warp: warpOver(3 * mostBoundReturnTime(2000, 1.018, (0.008098 * R_SUN_M) / SIM_LENGTH_M), 120),
    build: buildWhiteDwarf,
  },
  {
    id: 'tde-three-stars',
    title: 'Three stars, one after another',
    caption: 'Three Sun-like stars arrive from three directions and share the gas particles.',
    blurb: 'Three stars like the first scene\'s fall towards one hole from different directions and at different depths, arriving one after another. Each is turned into gas when it comes close, with a quarter of the particles each, so the streams are coarser than a single star\'s. Their streams cross in three dimensions. The hole and the stars are not real objects.',
    group: 'disruption',
    order: 150,
    needs: ['tde'],
    warp: warpOver(2 * tMin, 120),
    build: buildThree,
  },
  {
    id: 'tde-swallowed-whole',
    title: 'A star swallowed whole',
    caption: 'A hole of a billion solar masses takes a star in without tearing it.',
    blurb: 'A star like the Sun falls straight towards a black hole of a billion solar masses. For a hole this heavy the tidal radius lies inside the horizon: the star is still whole when it crosses and no gas is left outside to see. The app says so when it happens. The hole is not a real object.',
    group: 'disruption',
    order: 160,
    needs: ['tde'],
    warp: warpOver(40 * 1e9, 30),
    build: buildSwallowed,
  },
];
