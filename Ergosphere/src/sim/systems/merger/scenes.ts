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
import { DEG, defaultView, sceneOf, viewFrom } from '../../../scenarios/helpers';

/** Orbits before hand-over that every scene here starts at. */
export const START_ORBITS = 4;

export interface PairSpec {
  readonly m1: number;
  readonly m2: number;
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  readonly names?: readonly [string, string];
}

const placed = new Map<string, SkipState>();

/** Where a pair of these masses stands `orbits` orbits before hand-over, in the x-y plane, hole 1 on the +x side. Kept after the first call. */
export function startOf(m1: number, m2: number, orbits = START_ORBITS): SkipState {
  const key = `${m1}|${m2}|${orbits}`;
  let state = placed.get(key);
  if (!state) {
    state = skipTo({ m1, m2 }, orbits);
    placed.set(key, state);
  }
  return state;
}

/** The two holes of a pair `START_ORBITS` before hand-over, their centre of mass at rest at the origin. Ids 'primary' (the first mass) and 'secondary'. */
export function pairBodies(spec: PairSpec): [BlackHoleBody, BlackHoleBody] {
  const s = startOf(spec.m1, spec.m2);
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

/** A scene of a pair and whatever goes with it, the camera on the first hole from far enough to see both. */
function pairScene(name: string, given: readonly Body[], polar: number): Scene {
  const bodies = given.map((body): Body => (body.kind === 'blackhole' ? { ...body, pos: plain(body.pos), vel: plain(body.vel), chi: plain(body.chi) } : { ...body, pos: plain(body.pos), vel: plain(body.vel) }));
  const [a, b] = bodies as unknown as readonly [Body, Body];
  const separation = norm(sub(a.pos, b.pos));
  return sceneOf(name, bodies, a.id, viewFrom({ target: a.id, distance: 4 * separation, polar }), defaultView(bodies));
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
  const bodies = pairBodies({ m1, m2, names: ['Larger hole', 'Smaller hole'] });
  const scene = pairScene('GW150914', bodies, 50 * DEG);
  const distance = GW150914 ? inSimUnits(GW150914.distance) : scene.observer.distance;
  return { ...scene, observer: { distance, inclination: 0, azimuth: 0 } };
}

/** The mass of each hole of the supermassive pair: that of the hole at the centre of our galaxy, from plan T09's table. */
export function giantMass(): number {
  if (!SGR_A) throw new Error('the data table has no Sagittarius A*');
  return inSimUnits(SGR_A.mass);
}

/** Two equal supermassive holes. */
export function buildGiants(): Scene {
  const m = giantMass();
  return pairScene('Two giants', pairBodies({ m1: m, m2: m, names: ['First hole', 'Second hole'] }), 50 * DEG);
}

/** The masses of the lopsided pair, solar masses. */
export const LOPSIDED = [50, 5] as const;

/** A pair of mass ratio ten to one. */
export function buildTenToOne(): Scene {
  return pairScene('Ten to one', pairBodies({ m1: LOPSIDED[0], m2: LOPSIDED[1] }), 50 * DEG);
}

/** Mass of each hole of the superkick pair, and the size of the spins. */
export const KICK_MASS = 30;
export const KICK_SPIN = 0.9;

/**
 * The two spins of the superkick pair: equal and opposite, lying in the orbital plane, along
 * the line that will join the holes when the model takes over. The fitted kick is largest for
 * spins along that line (plan T24's recoil.ts: its phase angle is measured from it); the line
 * is predicted from the orbits the placement counted, which is good to a twelfth of a turn.
 * The dynamics carry no spin terms yet, so the spins keep their direction on the way in.
 */
export function kickSpins(): readonly [Vec3, Vec3] {
  const s = startOf(KICK_MASS, KICK_MASS);
  const angle = 2 * Math.PI * (s.orbits - Math.floor(s.orbits));
  // The pair starts along +x and turns about +z.
  const line: Vec3 = [Math.cos(angle), Math.sin(angle), 0];
  return [scale(line, KICK_SPIN), scale(line, -KICK_SPIN)];
}

/** Two equal holes with opposite spins in the orbital plane. */
export function buildSuperkick(): Scene {
  const [chi1, chi2] = kickSpins();
  // Seen from lower down, because the remnant leaves along the orbit's axis.
  return pairScene('Superkick', pairBodies({ m1: KICK_MASS, m2: KICK_MASS, chi1, chi2, names: ['First hole', 'Second hole'] }), 72 * DEG);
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
  return pairScene('A planet round two giants', [...pair, planet], 50 * DEG);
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
  return pairScene('Three holes', [...pair, third], 50 * DEG);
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
