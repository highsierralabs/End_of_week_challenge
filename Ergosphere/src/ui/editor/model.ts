// The editor's arithmetic, with no page in it (plan T15): reading a body out of a snapshot,
// positions and velocities relative to another body, the orbital-element form, the quick
// actions (circularize, escape speed), the spin as a size and two angles, and where a new body
// is put. Everything is in sim units (G = c = 1, solar masses).
//
// The one thing to know before changing anything: nothing here computes physics of its own.
// Kepler orbits come from src/physics/orbits (plan T07) and the radii and circular orbits of a
// hole from src/physics/kerr (plan T02); this file only chooses which to call and moves the
// answer into the scene's frame. Every function is total: a body at rest, a body on top of its
// centre and a spin of zero all give finite numbers, never NaN, because the result goes
// straight into an edit command.
import { add, basisFromAxis, cross, dot, norm, normalize, scale, sub, type Vec3 } from '../../contracts/math';
import { GEODESIC_RANGE_M, LIGHT_RATIO, MAX_MASSIVE_BODIES, MAX_PROBES, SPIN_MAX, type DiskSpec, type HoleParams } from '../../contracts/physics';
import { type Body, type BodyKind } from '../../contracts/scene';
import { OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, OFF_VEL, numOf, vecOf, type SimSnapshot } from '../../contracts/sim';
import { R_EARTH_M, SIM_LENGTH_M, T_EFF_SUN_K, AU_M } from '../../contracts/units';
import { type PlanetType, type StarType, inSimUnits } from '../../data/types';
import { kerrHole } from '../../physics/kerr/field';
import { horizonRadius, iscoRadius } from '../../physics/kerr/radii';
import { circularSpeedAboutHole, circularStateAboutHole } from '../../physics/orbits/hole';
import { type OrbitElements, circularSpeed, circularStateAbout, elementsFromState, escapeSpeed, stateFromElements } from '../../physics/orbits/kepler';
import { type Polar, fromPolar, toPolar } from '../kit/vector';

/** The fastest a body may be set moving, as a fraction of light speed. The scene validator caps at 0.999. */
export const SPEED_MAX = 0.99;
/** Least and greatest mass a field accepts, in solar masses. The scene validator refuses above 1e12. */
export const MASS_MIN = 1e-12;
export const MASS_MAX = 1e12;
/** The greatest eccentricity the element form accepts: beyond it the path is a straight line for every purpose here. */
export const ECCENTRICITY_MAX = 100;

// ---------------------------------------------------------------------------------------------
// Reading the snapshot.

/** One body as the editor shows it: the snapshot's numbers and its meta together. */
export interface BodyView {
  readonly index: number;
  readonly id: string;
  readonly kind: BodyKind;
  readonly name: string;
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Dimensionless spin vector; zero for anything that is not a hole. */
  readonly chi: Vec3;
  readonly radius: number;
  readonly tau: number;
  readonly disk: DiskSpec | null;
  /** Kelvin: a star's surface, a cloud's gas; null for the rest. */
  readonly temperature: number | null;
  readonly polytrope: 1.5 | 3 | null;
  readonly type: string | null;
  readonly color: string | null;
  readonly piloted: boolean;
}

