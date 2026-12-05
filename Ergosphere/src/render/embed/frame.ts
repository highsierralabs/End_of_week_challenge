// What the embedding diagram draws this frame, worked out on the CPU in Float64 (plan T36): which
// holes get a funnel, the plane the funnels hang from, each funnel's rim, the special rings, and
// where each body's marker sits on the surface. The layer turns this into uniforms; the tests
// check it without a GPU.
//
// The one thing to know before changing anything: `surfaceDepth` here and the vertex shader's
// sum of `zetaAt` depths in embed.glsl.ts are the same rule, so a marker sits on the drawn
// surface. Change both or neither. Depth is measured from each hole's rim (Z grows without bound
// with distance), and the depths of several holes are added, which is illustrative only.
import { basisFromAxis, norm, type Vec3 } from '../../contracts/math';
import { BODY_STRIDE, OFF_POS, holesOf, type SimSnapshot } from '../../contracts/sim';
import { circumferentialRadius, embeddingTable, wellDepth, zetaAt, type EmbedTable } from '../../physics/embed/embedding';
import { iscoRadius, photonOrbitRadius } from '../../physics/kerr/radii';
import { orbitNormal } from '../gw/shared';

/** Funnels drawn at most: the heaviest holes. The shader's arrays have this size. */
export const EMBED_HOLES = 4;
/** Markers drawn at most. */
export const EMBED_MAX_MARKERS = 512;
/** The rim lies this many times the camera's distance from the hole... */
export const EMBED_RIM_PER_DISTANCE = 1.5;
/** ...and never closer than this many masses, so the innermost stable orbit is always inside it. */
export const EMBED_RIM_MIN_M = 12;
/** The surface fades out from this fraction of the rim to the rim. */
export const EMBED_RIM_FADE_FROM = 0.55;
/** An exaggerated funnel's throat lies at most this many rim radii below its rim. */
export const EMBED_MAX_DEPTH_PER_RIM = 0.4;
/** Below this spin a lone hole's equator is not a plane worth following; the orbits' plane is used. */
const SPIN_AXIS_MIN = 1e-3;

/** The special rings of one funnel, as circumferential radii in units of the hole's mass. */
export interface EmbedRings {
  /** Horizon (2 for every spin), prograde and retrograde photon orbit, prograde and retrograde innermost stable orbit. */
  readonly radii: readonly [number, number, number, number, number];
  /** False when the retrograde rings coincide with the prograde ones (no spin). */
  readonly retrograde: boolean;
}

export interface EmbedHole {
  readonly index: number;
  readonly id: string;
  /** Sim lengths. */
  readonly mass: number;
  readonly table: EmbedTable;
  /** The hole's position moved along the normal onto the base plane, sim units. */
  readonly centre: Vec3;
  /** The rim's circumferential radius, sim lengths. */
  readonly rim: number;
  /** Z/M at the rim. */
  readonly rimZeta: number;
  readonly rings: EmbedRings;
}

export interface EmbedMarker {
  /** Index of the body in the snapshot. */
  readonly index: number;
  readonly kind: string;
  /** The body's position, sim units. */
  readonly body: Vec3;
  /** Where its marker sits on the surface, sim units. */
  readonly marker: Vec3;
  /** 0 to 1: how much of the surface is drawn there (the rim's fade). */
  readonly alpha: number;
}

export interface EmbedFrame {
  readonly holes: readonly EmbedHole[];
  /** Unit normal of the base plane; the funnels hang along -normal. */
  readonly normal: Vec3;
  /** Two unit vectors in the plane, with `normal` a right-handed basis. */
  readonly e1: Vec3;
  readonly e2: Vec3;
  /** A point of the base plane (the heaviest hole), sim units. */
  readonly base: Vec3;
  readonly markers: readonly EmbedMarker[];
  /** Per funnel, where its throat (the horizon's centre) lies, sim units: a line joins it to the hole. */
  readonly throats: readonly Vec3[];
  /** The depth scale applied: 1 is true depth. */
  readonly exaggeration: number;
  /** The depth scale asked for; larger than `exaggeration` when that was limited. */
  readonly requested: number;
}

