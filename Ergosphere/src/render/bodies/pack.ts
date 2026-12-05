// From a snapshot to the numbers the bodies' and trails' shaders draw (plan T16): which bodies
// this layer draws, where (camera-relative, on their first lensed image, through the camera's
// optics), how large, in what colour and under which light, with the shift of each body's light
// that the lens pass (T04) gives it. Pure: no GL, so the choices can be tested in Node.
//
// The one thing to know before changing anything: positions are subtracted from the camera's in
// Float64 here, and only the small difference is written to a Float32Array. Reordering that
// (converting first, subtracting later) brings back the shaking this file exists to prevent.
import { type Vec3 } from '../../contracts/math';
import { MAX_MASSIVE_BODIES, MAX_PROBES, type HoleParams } from '../../contracts/physics';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { T_EFF_SUN_K } from '../../contracts/units';
import { bodyRedshift } from '../lens/shift';
import { type LensCamera } from '../lens/setup';
import { placeBody, placePoint, type LensingHole } from './apparent';
import { bodyTint, planetLook, starDisplayScale, starRadiance, type PlanetLook } from './appearance';
import { BODY_KIND_CODE } from './bodies.glsl';
import { TRAIL_STRIDE, type TrailStore, type TrailsPayload } from './trails';
import { type FlatView } from './view';

/** Per-body arrays for the instanced draw, four floats per body each. */
export interface BodyInstances {
  readonly center: Float32Array;
  readonly look: Float32Array;
  readonly color: Float32Array;
  readonly light: Float32Array;
  readonly axis: Float32Array;
  readonly tint: Float32Array;
  /** Bodies written by the last `packBodies`. */
  count: number;
  /** Planet looks by id, kept while the snapshot's revision stays the same. */
  readonly looks: Map<string, PlanetLook>;
  looksRev: number;
}

export function createBodyInstances(capacity = MAX_MASSIVE_BODIES + MAX_PROBES): BodyInstances {
  const make = (): Float32Array => new Float32Array(capacity * 4);
  return { center: make(), look: make(), color: make(), light: make(), axis: make(), tint: make(), count: 0, looks: new Map(), looksRev: -1 };
}

/** Radiance of a probe's dot and of an unresolved cloud, as multiples of their tint. */
export const PROBE_RADIANCE = 1.5;
export const CLOUD_RADIANCE = 0.5;
/** Colour of the light on a planet whose lamp is a hole's disk. */
const DISK_LIGHT: readonly [number, number, number] = [1, 0.95, 0.88];

const place = new Float64Array(3);
const rgb = new Float32Array(3);

/**
 * What the shift of a body's light is worked out from: the camera and the scene's holes (sim
 * units, scene coordinates, heaviest first, as `holesOf` gives them). Null leaves every body's
 * light unshifted.
 */
export interface LightShiftInput {
  readonly camera: LensCamera;
  readonly holes: readonly HoleParams[];
}

/**
 * The shift factor g = E(camera) / E(body) of body `i`'s light: the lens pass's own
 * `bodyRedshift` (T04, src/render/lens/shift.ts), so that a body handed between the two stages
 * keeps its colour and brightness. 1 without an input.
 */
export function lightShift(snapshot: SimSnapshot, i: number, input: LightShiftInput | null): number {
  if (!input) return 1;
  const s = snapshot.state;
  const k = i * BODY_STRIDE;
  const pos: Vec3 = [s[k + OFF_POS] ?? 0, s[k + OFF_POS + 1] ?? 0, s[k + OFF_POS + 2] ?? 0];
  const vel: Vec3 = [s[k + OFF_VEL] ?? 0, s[k + OFF_VEL + 1] ?? 0, s[k + OFF_VEL + 2] ?? 0];
  if (!pos.every(Number.isFinite) || !vel.every(Number.isFinite)) return 1;
  const g = bodyRedshift(input.camera, input.holes, pos, vel);
  return Number.isFinite(g) && g > 0 ? g : 1;
}

/**
 * The factor a lit or glowing surface's radiance is multiplied by for a shift g: g^4, the
 * bolometric law the lens pass applies to planets (`lensSphere` in lens.glsl.ts), with g^2 held
 * at 100 or less as it is there.
 */
