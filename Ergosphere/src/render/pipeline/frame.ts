// Two choices the pipeline makes for every frame from the snapshot and the camera: the frame
// of reference the GPU draws in (architecture.md section 4), and which nearby stars and planets
// the lens stage draws as spheres. Pure, Float64, and they allocate nothing: both write into
// objects the caller keeps.
//
// The one thing to know before changing anything: the origin may jump from one frame to the
// next (a hole comes into view, the focus changes), and that is harmless only because every
// layer reads the frame from the context each time and keeps nothing in render units. The
// choice here is about Float32 precision, never about what the picture shows.
import { MAX_SPHERES } from '../../contracts/physics';
import { type CameraState, type RenderFrame } from '../../contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, type SimSnapshot } from '../../contracts/sim';

/** A `RenderFrame` whose fields the pipeline overwrites each frame. */
export interface MutableFrame {
  origin: [number, number, number];
  unit: number;
  holeId: string | null;
}

export function createFrame(): MutableFrame {
  return { origin: [0, 0, 0], unit: 1, holeId: null };
}

/**
 * A hole counts as in view while it is inside the picture or closer to its edge than this many
 * of its gravitational radii, the reach of its strong bending of light.
 */
export const VIEW_ZONE_M = 50;

/**
 * True when the hole at `index` is within the camera's view, judged along straight lines: the
 * direction to it lies inside the cone that holds the picture's corners, widened by the angle
 * its zone covers, or the camera is inside the zone itself. `aspect` is width over height.
 */
export function holeInView(snapshot: SimSnapshot, index: number, camera: CameraState, aspect: number): boolean {
  const s = snapshot.state;
  const k = index * BODY_STRIDE;
  const dx = (s[k + OFF_POS] ?? 0) - camera.pos[0];
  const dy = (s[k + OFF_POS + 1] ?? 0) - camera.pos[1];
  const dz = (s[k + OFF_POS + 2] ?? 0) - camera.pos[2];
  const dist = Math.hypot(dx, dy, dz);
  const zone = VIEW_ZONE_M * Math.max(s[k + OFF_MASS] ?? 0, 0);
  if (!(dist > zone)) return true;
  // The spatial part of the forward leg of the tetrad; for a moving camera it is not quite a
  // unit vector, which a choice of origin does not care about.
  const f = camera.tetrad[3];
  const fn = Math.hypot(f[1], f[2], f[3]);
  if (!(fn > 0)) return true;
  const cos = Math.min(1, Math.max(-1, (dx * f[1] + dy * f[2] + dz * f[3]) / (dist * fn)));
  const tanY = Math.tan(Math.min(Math.max(camera.fovY, 1e-6), Math.PI - 1e-6) / 2);
  const corner = Math.atan(tanY * Math.hypot(1, Math.max(aspect, 0)));
  return Math.acos(cos) <= corner + Math.asin(Math.min(1, zone / dist));
}

/**
 * Choose where the GPU's origin is this frame and how long its unit is, into `out`:
 *
 * 1. the focused body when it is a hole: origin on it, unit its mass;
 * 2. else the heaviest hole in view (`holeInView`): the same;
 * 3. else the focused body: origin on it, unit its radius, or its mass, or one sim length;
 * 4. else the camera itself: origin on it, unit the heaviest hole's mass if the scene has a
 *    hole, or one sim length.
 *
 * A unit is never zero, negative or not finite.
 */
