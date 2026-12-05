// The scenes of the merging pairs (plan T25): two black holes placed a chosen number of orbits
// before the merger model takes them over, alone or with company. scenarios.ts beside this file
// gives each one its texts and lists it for the catalog.
//
// The one thing to know before changing anything: "ten orbits before the merger" is not a
// formula here. It is read off a run of the simulation's own laws of motion (plan T24's
// `skipTo`), so it stays true when those laws change, and it costs a few hundredths of a second
// the first time a scene is built. The answer is kept, so building the same scene again is
// free and gives the same numbers. Nothing here runs when the module loads: the catalog loads
// every scenario file at start-up, on the main thread.
import { add, cross, norm, normalize, scale, sub, type Vec3 } from '../../../contracts/math';
import { type BlackHoleBody, type Body, type PlanetBody, type Scene } from '../../../contracts/scene';
import { R_EARTH_M, GM_EARTH_M3_S2, GM_SUN_M3_S2, SIM_LENGTH_M } from '../../../contracts/units';
import { KNOWN_HOLES } from '../../../data/blackholes';
import { inSimUnits } from '../../../data/types';
import { remnant, skipTo, type SkipState } from '../../../physics/merger/index';
import { spinCircularOmega } from '../../../physics/nbody/index';
import { DEG, defaultView, sceneOf, viewFrom } from '../../../scenarios/helpers';

/** Orbits before hand-over that every scene here starts at. */
export const START_ORBITS = 4;

/**
 * GW150914 starts three orbits out, not four (Rev 3, visitor QA): with its warp of 0.05 the
 * merger then comes after about 19 s of a visit instead of the 54 s it took at four orbits and 0.02.
 */
export const GW150914_ORBITS = 3;

export interface PairSpec {
  readonly m1: number;
  readonly m2: number;
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  readonly names?: readonly [string, string];
  /** Orbits before hand-over; `START_ORBITS` if left out. */
  readonly orbits?: number;
  /**
   * Rev 5: count the orbits with the spins in the laws of motion (plan T24's `skipTo` given them).
   * Left out, the pair is placed as if it had none, as the scenes before Rev 5 are.
   */
  readonly placeWithSpins?: boolean;
}

/**
 * Rich star fields for the cameras to look through, so the holes' lensing of the stars shows
 * against a dark sky (Rev 3, visitor QA). Each is the unit vector, in the simulation's axes, of
 * the equatorial J2000 direction given: plan T05's `SKY_TO_SIM` (the J2000 ecliptic, obliquity
 * 84,381.406 arcseconds) applied to it, worked out once and written here because the simulation
 * layer may not import the renderer; tests/sim/systems/merger/scenarios.test.ts recomputes each
 * with T05's own functions.
 */
export const SKY_FIELDS = {
  /** The Orion nebula, RA 83.82 deg, Dec -5.39 deg: Orion's belt, Betelgeuse and Rigel, Sirius 20 degrees away. */
  orion: { ra: 83.82, dec: -5.39, sim: [0.1071763, 0.8707521, -0.4799] as Vec3 },
  /** Between the Southern Cross and the Pointers (alpha and beta Centauri), RA 203.0 deg, Dec -61.0 deg: the Milky Way at its brightest in bright stars. */
  centaurus: { ra: 203.0, dec: -61.0, sim: [-0.4462696, -0.5217024, -0.727097] as Vec3 },
} as const;

export type SkyField = keyof typeof SKY_FIELDS;

/** The camera's polar angle and azimuth (as `viewFrom` takes them) that look from the target towards a star field. */
export function lookingAt(field: SkyField): { readonly polar: number; readonly azimuth: number } {
  const d = SKY_FIELDS[field].sim;
  // The camera sits on the far side of the target from the field: back = -d.
  return { polar: Math.acos(Math.max(-1, Math.min(1, -d[2]))), azimuth: Math.atan2(-d[1], -d[0]) };
}

const placed = new Map<string, SkipState>();

/**
 * Where a pair of these masses stands `orbits` orbits before hand-over, in the x-y plane, hole 1
 * on the +x side. Kept after the first call. With spins (Rev 5) the orbits are counted under the
 * spin terms of the laws of motion too.
 */