export function shiftBrightness(g: number): number {
  const g2 = Math.min(g * g, 100);
  return g2 * g2;
}

/**
 * The holes of a snapshot as the lens displacement wants them, into `out`. The entries of `out`
 * are overwritten and reused from frame to frame, so this allocates only when a hole is added.
 */
export function lensingHoles(snapshot: SimSnapshot, out: LensingHole[]): LensingHole[] {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (snapshot.meta[i]!.kind !== 'blackhole') continue;
    const k = i * BODY_STRIDE;
    const mass = s[k + OFF_MASS] ?? 0;
    if (!(mass > 0) || !Number.isFinite(mass)) continue;
    let hole = out[count] as { mass: number; pos: [number, number, number] } | undefined;
    if (!hole) {
      hole = { mass: 0, pos: [0, 0, 0] };
      out[count] = hole;
    }
    hole.mass = mass;
    hole.pos[0] = s[k + OFF_POS] ?? 0;
    hole.pos[1] = s[k + OFF_POS + 1] ?? 0;
    hole.pos[2] = s[k + OFF_POS + 2] ?? 0;
    count++;
  }
  out.length = count;
  return out;
}

/**
 * Index of the body that lights planet `i`: the nearest star that has not been turned into gas,
 * else the nearest hole that has a disk, else -1 (the layer then lights it from over the
 * camera's shoulder).
 */
export function lampOf(snapshot: SimSnapshot, i: number): number {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  const k = i * BODY_STRIDE;
  const x = s[k + OFF_POS] ?? 0;
  const y = s[k + OFF_POS + 1] ?? 0;
  const z = s[k + OFF_POS + 2] ?? 0;
  let star = -1;
  let starDist = Infinity;
  let disk = -1;
  let diskDist = Infinity;
  for (let j = 0; j < n; j++) {
    if (j === i) continue;
    const meta = snapshot.meta[j]!;
    const isStar = meta.kind === 'star' && !meta.ghost;
    const isDisk = meta.kind === 'blackhole' && meta.disk !== null;
    if (!isStar && !isDisk) continue;
    const h = j * BODY_STRIDE;
    const dist = Math.hypot((s[h + OFF_POS] ?? 0) - x, (s[h + OFF_POS + 1] ?? 0) - y, (s[h + OFF_POS + 2] ?? 0) - z);
    if (isStar && dist < starDist) {
      star = j;
      starDist = dist;
    } else if (isDisk && dist < diskDist) {
      disk = j;
      diskDist = dist;
    }
  }
  return star >= 0 ? star : disk;
}

/**
 * Write every body this layer draws into `out` and return how many: stars, planets, probes and
 * clouds, except bodies turned into gas (`ghost`) and the ones the lens stage draws this frame
 * (`lensSpheres`). Black holes are the lens stage's alone.
 *
 * Each body is drawn where the lens pass would draw it (plan T16 Rev 2): on its first lensed
 * image, through the camera's own optics, at the size of that image (`placeBody`). With `shift`
 * given, the light of stars, planets and clouds is shifted as the lens pass shifts it: a star
 * shows the blackbody at g T, a planet and a cloud g^4 times their radiance. With `display` true
 * (the display view, not true colour; Rev 8) a star's radiance is also multiplied by
 * `starDisplayScale(T)`, as the lens pass does with the same flag, so a hot star reads white-blue.
 */