/** What a position-and-velocity calculation needs of a body. */
export interface Kinematic {
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/** A body that something may orbit. */
export interface Centre extends Kinematic {
  readonly kind: BodyKind;
  readonly mass: number;
  readonly chi: Vec3;
  readonly radius: number;
}

export function bodyAt(snapshot: SimSnapshot, index: number): BodyView | null {
  const meta = snapshot.meta[index];
  if (!meta || index < 0 || index >= snapshot.n) return null;
  return {
    index,
    id: meta.id,
    kind: meta.kind,
    name: meta.name,
    mass: numOf(snapshot, index, OFF_MASS),
    pos: vecOf(snapshot, index, OFF_POS),
    vel: vecOf(snapshot, index, OFF_VEL),
    chi: vecOf(snapshot, index, OFF_CHI),
    radius: numOf(snapshot, index, OFF_RADIUS),
    tau: numOf(snapshot, index, OFF_TAU),
    disk: meta.disk,
    temperature: meta.temperature,
    polytrope: meta.polytrope,
    type: meta.type,
    color: meta.color,
    piloted: meta.piloted,
  };
}

/** The body with this id, or null when there is no snapshot or no such body. */
export function bodyOf(snapshot: SimSnapshot | null, id: string | null): BodyView | null {
  if (!snapshot || id === null) return null;
  const index = snapshot.meta.findIndex((m) => m.id === id);
  return index < 0 ? null : bodyAt(snapshot, index);
}

/** Every body of the snapshot, in its order. Bodies resolved into gas (`ghost`) are left out: they are not the visitor's to edit while they are fluid. */
export function bodiesOf(snapshot: SimSnapshot | null): BodyView[] {
  if (!snapshot) return [];
  const out: BodyView[] = [];
  for (let i = 0; i < snapshot.n; i++) {
    if (snapshot.meta[i]?.ghost) continue;
    const b = bodyAt(snapshot, i);
    if (b) out.push(b);
  }
  return out;
}

/**
 * Every body the worker holds, ghosts included. A star resolved into gas is not shown or edited,
 * but it is still in the world: it keeps its id and its name, counts towards the scene's
 * limits and still pulls. So this, not `bodiesOf`, is what a new body's id, its name, the
 * limits and its place are worked out against (Rev 2: an id minted over the visible bodies
 * alone could repeat a ghost's, and the worker refused the add).
 */
export function heldBodiesOf(snapshot: SimSnapshot | null): BodyView[] {
  if (!snapshot) return [];
  const out: BodyView[] = [];
  for (let i = 0; i < snapshot.n; i++) {
    const b = bodyAt(snapshot, i);
    if (b) out.push(b);
  }
  return out;
}

/** The parameters the Kerr functions take, for a body that is a hole. */
export function holeParamsOf(b: Pick<BodyView, 'mass' | 'chi' | 'pos' | 'vel'>): HoleParams {
  return { mass: b.mass, chi: b.chi, pos: b.pos, vel: b.vel };
}

/** The scene's form of a body, for copying it. */
export function toBody(b: BodyView): Body {
  const common = { id: b.id, name: b.name, mass: b.mass, pos: b.pos, vel: b.vel, ...(b.color ? { color: b.color } : {}) };
  switch (b.kind) {
    case 'blackhole': return { ...common, kind: 'blackhole', chi: b.chi, disk: b.disk };
    case 'star': return { ...common, kind: 'star', radius: b.radius, teff: b.temperature ?? T_EFF_SUN_K, polytrope: b.polytrope ?? 3, ...(b.type ? { type: b.type } : {}) };
    case 'planet': return { ...common, kind: 'planet', radius: b.radius };
    case 'probe': return { ...common, kind: 'probe', tau: b.tau, piloted: false };
    case 'cloud': return { ...common, kind: 'cloud', radius: b.radius, temperature: b.temperature ?? 1e4 };
  }
}

// ---------------------------------------------------------------------------------------------
// Small vector helpers.

const finite3 = (v: Vec3): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/** `v` no longer than `max`, keeping its direction. Says whether it had to be shortened. */
export function capSpeed(v: Vec3, max = SPEED_MAX): { readonly vel: Vec3; readonly capped: boolean } {
  if (!finite3(v)) return { vel: [0, 0, 0], capped: true };
  const n = norm(v);
  return n > max ? { vel: scale(v, max / n), capped: true } : { vel: v, capped: false };
}

/** `v` turned by `angle` radians about the unit vector `axis` (Rodrigues' rotation formula). */
export function rotateAbout(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}

// ---------------------------------------------------------------------------------------------
// Relative frames.

/** Position and velocity as seen from `ref`; from the scene's own frame when `ref` is null. */
export function relativeTo(b: Kinematic, ref: Kinematic | null): Kinematic {
  return ref ? { pos: sub(b.pos, ref.pos), vel: sub(b.vel, ref.vel) } : { pos: b.pos, vel: b.vel };
}

/** The scene position and velocity of something given relative to `ref`. */
export function fromRelative(rel: Kinematic, ref: Kinematic | null): Kinematic {
  return ref ? { pos: add(ref.pos, rel.pos), vel: add(ref.vel, rel.vel) } : { pos: rel.pos, vel: rel.vel };
}

/**
 * The body `body` can be said to go round: of those at least as heavy as it, the one that pulls
 * hardest on it (the greatest mass over distance squared). It is what "orbit about" and the
 * quick actions offer first. Null when there is none: the body is alone, or is the heaviest
 * thing near (a hole does not orbit the star that circles it).
 */
export function primaryOf(body: Pick<BodyView, 'id' | 'pos' | 'mass'>, bodies: readonly BodyView[]): BodyView | null {
  let best: BodyView | null = null;
  let bestPull = 0;
  for (const other of bodies) {
    if (other.id === body.id || !(other.mass > 0) || other.mass < body.mass) continue;
    const d = norm(sub(other.pos, body.pos));
    // Two bodies at one point: the pull is as large as can be, but still ordered by mass.
    const pull = d > 0 ? other.mass / (d * d) : other.mass * 1e300;
    if (pull > bestPull) { best = other; bestPull = pull; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// The orbital-element form.

/**
 * An orbit as the editor's six fields. `a` is the semi-major axis and is only meaningful for a
 * closed orbit (`bound`); an open one is sized by `q`, its closest approach, which every orbit
 * has. Angles in radians, as the elements of src/physics/orbits define them.
 */
export interface ElementForm {
  readonly bound: boolean;
  readonly a: number;
  readonly q: number;
  readonly e: number;
  readonly inc: number;
  readonly node: number;
  readonly argp: number;
  /** True anomaly: the angle from closest approach to the body. */
  readonly nu: number;
}

export type ElementKey = 'a' | 'q' | 'e' | 'inc' | 'node' | 'argp' | 'nu';

/** `mu` of the two-body problem for a body about a centre: the sum of the masses. */
const muOf = (centreMass: number, mass: number): number => Math.max(centreMass, 0) + Math.max(mass, 0);

/**
 * The orbit of `body` about `centre`, from their positions and velocities now (the osculating
 * Kepler orbit). Null when there is none to speak of: no mass to orbit, the two at one point,
 * or motion straight along the line between them.
 */
export function elementForm(body: Kinematic & { readonly mass: number }, centre: Kinematic & { readonly mass: number }): ElementForm | null {
  const mu = muOf(centre.mass, body.mass);
  if (!(mu > 0)) return null;
  const rel = relativeTo(body, centre);
  if (!finite3(rel.pos) || !finite3(rel.vel)) return null;
  const el = elementsFromState(rel.pos, rel.vel, mu);
  if (!(el.p > 0) || !Number.isFinite(el.p) || !Number.isFinite(el.e)) return null;
  const bound = el.e < 1;
  return { bound, a: bound ? el.p / (1 - el.e * el.e) : Infinity, q: el.p / (1 + el.e), e: el.e, inc: el.inc, node: el.node, argp: el.argp, nu: el.nu };
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * The elements after the visitor changed one field. Changing the size keeps the shape; changing
 * the eccentricity keeps the semi-major axis while the orbit stays closed, and the closest
 * approach otherwise (an open orbit has no semi-major axis to keep). On an open orbit the true
 * anomaly is held inside the asymptotes, where the body actually is.
 */
export function withElement(form: ElementForm, key: ElementKey, value: number): OrbitElements {
  let { e, inc, node, argp, nu } = form;
  let p = form.q * (1 + form.e);
  if (Number.isFinite(value)) {
    if (key === 'a' && form.bound && value > 0) p = value * (1 - e * e);
    else if (key === 'q' && value > 0) p = value * (1 + e);
    else if (key === 'e') {
      const next = clamp(value, 0, ECCENTRICITY_MAX);
      p = form.bound && next < 1 ? form.a * (1 - next * next) : form.q * (1 + next);
      e = next;
    } else if (key === 'inc') inc = clamp(value, 0, Math.PI);
    else if (key === 'node') node = value;
    else if (key === 'argp') argp = value;
    else if (key === 'nu') nu = value;
  }
  if (e >= 1) {
    // Beyond the asymptote, cos(nu) < -1/e, there is no orbit. Keep a little inside it.
    const limit = Math.acos(-1 / Math.max(e, 1)) * 0.999;
    const signed = Math.atan2(Math.sin(nu), Math.cos(nu));
    nu = clamp(signed, -limit, limit);
  }
  return { p, e, inc, node, argp, nu };
}

/** Scene position and velocity of a body of mass `mass` on the orbit `el` about `centre`. */
export function stateOfElements(el: OrbitElements, centre: Kinematic & { readonly mass: number }, mass: number): Kinematic {
  const rel = stateFromElements(el, muOf(centre.mass, mass));
  return fromRelative(rel, centre);
}

// ---------------------------------------------------------------------------------------------
// Quick actions.

/** Unit vector along `v`, or null when it has no length. */
function unitOrNull(v: Vec3): Vec3 | null {
  const n = norm(v);
  return n > 0 && Number.isFinite(n) ? scale(v, 1 / n) : null;
}

/** The spin axis of a centre that is a spinning hole, else null. */
function spinAxisOf(centre: Pick<Centre, 'kind' | 'chi'>): Vec3 | null {
  return centre.kind === 'blackhole' && norm(centre.chi) > 1e-9 ? unitOrNull(centre.chi) : null;
}

/**
 * The normal of the plane a body should circle its centre in: the plane it is already moving
 * in when it has one, else the plane through it that is closest to the centre's equator (its
 * spin axis, or the scene's z axis).
 */
export function orbitPlaneNormal(body: Kinematic, centre: Pick<Centre, 'kind' | 'chi' | 'pos' | 'vel'>): Vec3 {
  const rel = relativeTo(body, centre);
  const rHat = unitOrNull(rel.pos);
  if (!rHat) return spinAxisOf(centre) ?? [0, 0, 1];
  const h = cross(rel.pos, rel.vel);
  if (norm(h) > 1e-12 * norm(rel.pos) * norm(rel.vel)) return normalize(h);
  const axis = spinAxisOf(centre) ?? [0, 0, 1];
  const inPlane = sub(axis, scale(rHat, dot(axis, rHat)));
  return unitOrNull(inPlane) ?? basisFromAxis(rHat)[0];
}

/**
 * The speed of a circular orbit of `body` about `centre` at the distance it is at now, in the
 * plane with normal `normal`. Newton's `sqrt(mu / r)` with `mu` the sum of the masses, which in
 * the scene's coordinates is also exact for a light body about a hole without spin. For a light
 * body in the equatorial plane of a spinning hole, within the range where the simulation moves
 * it on the hole's geodesics, it is the Kerr circular orbit of plan T02.
 */
export function circularSpeedAt(body: Kinematic & { readonly mass: number }, centre: Centre, normal: Vec3): number {
  const rel = sub(body.pos, centre.pos);
  const r = norm(rel);
  if (!(r > 0)) return 0;
  const axis = spinAxisOf(centre);
  if (axis && body.mass < LIGHT_RATIO * centre.mass && r < GEODESIC_RANGE_M * centre.mass) {
    const a = Math.min(norm(centre.chi), 1) * centre.mass;
    const equatorial = Math.abs(dot(rel, axis)) <= 1e-6 * r;
    const along = dot(normal, axis);
    if (equatorial && Math.abs(along) > 1 - 1e-9 && r > a) {
      // The equatorial circle of Boyer-Lindquist radius rBL lies at the distance sqrt(rBL^2 + a^2).
      const rBL = Math.sqrt(r * r - a * a);
      const speed = circularSpeedAboutHole(holeParamsOf(centre), rBL, along > 0 ? 1 : -1);
      if (Number.isFinite(speed)) return speed;
    }
  }
  return circularSpeed(r, muOf(centre.mass, body.mass));
}

/** The velocity that puts `body` on a circular orbit about `centre` from where it is, keeping the way it already goes round. */
export function circularVelocity(body: Kinematic & { readonly mass: number }, centre: Centre): { readonly vel: Vec3; readonly capped: boolean } {
  const rHat = unitOrNull(sub(body.pos, centre.pos));
  if (!rHat) return { vel: centre.vel, capped: false };
  const normal = orbitPlaneNormal(body, centre);
  const tangent = cross(normal, rHat);
  const speed = circularSpeedAt(body, centre, normal);
  const relative = capSpeed(scale(tangent, speed));
  const whole = capSpeed(add(centre.vel, relative.vel));
  return { vel: whole.vel, capped: relative.capped || whole.capped };
}

/**
 * The velocity at which `body` just escapes `centre` from where it is: Newton's
 * `sqrt(2 mu / r)`, along the way it is already moving relative to the centre, or along a
 * circular orbit's direction when it is at rest.
 */
export function escapeVelocity(body: Kinematic & { readonly mass: number }, centre: Centre): { readonly vel: Vec3; readonly capped: boolean } {
  const rel = relativeTo(body, centre);
  const r = norm(rel.pos);
  if (!(r > 0)) return { vel: centre.vel, capped: false };
  const direction = unitOrNull(rel.vel) ?? cross(orbitPlaneNormal(body, centre), scale(rel.pos, 1 / r));
  const relative = capSpeed(scale(direction, escapeSpeed(r, muOf(centre.mass, body.mass))));
  const whole = capSpeed(add(centre.vel, relative.vel));
  return { vel: whole.vel, capped: relative.capped || whole.capped };
}

// ---------------------------------------------------------------------------------------------
// Spin.

/**
 * The axis a hole's first spin is about: the scene's +z, so that a disk lies in the x-y plane
 * like everything else in a new scene. (The kit's own default for a vector of no length is +x,
 * which suits a velocity and not a spin.)
 */
export const DEFAULT_SPIN_AXIS: Pick<Polar, 'tilt' | 'turn'> = { tilt: 0, turn: 0 };

/** A spin vector as its size and the two angles of its axis; `keep` is the axis to show while the size is zero. */
export function spinPolar(chi: Vec3, keep: Pick<Polar, 'tilt' | 'turn'> = DEFAULT_SPIN_AXIS): Polar {
  return toPolar(chi, keep);
}

/** The spin vector of this size and axis, the size held between 0 and `SPIN_MAX`. */
export function chiFromPolar(size: number, tilt: number, turn: number): Vec3 {
  const s = Number.isFinite(size) ? clamp(size, 0, SPIN_MAX) : 0;
  return fromPolar({ size: s, tilt, turn });
}

/** The direction about which `other` goes round `hole` now (its orbital angular momentum), or null when it has none. */
export function orbitAxisAbout(hole: Kinematic, other: Kinematic): Vec3 | null {
  const rel = relativeTo(other, hole);
  const h = cross(rel.pos, rel.vel);
  return norm(h) > 1e-12 * norm(rel.pos) * norm(rel.vel) ? unitOrNull(h) : null;
}

// ---------------------------------------------------------------------------------------------
// New bodies.

export type AddableKind = 'blackhole' | 'star' | 'planet' | 'probe';

/** What a new body is, before it has a place: everything but id, position and velocity. */
export interface NewBodySpec {
  readonly kind: AddableKind;
  readonly name: string;
  readonly mass: number;
  readonly radius: number;
  readonly teff?: number;
  readonly polytrope?: 1.5 | 3;
  readonly type?: string;
  readonly color?: string;
}

/** Mass of a hole added from the menu, in solar masses: a stellar hole, for the visitor to change. */
export const NEW_HOLE_MASS = 10;

export function holeSpec(): NewBodySpec {
  return { kind: 'blackhole', name: 'Black hole', mass: NEW_HOLE_MASS, radius: 0 };
}

export function starSpec(type: StarType): NewBodySpec {
  return { kind: 'star', name: type.name, mass: inSimUnits(type.mass), radius: inSimUnits(type.radius), teff: type.teff.value, polytrope: type.polytrope, type: type.id };
}

export function planetSpec(type: PlanetType): NewBodySpec {
  return { kind: 'planet', name: type.name, mass: inSimUnits(type.gm), radius: inSimUnits(type.meanRadius), color: type.color };
}

export function probeSpec(): NewBodySpec {
  return { kind: 'probe', name: 'Probe', mass: 0, radius: 0 };
}

/** The star type whose mass, radius and temperature a star still has, or null once any was changed. */
export function starTypeMatching(types: readonly StarType[], mass: number, radius: number, teff: number | null): StarType | null {
  const near = (x: number, y: number): boolean => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));
  return types.find((t) => near(inSimUnits(t.mass), mass) && near(inSimUnits(t.radius), radius) && teff !== null && near(t.teff.value, teff)) ?? null;
}

const ID_PREFIX: Readonly<Record<BodyKind, string>> = { blackhole: 'hole', star: 'star', planet: 'planet', probe: 'probe', cloud: 'cloud' };

/** An id no body of the scene has: "star-2". */
export function mintId(kind: BodyKind, taken: ReadonlySet<string>): string {
  const prefix = ID_PREFIX[kind];
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/** `base`, or `base 2`, `base 3`... when the name is taken. Held to the 80 characters a scene allows. */
export function uniqueName(base: string, taken: ReadonlySet<string>): string {
  const stem = base.trim().slice(0, 72) || 'Body';
  if (!taken.has(stem)) return stem;
  let n = 2;
  while (taken.has(`${stem} ${n}`)) n++;
  return `${stem} ${n}`;
}

/** Why no more bodies of this kind can be added, in a visitor's words; null when one can. `bodies` is every body the worker holds (`heldBodiesOf`): a ghost counts. */
export function addRefusal(kind: BodyKind, bodies: readonly Pick<BodyView, 'kind'>[]): string | null {
  const probes = bodies.filter((b) => b.kind === 'probe').length;
  const massive = bodies.length - probes;
  if (kind === 'probe') return probes >= MAX_PROBES ? `A scene holds at most ${MAX_PROBES} probes.` : null;
  return massive >= MAX_MASSIVE_BODIES ? `A scene holds at most ${MAX_MASSIVE_BODIES} bodies with mass.` : null;
}

/** How far from a body's centre its surface or horizon reaches: what another body must stay outside of. */
export function extentOf(b: Pick<BodyView, 'kind' | 'mass' | 'chi' | 'radius'>): number {
  if (b.kind === 'blackhole') return horizonRadius(kerrHole(b.mass, Math.min(norm(b.chi), 1)));
  return Math.max(b.radius, 0);
}

/**
 * The least distance from `centre` at which a new body is put on a circular orbit. About a hole:
 * well outside the innermost stable orbit and the horizon, so the orbit lasts. About anything
 * else: clear of both surfaces.
 */
export function safeOrbitRadius(centre: Centre, spec: Pick<NewBodySpec, 'kind' | 'mass' | 'radius'>): number {
  const own = spec.kind === 'blackhole' ? 2 * spec.mass : Math.max(spec.radius, 0);
  if (centre.kind === 'blackhole') {
    const hole = kerrHole(centre.mass, Math.min(norm(centre.chi), 1));
    const least = Math.max(1.5 * iscoRadius(hole, 1), 3 * horizonRadius(hole));
    // Two holes: keep them several times their combined size apart, or they merge at once.
    return spec.kind === 'blackhole' ? Math.max(least + 3 * own, 10 * (centre.mass + spec.mass)) : least + own;
  }
  return 2 * (Math.max(centre.radius, 0) + own);
}

/** The camera as placement needs it: where it is and which way is right on the screen. */
export interface PlacementCamera {
  readonly pos: Vec3;
  readonly right: Vec3;
}

export interface Placement extends Kinematic {
  /** The body it was put in orbit about, or null when it was put at rest. */
  readonly centreId: string | null;
  /** The orbit's radius: the distance from the centre for a Kepler orbit, the Boyer-Lindquist radius for one about a hole. */
  readonly radius: number;
  /** True when the circular orbit is the hole's own (Kerr); false for a Kepler orbit. */
  readonly relativistic: boolean;
}

/** One astronomical unit in sim lengths: how far out a body is put about a centre with no size to go by. */
const AU_SIM = AU_M / SIM_LENGTH_M;
/** The golden angle: successive tries at this spacing never line up. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** A new body's distance from the centre as a fraction of the camera's: beside the centre on the screen, well inside the view. */
const VIEW_FRACTION = 0.25;

/** The circular orbit of radius `r` and phase `phase` about `centre` for a body of this mass, and which law it used. */
function circularAbout(centre: Centre, mass: number, r: number, normal: Vec3, phase: number): Kinematic & { readonly relativistic: boolean } {
  const light = mass < LIGHT_RATIO * centre.mass;
  if (centre.kind === 'blackhole' && light && r < GEODESIC_RANGE_M * centre.mass) {
    const s = circularStateAboutHole(holeParamsOf(centre), r, 1, phase);
    if (finite3(s.pos) && finite3(s.vel)) return { pos: s.pos, vel: s.vel, relativistic: true };
  }
  const s = circularStateAbout(centre, mass, r, normal, phase);
  return { pos: s.pos, vel: s.vel, relativistic: false };
}

/**
 * Where a new body goes: on a circular orbit about the focused body (or, with no focus, the
 * heaviest body), in that body's equatorial plane, beside it as the camera sees it. So "add"
 * never drops something at the origin on top of a hole. The orbit is at least `safeOrbitRadius`
 * out, and the place is moved round the orbit, then outward, until it is clear of every other
 * body. With nothing to orbit, the body is put at rest at the origin.
 */
export function placeNewBody(spec: NewBodySpec, bodies: readonly BodyView[], focusId: string | null, camera: PlacementCamera | null): Placement {
  const massive = bodies.filter((b) => b.mass > 0);
  const centre = massive.find((b) => b.id === focusId) ?? massive.reduce<BodyView | null>((best, b) => (!best || b.mass > best.mass ? b : best), null);
  if (!centre) return { pos: [0, 0, 0], vel: [0, 0, 0], centreId: null, radius: 0, relativistic: false };

  const normal = spinAxisOf(centre) ?? [0, 0, 1];
  const least = safeOrbitRadius(centre, spec);
  const viewed = camera && finite3(camera.pos) ? VIEW_FRACTION * norm(sub(camera.pos, centre.pos)) : 0;
  const fallback = centre.kind === 'blackhole' ? 20 * centre.mass : centre.radius > 0 ? 50 * centre.radius : AU_SIM;
  let r = Math.max(least, viewed > 0 ? viewed : fallback);

  // The phase that puts the body where the camera's right-hand side is, measured with the
  // orbit's own zero and quarter-turn points so it holds for either law.
  const p0 = sub(circularAbout(centre, spec.mass, r, normal, 0).pos, centre.pos);
  const p90 = sub(circularAbout(centre, spec.mass, r, normal, Math.PI / 2).pos, centre.pos);
  const wanted = camera && finite3(camera.right) ? camera.right : p0;
  const phase0 = Math.atan2(dot(wanted, p90), dot(wanted, p0)) || 0;

  const own = spec.kind === 'blackhole' ? 2 * spec.mass : Math.max(spec.radius, 0);
  const clearOf = (pos: Vec3, radius: number): boolean => bodies.every((b) => {
    if (b.id === centre.id) return true;
    // Three times a horizon or a surface, and never closer than a tenth of the orbit: a new
    // body must not start inside something or about to hit it.
    const room = Math.max(3 * (extentOf(b) + own), 0.1 * radius);
    return norm(sub(pos, b.pos)) >= room;
  });

  for (let grow = 0; grow < 12; grow++) {
    for (let k = 0; k < 16; k++) {
      const s = circularAbout(centre, spec.mass, r, normal, phase0 + k * GOLDEN_ANGLE);
      if (clearOf(s.pos, r)) {
        const v = capSpeed(s.vel);
        return { pos: s.pos, vel: v.vel, centreId: centre.id, radius: r, relativistic: s.relativistic };
      }
    }
    r *= 1.5;
  }
  // Crowded beyond reason (a neighbour far larger than the orbits tried): go out past every
  // other body by enough that any place on the circle is clear of it. For a body at distance d
  // from the centre needing `room`, a circle of radius above (d + room) / 0.9 stays both `room`
  // and a tenth of its own radius away.
  let beyond = r;
  for (const b of bodies) {
    if (b.id === centre.id) continue;
    beyond = Math.max(beyond, (norm(sub(b.pos, centre.pos)) + 3 * (extentOf(b) + own)) / 0.9);
  }
  r = beyond * 1.01;
  const s = circularAbout(centre, spec.mass, r, normal, phase0);
  return { pos: s.pos, vel: capSpeed(s.vel).vel, centreId: centre.id, radius: r, relativistic: s.relativistic };
}

/** A whole scene body from a spec, an id, a name and a place. */
export function makeBody(spec: NewBodySpec, id: string, name: string, at: Kinematic): Body {
  const common = { id, name, mass: spec.mass, pos: at.pos, vel: at.vel, ...(spec.color ? { color: spec.color } : {}) };
  switch (spec.kind) {
    case 'blackhole': return { ...common, kind: 'blackhole', chi: [0, 0, 0], disk: null };
    case 'star': return { ...common, kind: 'star', radius: spec.radius, teff: spec.teff ?? T_EFF_SUN_K, polytrope: spec.polytrope ?? 3, ...(spec.type ? { type: spec.type } : {}) };
    case 'planet': return { ...common, kind: 'planet', radius: spec.radius > 0 ? spec.radius : R_EARTH_M / SIM_LENGTH_M };
    case 'probe': return { ...common, kind: 'probe', tau: 0, piloted: false };
  }
}

/** The new body the add menu makes: `spec` with a fresh id and name, placed by `placeNewBody`. `bodies` is every body the worker holds (`heldBodiesOf`), so the id and the name are free of a ghost's too. */
export function newBody(spec: NewBodySpec, bodies: readonly BodyView[], focusId: string | null, camera: PlacementCamera | null): Body {
  const id = mintId(spec.kind, new Set(bodies.map((b) => b.id)));
  const name = uniqueName(spec.name, new Set(bodies.map((b) => b.name)));
  return makeBody(spec, id, name, placeNewBody(spec, bodies, focusId, camera));
}

/** How far round its orbit a copy is put ahead of the original: 20 degrees. */
export const COPY_LEAD = (20 * Math.PI) / 180;

/**
 * A copy of `body` that does not sit on top of it. When the body goes round something, the copy
 * is the same orbit a little further on (turned about the orbit's axis, so it has the same
 * shape and speed). Otherwise it is set a few of its own sizes to one side, moving alike.
 * `bodies` is every body the worker holds (`heldBodiesOf`).
 */
export function copyOf(body: BodyView, bodies: readonly BodyView[]): Body {
  const id = mintId(body.kind, new Set(bodies.map((b) => b.id)));
  const name = uniqueName(`${body.name} copy`, new Set(bodies.map((b) => b.name)));
  const primary = primaryOf(body, bodies);
  let at: Kinematic;
  const axis = primary ? orbitAxisAbout(primary, body) : null;
  if (primary && axis) {
    const rel = relativeTo(body, primary);
    at = fromRelative({ pos: rotateAbout(rel.pos, axis, COPY_LEAD), vel: rotateAbout(rel.vel, axis, COPY_LEAD) }, primary);
  } else {
    const step = Math.max(4 * extentOf(body), body.kind === 'probe' ? 1 : 0, 1e-6);
    at = { pos: add(body.pos, [step, 0, 0]), vel: body.vel };
  }
  return { ...toBody(body), id, name, pos: at.pos, vel: at.vel };
}