export function startOf(m1: number, m2: number, orbits = START_ORBITS, chi1?: Vec3, chi2?: Vec3): SkipState {
  const key = `${m1}|${m2}|${orbits}|${chi1?.join(',') ?? ''}|${chi2?.join(',') ?? ''}`;
  let state = placed.get(key);
  if (!state) {
    state = skipTo(chi1 || chi2 ? { m1, m2, chi1, chi2 } : { m1, m2 }, orbits);
    placed.set(key, state);
  }
  return state;
}

/** The two holes of a pair `spec.orbits` (default `START_ORBITS`) before hand-over, their centre of mass at rest at the origin. Ids 'primary' (the first mass) and 'secondary'. */
export function pairBodies(spec: PairSpec): [BlackHoleBody, BlackHoleBody] {
  const s = spec.placeWithSpins ? startOf(spec.m1, spec.m2, spec.orbits ?? START_ORBITS, spec.chi1, spec.chi2) : startOf(spec.m1, spec.m2, spec.orbits ?? START_ORBITS);
  const m = spec.m1 + spec.m2;
  const f1 = spec.m2 / m;
  const f2 = -spec.m1 / m;
  return [
    { id: 'primary', kind: 'blackhole', name: spec.names?.[0] ?? 'Larger hole', mass: spec.m1, pos: scale(s.pos, f1), vel: scale(s.vel, f1), chi: spec.chi1 ?? [0, 0, 0], disk: null },
    { id: 'secondary', kind: 'blackhole', name: spec.names?.[1] ?? 'Smaller hole', mass: spec.m2, pos: scale(s.pos, f2), vel: scale(s.vel, f2), chi: spec.chi2 ?? [0, 0, 0], disk: null },
  ];
}

/** The same vector with any negative zero made a plain zero: a scene is JSON, and JSON has only the one. */
const plain = (v: Vec3): Vec3 => [v[0] + 0, v[1] + 0, v[2] + 0];

/**
 * How far the camera stands, in wavelengths of the pair's wave at the start (Rev 3, visitor QA):
 * far enough that the wave grid, which fades in from about a sixth of a wavelength out, shows
 * crests leaving the pair, near enough that the holes are not lost in it.
 */
export const CAMERA_WAVELENGTHS = 0.4;

/** Wavelength of a pair's quadrupole wave at the start: half its orbital period times c, pi / Omega. */
export function startWavelength(a: Body, b: Body): number {
  const r = sub(a.pos, b.pos);
  const rate = norm(cross(r, sub(a.vel, b.vel))) / (norm(r) * norm(r));
  return rate > 0 ? Math.PI / rate : 0;
}

/**
 * A scene of a pair and whatever goes with it: the camera on the first hole, looking through a
 * star field, from far enough to see both holes and the waves leaving them, and the wave grid and
 * slice on, scaled automatically by the wave display (plan T26).
 */
function pairScene(name: string, given: readonly Body[], field: SkyField): Scene {
  const bodies = given.map((body): Body => (body.kind === 'blackhole' ? { ...body, pos: plain(body.pos), vel: plain(body.vel), chi: plain(body.chi) } : { ...body, pos: plain(body.pos), vel: plain(body.vel) }));
  const [a, b] = bodies as unknown as readonly [Body, Body];
  const separation = norm(sub(a.pos, b.pos));
  const distance = Math.max(4 * separation, CAMERA_WAVELENGTHS * startWavelength(a, b));
  const view = defaultView(bodies);
  return sceneOf(name, bodies, a.id, viewFrom({ target: a.id, distance, ...lookingAt(field) }), { ...view, waves: { ...view.waves, grid: true, slice: true } });
}

const GW150914 = KNOWN_HOLES.find((h) => h.id === 'gw150914');
const SGR_A = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star');

/** The masses of the pair behind GW150914 as plan T09's table gives them (GWTC-1, source frame), solar masses. */
export function gw150914Masses(): readonly [number, number] {
  const merger = GW150914?.merger;
  if (!merger) throw new Error('the data table has no merger record for GW150914');
  return [inSimUnits(merger.primary.mass), inSimUnits(merger.secondary.mass)];
}