export function packBodies(out: BodyInstances, snapshot: SimSnapshot, view: FlatView, lensSpheres: readonly number[], holes: readonly LensingHole[], shift: LightShiftInput | null = null, display = false): number {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  const capacity = out.center.length / 4;
  if (out.looksRev !== snapshot.rev) {
    out.looks.clear();
    out.looksRev = snapshot.rev;
  }
  let count = 0;
  for (let i = 0; i < n && count < capacity; i++) {
    const meta = snapshot.meta[i]!;
    if (meta.kind === 'blackhole' || meta.ghost || lensSpheres.includes(i)) continue;
    const k = i * BODY_STRIDE;
    const x = s[k + OFF_POS] ?? 0;
    const y = s[k + OFF_POS + 1] ?? 0;
    const z = s[k + OFF_POS + 2] ?? 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    const radius = meta.kind === 'probe' ? 0 : Math.max(s[k + OFF_RADIUS] ?? 0, 0);
    let size = 1;
    if (Number.isFinite(radius) && radius > 0) size = placeBody(view, holes, x, y, z, radius, place);
    else placePoint(view, holes, x, y, z, place);

    const o = count * 4;
    out.center[o] = place[0]! / view.unit;
    out.center[o + 1] = place[1]! / view.unit;
    out.center[o + 2] = place[2]! / view.unit;
    out.center[o + 3] = Number.isFinite(radius) ? (radius * size) / view.unit : 0;
    const g = meta.kind === 'probe' ? 1 : lightShift(snapshot, i, shift);
    out.look[o] = BODY_KIND_CODE[meta.kind];
    out.look[o + 1] = 0;
    out.look[o + 2] = 0;
    out.look[o + 3] = 0;
    out.light.fill(0, o, o + 4);
    out.axis.fill(0, o, o + 4);
    out.axis[o + 2] = 1;
    out.tint.fill(1, o, o + 4);
    out.color[o + 3] = 1;

    if (meta.kind === 'star') {
      // The lens pass draws a star as the blackbody at g T on this layer's scale (`lensSphere`).
      const kelvin = meta.temperature !== null && meta.temperature > 0 ? meta.temperature : T_EFF_SUN_K;
      starRadiance(kelvin * g, out.color, o);
      if (display) {
        // Rev 8: hold the centre at the Sun's luminance in the display view (from the unshifted T).
        const k = starDisplayScale(kelvin);
        out.color[o] = out.color[o]! * k;
        out.color[o + 1] = out.color[o + 1]! * k;
        out.color[o + 2] = out.color[o + 2]! * k;
      }
    } else if (meta.kind === 'planet') {
      let look = out.looks.get(meta.id);
      if (!look) {
        look = planetLook(meta.id, s[k + OFF_MASS] ?? 0, meta.color);
        out.looks.set(meta.id, look);
      }
      const bright = shiftBrightness(g);
      out.color[o] = look.base[0] * bright;
      out.color[o + 1] = look.base[1] * bright;
      out.color[o + 2] = look.base[2] * bright;
      out.look[o + 1] = look.seed;
      out.look[o + 2] = look.banded ? 1 : 0;
      out.axis[o] = look.axis[0];
      out.axis[o + 1] = look.axis[1];
      out.axis[o + 2] = look.axis[2];

      const lamp = lampOf(snapshot, i);
      let lx: number;
      let ly: number;
      let lz: number;
      if (lamp >= 0) {
        const h = lamp * BODY_STRIDE;
        lx = (s[h + OFF_POS] ?? 0) - x;
        ly = (s[h + OFF_POS + 1] ?? 0) - y;
        lz = (s[h + OFF_POS + 2] ?? 0) - z;
        const lampMeta = snapshot.meta[lamp]!;
        if (lampMeta.kind === 'star') bodyTint(lampMeta.id, 'star', null, lampMeta.temperature, out.tint, o);
        else {
          out.tint[o] = DISK_LIGHT[0];
          out.tint[o + 1] = DISK_LIGHT[1];
          out.tint[o + 2] = DISK_LIGHT[2];
        }
      } else {
        // No lamp in the scene: light from over the camera's left shoulder, so the side that
        // is looked at is the lit one.
        lx = -0.6 * view.fx + 0.55 * view.ux - 0.55 * view.rx;
        ly = -0.6 * view.fy + 0.55 * view.uy - 0.55 * view.ry;
        lz = -0.6 * view.fz + 0.55 * view.uz - 0.55 * view.rz;
      }
      const len = Math.hypot(lx, ly, lz);
      if (len > 0 && Number.isFinite(len)) {
        out.light[o] = lx / len;
        out.light[o + 1] = ly / len;
        out.light[o + 2] = lz / len;
        out.light[o + 3] = 1;
      }
    } else {
      // A cloud glows at its shifted temperature and g^4 its brightness; a probe is a marker.
      bodyTint(meta.id, meta.kind, meta.color, meta.temperature !== null ? meta.temperature * g : null, rgb);
      const gain = meta.kind === 'probe' ? PROBE_RADIANCE : CLOUD_RADIANCE * shiftBrightness(g);
      out.color[o] = rgb[0]! * gain;
      out.color[o + 1] = rgb[1]! * gain;
      out.color[o + 2] = rgb[2]! * gain;
    }
    count++;
  }
  out.count = count;
  return count;
}