/** Tables by spin (to four decimals): building one takes about a millisecond, so keep a few. */
const tables = new Map<number, EmbedTable>();
export function tableFor(chi: number): EmbedTable {
  const key = Math.round(Math.min(0.9999, Math.max(0, chi)) * 1e4) / 1e4;
  let t = tables.get(key);
  if (!t) {
    if (tables.size >= 16) tables.clear();
    t = embeddingTable(key);
    tables.set(key, t);
  }
  return t;
}

/** The special rings of a hole of dimensionless spin chi (T02's radii, made circumferential). */
export function ringsFor(chi: number): EmbedRings {
  const c = Math.min(0.9999, Math.max(0, chi));
  const hole = { mass: 1, a: c };
  const R = (r: number): number => circumferentialRadius(r, 1, c);
  return {
    radii: [2, R(photonOrbitRadius(hole, 1)), R(photonOrbitRadius(hole, -1)), R(iscoRadius(hole, 1)), R(iscoRadius(hole, -1))],
    retrograde: c > SPIN_AXIS_MIN,
  };
}

/**
 * The depth of the drawn surface below the base plane at a point of the plane (sim units), before
 * exaggeration: the sum over the funnels of each one's depth below its rim at the point's distance
 * from that hole. Twin of the vertex shader's sum.
 */
export function surfaceDepth(holes: readonly EmbedHole[], normal: Vec3, x: number, y: number, z: number): number {
  let d = 0;
  for (const h of holes) {
    const dx = x - h.centre[0];
    const dy = y - h.centre[1];
    const dz = z - h.centre[2];
    const along = dx * normal[0] + dy * normal[1] + dz * normal[2];
    const R = Math.hypot(dx - along * normal[0], dy - along * normal[1], dz - along * normal[2]);
    d += wellDepth(h.table, h.mass, h.rim, R);
  }
  return d;
}

/** How much of the surface is drawn at a point: the rim fade of the hole whose sheet reaches it best. */
function rimAlpha(holes: readonly EmbedHole[], normal: Vec3, x: number, y: number, z: number): number {
  let best = 0;
  for (const h of holes) {
    const dx = x - h.centre[0];
    const dy = y - h.centre[1];
    const dz = z - h.centre[2];
    const along = dx * normal[0] + dy * normal[1] + dz * normal[2];
    const R = Math.hypot(dx - along * normal[0], dy - along * normal[1], dz - along * normal[2]);
    const t = (R - EMBED_RIM_FADE_FROM * h.rim) / ((1 - EMBED_RIM_FADE_FROM) * h.rim);
    const s = t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t);
    best = Math.max(best, s);
  }
  return best;
}

/**
 * The plane's normal: a lone spinning hole's spin axis (its equator is the slice the diagram is
 * of); otherwise the direction of the massive bodies' orbital angular momentum (T26's rule),
 * kept in `prev` from frame to frame; +z when there is neither.
 */
export function planeNormal(snapshot: SimSnapshot, prev: [number, number, number]): Vec3 {
  const holes = holesOf(snapshot);
  if (holes.length === 1) {
    const chi = holes[0]!.hole.chi;
    const c = norm(chi);
    if (c > SPIN_AXIS_MIN && Number.isFinite(c)) {
      prev[0] = chi[0] / c;
      prev[1] = chi[1] / c;
      prev[2] = chi[2] / c;
      return [prev[0], prev[1], prev[2]];
    }
  }
  if (!(Math.hypot(prev[0], prev[1], prev[2]) > 0.5)) {
    prev[0] = 0;
    prev[1] = 0;
    prev[2] = 1;
  }
  orbitNormal(snapshot.state, snapshot.n, prev, snapshot.meta);
  return [prev[0], prev[1], prev[2]];
}