/** GW150914: the catalogued masses, no spins (they were not measured), and the wave observer at the catalogued distance, face on. */
export function buildGw150914(): Scene {
  const [m1, m2] = gw150914Masses();
  const bodies = pairBodies({ m1, m2, names: ['Larger hole', 'Smaller hole'], orbits: GW150914_ORBITS });
  const scene = pairScene('GW150914', bodies, 'orion');
  const distance = GW150914 ? inSimUnits(GW150914.distance) : scene.observer.distance;
  return { ...scene, observer: { distance, inclination: 0, azimuth: 0 } };
}

const GW190412 = KNOWN_HOLES.find((h) => h.id === 'gw190412');

/**
 * Orbits before hand-over that GW190412 starts at (Rev 5). With its warp the merger comes after
 * 15 to 20 s of a visit (scenarios.slow.test.ts measures it).
 */
export const GW190412_ORBITS = 3.5;

/**
 * The inclination of GW190412's wave observer from the starting orbit's axis (Rev 5, our choice):
 * the (3,3) and (2,1) harmonics vanish straight along the axis and the (3,3) mode is strongest
 * about 55 degrees off it, so the waves are taken from well to the side. The real event's
 * inclination is not in plan T09's table and is not claimed.
 */
export const GW190412_INCLINATION = 60 * DEG;

/**
 * The pair behind GW190412 as plan T09's table gives it (Abbott et al. 2020, table II, combined
 * column): the two masses, the larger hole's spin, and its tilt from the orbit's axis worked out
 * from the effective spin, chi_eff = (m1 chi1 cos t1 + m2 chi2 cos t2) / (m1 + m2), with the
 * smaller hole's spin, which was not measured, left at zero (our choice).
 */
export function gw190412Pair(): { readonly m1: number; readonly m2: number; readonly chi1: number; readonly tilt1: number } {
  const merger = GW190412?.merger;
  if (!merger) throw new Error('the data table has no merger record for GW190412');
  const m1 = inSimUnits(merger.primary.mass);
  const m2 = inSimUnits(merger.secondary.mass);
  // Spins are dimensionless (unit '1' in the table), so they are read as they stand.
  const chi1 = merger.primary.spin?.value ?? 0;
  const chiEff = merger.effectiveSpin.value;
  const cosTilt = chi1 > 0 ? Math.max(-1, Math.min(1, (chiEff * (m1 + m2)) / (m1 * chi1))) : 1;
  return { m1, m2, chi1, tilt1: Math.acos(cosTilt) };
}

/**
 * GW190412 (Rev 5): the catalogued masses, the larger hole's spin tilted towards +x (the
 * direction within the plane is not measured: our choice), the observer at the catalogued
 * distance and `GW190412_INCLINATION` off the axis.
 */
export function buildGw190412(): Scene {
  const { m1, m2, chi1, tilt1 } = gw190412Pair();
  const spin: Vec3 = [chi1 * Math.sin(tilt1), 0, chi1 * Math.cos(tilt1)];
  const bodies = pairBodies({ m1, m2, chi1: spin, names: ['Larger hole', 'Smaller hole'], orbits: GW190412_ORBITS, placeWithSpins: true });
  const scene = pairScene('GW190412', bodies, 'orion');
  const distance = GW190412 ? inSimUnits(GW190412.distance) : scene.observer.distance;
  return { ...scene, observer: { distance, inclination: GW190412_INCLINATION, azimuth: 0 } };
}

/** The mass of each hole of the supermassive pair: that of the hole at the centre of our galaxy, from plan T09's table. */
export function giantMass(): number {
  if (!SGR_A) throw new Error('the data table has no Sagittarius A*');
  return inSimUnits(SGR_A.mass);
}

/** Two equal supermassive holes. */
export function buildGiants(): Scene {
  const m = giantMass();
  return pairScene('Two giants', pairBodies({ m1: m, m2: m, names: ['First hole', 'Second hole'] }), 'centaurus');
}

/** The masses of the lopsided pair, solar masses. */
export const LOPSIDED = [50, 5] as const;