/** Per-segment arrays for the trails' instanced draw. They grow when a frame needs more room. */
export interface TrailInstances {
  p0: Float32Array;
  p1: Float32Array;
  tint: Float32Array;
  count: number;
}

export function createTrailInstances(capacity = 4096): TrailInstances {
  return { p0: new Float32Array(capacity * 4), p1: new Float32Array(capacity * 4), tint: new Float32Array(capacity * 4), count: 0 };
}

/** Radiance of a trail, as a multiple of the body's tint: low, so a trail does not bloom. */
export const TRAIL_RADIANCE = 0.3;
/** Opacity of a trail at the body, and the power its opacity falls off by towards the oldest point. */
export const TRAIL_OPACITY = 0.85;
export const TRAIL_FADE_POWER = 1.5;

function grow(out: TrailInstances, segments: number): void {
  const have = out.p0.length / 4;
  if (segments <= have) return;
  let want = have;
  while (want < segments) want *= 2;
  const bigger = (old: Float32Array): Float32Array => {
    const next = new Float32Array(want * 4);
    next.set(old);
    return next;
  };
  out.p0 = bigger(out.p0);
  out.p1 = bigger(out.p1);
  out.tint = bigger(out.tint);
}

/**
 * Rev 7: a kept trail point is joined to the next by a curve, not a straight segment, cut into
 * pieces each turning by at most this angle (radians, 2 degrees): a thinned orbit of 14 degrees
 * a segment was a visible polygon in GW150914's fast inspiral (visitor QA).
 */
export const TRAIL_CURVE_STEP = (2 * Math.PI) / 180;
/** Rev 7: the most pieces one segment between kept points is cut into. */
export const TRAIL_CURVE_PIECES = 8;

/** Placed points (x, y, z camera-relative render units, opacity) of the trail being packed; grows as needed. */
let placed = new Float64Array(4 * 256);

/** The angle between the vectors b - a and c - b of the placed points a, b, c (by index), radians; 0 for a zero-length one. */
function turnAt(a: number, b: number, c: number): number {
  const ux = placed[4 * b]! - placed[4 * a]!;
  const uy = placed[4 * b + 1]! - placed[4 * a + 1]!;
  const uz = placed[4 * b + 2]! - placed[4 * a + 2]!;
  const vx = placed[4 * c]! - placed[4 * b]!;
  const vy = placed[4 * c + 1]! - placed[4 * b + 1]!;
  const vz = placed[4 * c + 2]! - placed[4 * b + 2]!;
  const nu = Math.hypot(ux, uy, uz);
  const nv = Math.hypot(vx, vy, vz);
  if (!(nu > 0) || !(nv > 0)) return 0;
  const cos = (ux * vx + uy * vy + uz * vz) / (nu * nv);
  return Math.acos(Math.min(1, Math.max(-1, cos)));
}

const curve = new Float64Array(3);

/**
 * The point at parameter s (0 to 1) of the centripetal Catmull-Rom curve from placed point i1 to
 * i2, with i0 and i3 their neighbours (Barry and Goldman's pyramid, knots spaced by the square root
 * of the chord: Yuksel, Schaefer and Keyser 2011 show this form neither loops nor cusps within a
 * segment). Into `curve`.
 */
/** The four control points of `curveAt`, x y z each. */
const ctrl = new Float64Array(12);

/** The centripetal knot spacing between control points a and b: the square root of their distance. */
function knot(a: number, b: number): number {
  return Math.max(Math.sqrt(Math.hypot(ctrl[3 * b]! - ctrl[3 * a]!, ctrl[3 * b + 1]! - ctrl[3 * a + 1]!, ctrl[3 * b + 2]! - ctrl[3 * a + 2]!)), 1e-9);
}