/** Build this frame's diagram from a snapshot and the camera's position (sim units). */
export function embedFrame(snapshot: SimSnapshot, camera: Vec3, exaggeration: number, prevNormal: [number, number, number]): EmbedFrame {
  const all = holesOf(snapshot).filter((h) => h.hole.mass > 0 && Number.isFinite(h.hole.mass));
  const normal = planeNormal(snapshot, prevNormal);
  const [e1, e2] = basisFromAxis(normal);
  const base: Vec3 = all.length > 0 ? all[0]!.hole.pos : [0, 0, 0];
  const requested = exaggeration > 0 && Number.isFinite(exaggeration) ? exaggeration : 1;
  const onPlane = (p: Vec3): Vec3 => {
    const along = (p[0] - base[0]) * normal[0] + (p[1] - base[1]) * normal[1] + (p[2] - base[2]) * normal[2];
    return [p[0] - along * normal[0], p[1] - along * normal[1], p[2] - along * normal[2]];
  };
  const holes: EmbedHole[] = all.slice(0, EMBED_HOLES).map((h) => {
    const chi = Math.min(0.9999, norm(h.hole.chi));
    const table = tableFor(Number.isFinite(chi) ? chi : 0);
    const centre = onPlane(h.hole.pos);
    const distance = Math.hypot(camera[0] - h.hole.pos[0], camera[1] - h.hole.pos[1], camera[2] - h.hole.pos[2]);
    const rim = Math.max(EMBED_RIM_MIN_M * h.hole.mass, EMBED_RIM_PER_DISTANCE * (Number.isFinite(distance) ? distance : 0));
    return { index: h.index, id: h.id, mass: h.hole.mass, table, centre, rim, rimZeta: zetaAt(table, rim / h.hole.mass), rings: ringsFor(table.chi) };
  });
  const exag = appliedExaggeration(requested, holes);

  const markers: EmbedMarker[] = [];
  if (holes.length > 0) {
    for (let i = 0; i < snapshot.n && markers.length < EMBED_MAX_MARKERS; i++) {
      const kind = snapshot.meta[i]?.kind ?? 'planet';
      if (kind === 'blackhole') continue;
      const k = i * BODY_STRIDE + OFF_POS;
      const body: Vec3 = [snapshot.state[k]!, snapshot.state[k + 1]!, snapshot.state[k + 2]!];
      if (!Number.isFinite(body[0] + body[1] + body[2])) continue;
      const p = onPlane(body);
      const alpha = rimAlpha(holes, normal, p[0], p[1], p[2]);
      if (!(alpha > 0)) continue;
      const d = exag * surfaceDepth(holes, normal, p[0], p[1], p[2]);
      markers.push({ index: i, kind, body, marker: [p[0] - d * normal[0], p[1] - d * normal[1], p[2] - d * normal[2]], alpha });
    }
  }
  const throats: Vec3[] = holes.map((h) => {
    const d = exag * surfaceDepth(holes, normal, h.centre[0], h.centre[1], h.centre[2]);
    return [h.centre[0] - d * normal[0], h.centre[1] - d * normal[1], h.centre[2] - d * normal[2]];
  });
  return { holes, normal, e1, e2, base, markers, throats, exaggeration: exag, requested };
}

/**
 * The depth scale actually applied: the one asked for, but never so much that a funnel's throat
 * lies deeper below its rim than EMBED_MAX_DEPTH_PER_RIM of the rim's radius (it would leave the
 * view: at 1,000 times, Cygnus X-1 seen from its companion's distance would be a spike thousands
 * of times deeper than wide), and never less than true depth. Rounded down to two significant
 * figures, so that the number printed is the number used.
 */
export function appliedExaggeration(requested: number, holes: readonly Pick<EmbedHole, 'mass' | 'rim' | 'rimZeta'>[]): number {
  let limit = Infinity;
  for (const h of holes) {
    const depth = h.mass * h.rimZeta;
    if (depth > 0) limit = Math.min(limit, (EMBED_MAX_DEPTH_PER_RIM * h.rim) / depth);
  }
  const want = Math.min(requested, limit);
  if (!(want > 1)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(want)) - 1);
  return Math.max(1, Math.floor(want / p) * p);
}