export function chooseFrame(snapshot: SimSnapshot, camera: CameraState, focusId: string | null, aspect: number, out: MutableFrame): RenderFrame {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  let focus = -1;
  let inView = -1;
  let inViewMass = 0;
  let heaviest = 0;
  for (let i = 0; i < n; i++) {
    const meta = snapshot.meta[i]!;
    if (focusId !== null && meta.id === focusId) focus = i;
    if (meta.kind !== 'blackhole') continue;
    const mass = s[i * BODY_STRIDE + OFF_MASS] ?? 0;
    if (!(mass > 0) || !Number.isFinite(mass)) continue;
    if (mass > heaviest) heaviest = mass;
    // Heaviest first, the earlier body on a tie, so the choice does not flicker between twins.
    if (mass > inViewMass && holeInView(snapshot, i, camera, aspect)) {
      inView = i;
      inViewMass = mass;
    }
  }

  let at = -1;
  let unit = 1;
  let hole = false;
  if (focus >= 0 && snapshot.meta[focus]!.kind === 'blackhole' && (s[focus * BODY_STRIDE + OFF_MASS] ?? 0) > 0) {
    at = focus;
    unit = s[focus * BODY_STRIDE + OFF_MASS]!;
    hole = true;
  } else if (inView >= 0) {
    at = inView;
    unit = inViewMass;
    hole = true;
  } else if (focus >= 0) {
    at = focus;
    const radius = s[focus * BODY_STRIDE + OFF_RADIUS] ?? 0;
    const mass = s[focus * BODY_STRIDE + OFF_MASS] ?? 0;
    unit = radius > 0 ? radius : mass > 0 ? mass : 1;
  } else {
    unit = heaviest > 0 ? heaviest : 1;
  }

  if (at >= 0) {
    out.origin[0] = s[at * BODY_STRIDE + OFF_POS] ?? 0;
    out.origin[1] = s[at * BODY_STRIDE + OFF_POS + 1] ?? 0;
    out.origin[2] = s[at * BODY_STRIDE + OFF_POS + 2] ?? 0;
  } else {
    out.origin[0] = camera.pos[0];
    out.origin[1] = camera.pos[1];
    out.origin[2] = camera.pos[2];
  }
  for (let c = 0; c < 3; c++) if (!Number.isFinite(out.origin[c]!)) out.origin[c] = 0;
  out.unit = unit > 0 && Number.isFinite(unit) ? unit : 1;
  out.holeId = hole ? snapshot.meta[at]!.id : null;
  return out;
}

/** Scratch for `chooseLensSpheres`: the best candidates so far, nearest first. */
const bestIndex = new Int32Array(MAX_SPHERES);
const bestScore = new Float64Array(MAX_SPHERES);

/**
 * The stars and planets the lens stage draws as spheres this frame, into `out` (emptied
 * first): those whose surface is within `zoneM` gravitational radii of some hole, the lens
 * zone, where the ray march can meet them. At most `MAX_SPHERES`, nearest first, measured in
 * gravitational radii of the hole each is nearest to. Bodies resolved into gas are left out.
 */
export function chooseLensSpheres(snapshot: SimSnapshot, zoneM: number, out: number[]): number[] {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const meta = snapshot.meta[i]!;
    if ((meta.kind !== 'star' && meta.kind !== 'planet') || meta.ghost) continue;
    const k = i * BODY_STRIDE;
    const x = s[k + OFF_POS] ?? 0;
    const y = s[k + OFF_POS + 1] ?? 0;
    const z = s[k + OFF_POS + 2] ?? 0;
    const radius = Math.max(s[k + OFF_RADIUS] ?? 0, 0);
    let score = Infinity;
    for (let j = 0; j < n; j++) {
      if (snapshot.meta[j]!.kind !== 'blackhole') continue;
      const h = j * BODY_STRIDE;
      const mass = s[h + OFF_MASS] ?? 0;
      if (!(mass > 0)) continue;
      const gap = Math.hypot(x - (s[h + OFF_POS] ?? 0), y - (s[h + OFF_POS + 1] ?? 0), z - (s[h + OFF_POS + 2] ?? 0)) - radius;
      const inM = gap / mass;
      if (inM < score) score = inM;
    }
    if (!(score <= zoneM)) continue;
    // Insert into the short sorted list, dropping the farthest when it is full.
    let at = count < MAX_SPHERES ? count : MAX_SPHERES - 1;
    if (count === MAX_SPHERES && !(score < bestScore[at]!)) continue;
    while (at > 0 && bestScore[at - 1]! > score) {
      bestScore[at] = bestScore[at - 1]!;
      bestIndex[at] = bestIndex[at - 1]!;
      at--;
    }
    bestScore[at] = score;
    bestIndex[at] = i;
    if (count < MAX_SPHERES) count++;
  }
  out.length = count;
  for (let i = 0; i < count; i++) out[i] = bestIndex[i]!;
  return out;
}