function curveAt(i0: number, i1: number, i2: number, i3: number, s: number): void {
  // At a trail's ends the missing neighbour is extrapolated by the parabola through the three
  // points there (3 a - 3 b + c), which keeps an orbit's curvature to its last point; with only
  // two points, by the line through them.
  for (let c = 0; c < 3; c++) {
    const p1 = placed[4 * i1 + c]!;
    const p2 = placed[4 * i2 + c]!;
    ctrl[3 + c] = p1;
    ctrl[6 + c] = p2;
    ctrl[c] = i0 < i1 ? placed[4 * i0 + c]! : i3 > i2 ? 3 * p1 - 3 * p2 + placed[4 * i3 + c]! : 2 * p1 - p2;
    ctrl[9 + c] = i3 > i2 ? placed[4 * i3 + c]! : i0 < i1 ? 3 * p2 - 3 * p1 + placed[4 * i0 + c]! : 2 * p2 - p1;
  }
  const t0 = 0;
  const t1 = t0 + knot(0, 1);
  const t2 = t1 + knot(1, 2);
  const t3 = t2 + knot(2, 3);
  const t = t1 + s * (t2 - t1);
  // A neighbour on top of an end divides by almost nothing: that piece is drawn straight.
  const tiny = 1e-4 * (t2 - t1);
  if (!(t1 - t0 > tiny) || !(t3 - t2 > tiny)) {
    for (let c = 0; c < 3; c++) curve[c] = ctrl[3 + c]! + s * (ctrl[6 + c]! - ctrl[3 + c]!);
    return;
  }
  for (let c = 0; c < 3; c++) {
    const p0 = ctrl[c]!;
    const p1 = ctrl[3 + c]!;
    const p2 = ctrl[6 + c]!;
    const p3 = ctrl[9 + c]!;
    const a1 = ((t1 - t) * p0 + (t - t0) * p1) / (t1 - t0);
    const a2 = ((t2 - t) * p1 + (t - t1) * p2) / (t2 - t1);
    const a3 = ((t3 - t) * p2 + (t - t2) * p3) / (t3 - t2);
    const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0);
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
    const v = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
    curve[c] = Number.isFinite(v) ? v : p1 + s * (p2 - p1);
  }
}

/**
 * Write every trail segment into `out` and return how many. Each point is moved to its first
 * lensed image like the body it follows, then taken relative to the camera. Opacity runs from
 * `TRAIL_OPACITY` at the body to nothing at the trail's oldest point. `halfWidth` is in pixels.
 * Rev 7: consecutive points are joined by a centripetal Catmull-Rom curve through the placed
 * points, cut into pieces of at most `TRAIL_CURVE_STEP` of turning, so that an orbit thinned to a
 * few dozen points a turn still draws as a smooth spiral. The curve runs through the lensed
 * places, so it costs no more light-bending maps than the straight segments did.
 */
export function packTrails(out: TrailInstances, store: TrailStore, snapshot: SimSnapshot, view: FlatView, holes: readonly LensingHole[], halfWidth: number): number {
  const n = Math.min(snapshot.n, snapshot.meta.length);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const meta = snapshot.meta[i]!;
    const trail = store.get(meta.id);
    if (!trail || trail.count < 2) continue;
    const points = trail.count;
    if (placed.length < 4 * points) placed = new Float64Array(4 * Math.max(points, 2 * (placed.length / 4)));
    bodyTint(meta.id, meta.kind, meta.color, meta.temperature, rgb);
    const newest = trail.t(points - 1);
    const span = newest - trail.t(0);
    for (let j = 0; j < points; j++) {
      placePoint(view, holes, trail.x(j), trail.y(j), trail.z(j), place);
      const young = span > 0 ? Math.min(1, Math.max(0, 1 - (newest - trail.t(j)) / span)) : 1;
      placed[4 * j] = place[0]! / view.unit;
      placed[4 * j + 1] = place[1]! / view.unit;
      placed[4 * j + 2] = place[2]! / view.unit;
      placed[4 * j + 3] = TRAIL_OPACITY * Math.pow(young, TRAIL_FADE_POWER);
    }
    for (let j = 1; j < points; j++) {
      const i0 = Math.max(0, j - 2);
      const i1 = j - 1;
      const i2 = j;
      const i3 = Math.min(points - 1, j + 1);
      const turn = Math.max(i0 < i1 ? turnAt(i0, i1, i2) : 0, i3 > i2 ? turnAt(i1, i2, i3) : 0);
      const pieces = Math.min(TRAIL_CURVE_PIECES, Math.max(1, Math.ceil(turn / TRAIL_CURVE_STEP)));
      grow(out, count + pieces);
      let px = placed[4 * i1]!;
      let py = placed[4 * i1 + 1]!;
      let pz = placed[4 * i1 + 2]!;
      const a1 = placed[4 * i1 + 3]!;
      const a2 = placed[4 * i2 + 3]!;
      let pa = a1;
      for (let k = 1; k <= pieces; k++) {
        const s = k / pieces;
        let rx: number;
        let ry: number;
        let rz: number;
        if (k === pieces) {
          rx = placed[4 * i2]!;
          ry = placed[4 * i2 + 1]!;
          rz = placed[4 * i2 + 2]!;
        } else {
          curveAt(i0, i1, i2, i3, s);
          rx = curve[0]!;
          ry = curve[1]!;
          rz = curve[2]!;
        }
        const a = a1 + s * (a2 - a1);
        const o = count * 4;
        out.p0[o] = px;
        out.p0[o + 1] = py;
        out.p0[o + 2] = pz;
        out.p0[o + 3] = pa;
        out.p1[o] = rx;
        out.p1[o + 1] = ry;
        out.p1[o + 2] = rz;
        out.p1[o + 3] = a;
        out.tint[o] = rgb[0]! * TRAIL_RADIANCE;
        out.tint[o + 1] = rgb[1]! * TRAIL_RADIANCE;
        out.tint[o + 2] = rgb[2]! * TRAIL_RADIANCE;
        out.tint[o + 3] = halfWidth;
        count++;
        px = rx;
        py = ry;
        pz = rz;
        pa = a;
      }
    }
  }
  out.count = count;
  return count;
}

