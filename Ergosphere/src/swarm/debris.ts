// A torn planet's debris as swarm particles (plan T33 Rev 2, backlog B11): the cloud the debris
// layer lays out when the Roche system (src/sim/systems/roche) reports a planet torn apart.
// Pure and seeded: the same disruption gives the same particles everywhere.
//
// The one thing to know before changing anything: every particle starts with the planet's own
// velocity, and only its place differs, spread through the planet's volume. This is the
// "frozen-in" picture of tidal disruption (Lacy, Townes and Hollenbach 1982; Rees 1988; as stated
// by Stone, Sari and Loeb 2013, arXiv:1210.3374, section 2): when the body comes apart each piece
// keeps the motion it had, so the pieces nearer the heavy body are more tightly bound to it than
// the far ones, by about G M R / d^2 per unit mass across the planet (their eq. 3). That spread of
// orbital energies, and nothing added by hand, is what shears the cloud into a stream: the near
// half falls back on tighter orbits, the far half flies out. The test measures it.
import { createRng, type Vec3 } from '../contracts/math';
import { polytrope, polytropeRadiusOfMass } from '../physics/tidal/laneemden';
import { type Rigidity } from '../physics/tidal/roche';
import { type SwarmSample } from './sample';

/** What the sampler needs of a disruption: the planet and its primary at that moment. Sim units, scene coordinates. */
export interface DebrisSource {
  readonly mass: number;
  readonly radius: number;
  readonly rigidity: Rigidity;
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly primaryPos: Vec3;
  readonly primaryVel: Vec3;
}

/**
 * The polytropic index the debris' density follows: a gas giant is close to n = 1 (the
 * pressure of its hydrogen rises about as the square of the density: Hubbard 1984, "Planetary
 * interiors", as usually cited, not opened; Jupiter's density profile is near the n = 1 sine
 * curve), a rocky or icy body is taken as uniform (n = 0); its iron core is left out.
 */
export const DEBRIS_INDEX: Readonly<Record<Rigidity, number>> = { fluid: 1, rigid: 0 };

/** Radius holding each 1/(TABLE - 1) of the mass, for n = 0 and n = 1, in units of the planet's radius. */
const TABLE = 257;
const radiusTables = new Map<number, Float64Array>();

function radiusTable(n: number): Float64Array {
  let table = radiusTables.get(n);
  if (table) return table;
  table = new Float64Array(TABLE);
  if (n === 0) {
    for (let k = 0; k < TABLE; k++) table[k] = Math.cbrt(k / (TABLE - 1));
  } else {
    const star = polytrope(n, 1, 1);
    for (let k = 0; k < TABLE; k++) table[k] = polytropeRadiusOfMass(star, k / (TABLE - 1));
  }
  radiusTables.set(n, table);
  return table;
}

/** The radius (in planet radii) inside which a share `u` of the mass lies, by linear interpolation of the table. */
export function debrisRadiusOfMass(rigidity: Rigidity, u: number): number {
  const table = radiusTable(DEBRIS_INDEX[rigidity]);
  const x = Math.min(1, Math.max(0, u)) * (TABLE - 1);
  const k = Math.min(TABLE - 2, Math.floor(x));
  const f = x - k;
  return table[k]! * (1 - f) + table[k + 1]! * f;
}

/**
 * `count` debris particles of the planet, relative to the primary: positions spread through the
 * planet with its density profile, each with the planet's velocity relative to the primary.
 * Population 0 for all. The planet's own spin is left out (the notes say so).
 */
export function sampleDebris(src: DebrisSource, count: number, seed: number): SwarmSample {
  const rng = createRng(seed);
  const pos = new Float64Array(3 * count);
  const vel = new Float64Array(3 * count);
  const rel: Vec3 = [src.pos[0] - src.primaryPos[0], src.pos[1] - src.primaryPos[1], src.pos[2] - src.primaryPos[2]];
  const v: Vec3 = [src.vel[0] - src.primaryVel[0], src.vel[1] - src.primaryVel[1], src.vel[2] - src.primaryVel[2]];
  for (let k = 0; k < count; k++) {
    const r = src.radius * debrisRadiusOfMass(src.rigidity, rng.next());
    const z = 2 * rng.next() - 1;
    const phi = 2 * Math.PI * rng.next();
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    pos[3 * k] = rel[0] + r * s * Math.cos(phi);
    pos[3 * k + 1] = rel[1] + r * s * Math.sin(phi);
    pos[3 * k + 2] = rel[2] + r * z;
    vel[3 * k] = v[0];
    vel[3 * k + 1] = v[1];
    vel[3 * k + 2] = v[2];
  }
  return { count, pos, vel, population: new Uint8Array(count) };
}

/** Debris particles at each quality tier: half a belt's, since several planets may be torn in one scene. */
export const DEBRIS_COUNTS = { phone: 2048, laptop: 4096, desktop: 8192, ultra: 16384 } as const;

/** A seed for a disruption: its scene's number and its place in the scene. */
export function debrisSeed(scene: number, seq: number): number {
  return (0x5eed + 7919 * scene + 104729 * seq) >>> 0;
}

/**
 * A planet's colour as the linear radiance one debris point adds, from its #rrggbb colour (the
 * sRGB curve undone) scaled to `gain`; grey when it has none.
 */
export function debrisColour(hex: string | null, gain: number): [number, number, number] {
  const m = hex ? /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex) : null;
  const lin = (c: string): number => {
    const x = parseInt(c, 16) / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  const rgb: [number, number, number] = m ? [lin(m[1]!), lin(m[2]!), lin(m[3]!)] : [0.5, 0.5, 0.5];
  // Scaled so the brightest channel is `gain`, and none falls below a tenth of it, so a dark planet's debris still shows.
  const top = Math.max(rgb[0], rgb[1], rgb[2], 1e-6);
  return [Math.max(0.1, rgb[0] / top) * gain, Math.max(0.1, rgb[1] / top) * gain, Math.max(0.1, rgb[2] / top) * gain];
}