/** A pair of mass ratio ten to one. */
export function buildTenToOne(): Scene {
  return pairScene('Ten to one', pairBodies({ m1: LOPSIDED[0], m2: LOPSIDED[1] }), 'centaurus');
}

/** Mass of each hole of the superkick pair, and the size of the spins. */
export const KICK_MASS = 30;
export const KICK_SPIN = 0.9;

/**
 * Angle of the first hole's spin at the start, in the orbital plane, from the line joining the
 * holes (+x: the pair starts along it and turns about +z). Rev 3, chosen from a sweep of the whole
 * scene with the spins turning (plan T07 Rev 6): started along the line, the spins turn about 93
 * degrees on the way in while the line turns 4.26 orbits, so at hand-over they lie along it again
 * and the kick is 0.998 of the fit's best (3,303 km/s; 3,307 with the app's slices). Every start
 * from 0 to 105 degrees gave more than 0.9 of it, 135 degrees almost nothing. A number, not a
 * search at build time: where the pair is handed over depends on the integrator's steps, so the
 * landscape has narrow dips, and a start in the middle of a broad high stretch survives the app's
 * different slicing. scenarios.slow.test.ts fails if a change to the laws moves it.
 */
export const KICK_START_ANGLE = 0;

/**
 * The two spins of the superkick pair: equal and opposite, lying in the orbital plane, at
 * `KICK_START_ANGLE` from the line between the holes. The fitted kick is largest for spins along
 * that line at hand-over (plan T24's recoil.ts measures its phase angle from it).
 */
export function kickSpins(): readonly [Vec3, Vec3] {
  const line: Vec3 = [Math.cos(KICK_START_ANGLE), Math.sin(KICK_START_ANGLE), 0];
  return [scale(line, KICK_SPIN), scale(line, -KICK_SPIN)];
}

/** Two equal holes with opposite spins in the orbital plane. */
export function buildSuperkick(): Scene {
  const [chi1, chi2] = kickSpins();
  // Seen from about 61 degrees off the axis (through Orion), so that the remnant's flight along the axis shows.
  return pairScene('Superkick', pairBodies({ m1: KICK_MASS, m2: KICK_MASS, chi1, chi2, names: ['First hole', 'Second hole'] }), 'orion');
}

/** Distance of the planet from the pair of giants, in gravitational radii of the pair's total mass. */
export const PLANET_RADII = 1100;

/** An Earth: its mass and radius from the constants of the contract (IAU 2015 nominal values). */
function earth(pos: Vec3, vel: Vec3): PlanetBody {
  return { id: 'planet', kind: 'planet', name: 'Planet', mass: GM_EARTH_M3_S2 / GM_SUN_M3_S2, pos, vel, radius: R_EARTH_M / SIM_LENGTH_M, color: '#6fa8dc' };
}

/** The pair of giants with a planet on a wide circular orbit round both. */
export function buildCircumbinary(): Scene {
  const m = giantMass();
  const pair = pairBodies({ m1: m, m2: m, names: ['First hole', 'Second hole'] });
  const r = PLANET_RADII * 2 * m;
  // A circular orbit round the pair's total mass, in the plane of the pair and turning the same way.
  const planet = earth([0, -r, 0], [Math.sqrt((2 * m) / r), 0, 0]);
  return pairScene('A planet round two giants', [...pair, planet], 'centaurus');
}

/** The precessing pair (Rev 3): masses, spins, and the starting separation in gravitational radii of the total mass. */
export const PRECESSION = {
  m1: 30,
  m2: 20,
  /** The larger hole's spin, and its angle from the orbit's axis (radians). */
  chi1: 0.9,
  tilt1: 60 * DEG,
  /** The smaller hole's spin, lying in the orbital plane. */
  chi2: 0.8,
  radii: 20,
  /** The wave observer's inclination from the starting orbit's axis: side on enough that a tipping plane shows in the wave's strength. */
  inclination: 60 * DEG,
} as const;