/**
 * Take this frame's samples into the store: the worker's own points when it ships them
 * (`extras.trails`), then each body's position in the snapshot, so the tip of a trail is always
 * on its body. The tolerance is half a pixel at each body's distance from the camera. Bodies
 * that are gone lose their trails when the snapshot's revision changes. Returns the revision it
 * saw.
 */
export function sampleTrails(store: TrailStore, snapshot: SimSnapshot, view: FlatView, lastRev: number, payload: TrailsPayload | null): number {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  store.setTime(snapshot.t);
  if (snapshot.rev !== lastRev) {
    store.prune((id) => {
      for (let i = 0; i < n; i++) if (snapshot.meta[i]!.id === id) return true;
      return false;
    });
  }
  if (payload) store.mark(payload);
  let k = 0;
  const runs = payload ? payload.ids.length : 0;
  for (let r = 0; r < runs; r++) {
    const id = payload!.ids[r]!;
    const runLength = payload!.counts[r]!;
    let index = -1;
    for (let i = 0; i < n; i++) if (snapshot.meta[i]!.id === id) index = i;
    if (index < 0) {
      k += runLength * TRAIL_STRIDE;
      continue;
    }
    const b = index * BODY_STRIDE;
    const dist = Math.hypot((s[b + OFF_POS] ?? 0) - view.cx, (s[b + OFF_POS + 1] ?? 0) - view.cy, (s[b + OFF_POS + 2] ?? 0) - view.cz);
    const trail = store.open(id, snapshot.meta[index]!.kind === 'probe');
    const points = payload!.points;
    for (let j = 0; j < runLength; j++, k += TRAIL_STRIDE) {
      // A point from before the trail's newest would read as time running backwards: skip it.
      if (trail.count > 0 && points[k + 3]! < trail.t(trail.count - 1)) continue;
      trail.add(points[k]!, points[k + 1]!, points[k + 2]!, points[k + 3]!, (0.5 * dist) / view.focal);
    }
  }
  for (let i = 0; i < n; i++) {
    const meta = snapshot.meta[i]!;
    if (meta.ghost) continue;
    const b = i * BODY_STRIDE;
    const x = s[b + OFF_POS] ?? 0;
    const y = s[b + OFF_POS + 1] ?? 0;
    const z = s[b + OFF_POS + 2] ?? 0;
    const trail = store.open(meta.id, meta.kind === 'probe');
    if (trail.count > 0 && snapshot.t < trail.t(trail.count - 1)) continue;
    trail.add(x, y, z, snapshot.t, (0.5 * Math.hypot(x - view.cx, y - view.cy, z - view.cz)) / view.focal);
  }
  return snapshot.rev;
}