/**
 * Two spinning holes whose spins are not along the orbit's axis, on a circle of the dynamics'
 * own law: T07's `spinCircularOmega` (Kidder 1995, equation 4.5), which for tilted spins is the
 * orbit's average rate. The orbit starts in the x-y plane turning about +z, the larger hole on
 * the +x side; its spin leans from +z towards +x, the smaller hole's lies along +y. No inward
 * drift is given: the pair starts on the circle and the waves start the spiral.
 */
export function buildPrecession(): Scene {
  const { m1, m2, chi1, tilt1, chi2, radii } = PRECESSION;
  const m = m1 + m2;
  const r = radii * m;
  const s1: Vec3 = [chi1 * Math.sin(tilt1), 0, chi1 * Math.cos(tilt1)];
  const s2: Vec3 = [0, chi2, 0];
  const omega = spinCircularOmega(m1, m2, s1, s2, [0, 0, 1], r);
  const f1 = m2 / m;
  const f2 = -m1 / m;
  const bodies: [BlackHoleBody, BlackHoleBody] = [
    { id: 'primary', kind: 'blackhole', name: 'Larger hole', mass: m1, pos: [f1 * r, 0, 0], vel: [0, f1 * r * omega, 0], chi: s1, disk: null },
    { id: 'secondary', kind: 'blackhole', name: 'Smaller hole', mass: m2, pos: [f2 * r, 0, 0], vel: [0, f2 * r * omega, 0], chi: s2, disk: null },
  ];
  // Seen from about 61 degrees off the axis (through Orion), so that the plane's wobble shows; the
  // waves are heard from 60 degrees off the starting axis, where a tipping plane changes their strength.
  const scene = pairScene('Precessing spins', bodies, 'orion');
  return { ...scene, observer: { ...scene.observer, inclination: PRECESSION.inclination } };
}

/** The third hole: its mass in solar masses, and its distance from the inner pair in that pair's gravitational radii. */
export const THIRD_MASS = 20;
export const THIRD_RADII = 60;

/** An inner pair about to merge and a third hole in orbit round it. */
export function buildThreeHoles(): Scene {
  const inner = pairBodies({ m1: KICK_MASS, m2: KICK_MASS, names: ['First hole', 'Second hole'] });
  const m = 2 * KICK_MASS;
  const r = THIRD_RADII * m;
  // The third hole and the pair circle their common centre of mass, which stays at the origin.
  const speed = Math.sqrt((m + THIRD_MASS) / r);
  const share = THIRD_MASS / (m + THIRD_MASS);
  const shift: Vec3 = [-share * r, 0, 0];
  const drift: Vec3 = [0, -share * speed, 0];
  const pair = inner.map((b) => ({ ...b, pos: add(b.pos, shift), vel: add(b.vel, drift) })) as [BlackHoleBody, BlackHoleBody];
  const third: BlackHoleBody = { id: 'third', kind: 'blackhole', name: 'Third hole', mass: THIRD_MASS, pos: [(1 - share) * r, 0, 0], vel: [0, (1 - share) * speed, 0], chi: [0, 0, 0], disk: null };
  return pairScene('Three holes', [...pair, third], 'centaurus');
}

/** What plan T24's fits make of a scene's first two holes, as they stand: for the scenario texts and their tests. */
export function predictedRemnant(scene: Scene): ReturnType<typeof remnant> {
  const [a, b] = scene.bodies as readonly [BlackHoleBody, BlackHoleBody];
  return remnant(a.mass, b.mass, a.chi, b.chi, { pos: sub(a.pos, b.pos), vel: sub(a.vel, b.vel) });
}

/** The orbital period of a scene's first two holes as they stand, sim time. */
export function orbitalPeriod(scene: Scene): number {
  const [a, b] = scene.bodies as readonly [Body, Body];
  const r = sub(a.pos, b.pos);
  const v = sub(a.vel, b.vel);
  const rate = norm(cross(r, v)) / (norm(r) * norm(r));
  return (2 * Math.PI) / rate;
}

/** The unit vector along a scene's orbital axis (of its first two holes). */
export function orbitAxis(scene: Scene): Vec3 {
  const [a, b] = scene.bodies as readonly [Body, Body];
  return normalize(cross(sub(a.pos, b.pos), sub(a.vel, b.vel)));
}
