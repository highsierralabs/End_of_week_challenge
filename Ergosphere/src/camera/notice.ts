// Why the picture is black, when it is black for a reason of physics (plan T11, QA rev
// 2026-12-05): the camera is inside a horizon, or so close to a hole and facing it that the hole's
// shadow covers the whole view. A visitor who flew in fast, or grew a hole round the camera, saw
// a black screen and no explanation; this works out the one line the app shows them, with a way
// out by a key the camera already has.
//
// The one thing to know before changing anything: the formula for the shadow below is a static
// observer's, and the free camera is not one: it is the slice observer (freecam.ts), which falls
// inward and, by aberration, sees a smaller shadow. So the formula only says when it is worth
// looking (Rev 3, Codex review of 2026-12-05: at 4 M it promised a black view whose corners showed
// the sky), and the answer is T02's reference tracer, run on the camera's own tetrad for the rays
// through the corners and the middles of the edges of the picture. That is eight rays, at a loose
// tolerance, ten times a second at most and only near a hole.
import { type Vec3 } from '../contracts/math';
import { type HoleParams } from '../contracts/physics';
import { type CameraState } from '../contracts/render';
import { traceRay } from '../physics/kerr/trace';
import { radiusAt, type Solid } from './solids';

export type ViewNoticeKind = 'inside' | 'shadow';

export interface ViewNotice {
  readonly kind: ViewNoticeKind;
  /** Id of the hole it is about. */
  readonly holeId: string;
  /** The line to show: what is happening, and the way out. */
  readonly text: string;
}

/**
 * Angular radius, radians, of a non-spinning hole's shadow seen by a static observer at
 * Schwarzschild radius r: sin(alpha) = (3 sqrt(3) M / r) sqrt(1 - 2M / r) (Synge 1966, MNRAS 131,
 * 463; Perlick and Tsupko 2022, Physics Reports 947, equation 25; quoted from memory and not
 * re-read for this build). Inside the photon sphere, r < 3M, the shadow is the larger part of the
 * sky: alpha passes 90 degrees. At or inside the horizon, pi: everything is black.
 */
export function shadowAngle(r: number, mass: number): number {
  if (!(mass > 0) || !(r > 2 * mass)) return Math.PI;
  const s = Math.min(1, ((3 * Math.sqrt(3) * mass) / r) * Math.sqrt(1 - (2 * mass) / r));
  const a = Math.asin(s);
  return r < 3 * mass ? Math.PI - a : a;
}

/** Half the angle across the picture's diagonal, radians: the farthest any pixel looks from straight ahead. */
export function halfDiagonal(fovY: number, aspect: number): number {
  const ty = Math.tan(Math.min(Math.max(fovY, 1e-6), Math.PI - 1e-3) / 2);
  const tx = ty * (aspect > 0 && Number.isFinite(aspect) ? aspect : 1);
  return Math.atan(Math.hypot(tx, ty));
}

/**
 * How far past the static observer's shadow the tracer is still asked, radians. The slice
 * observer's shadow is the smaller one for a hole without spin; this margin covers what the
 * formula leaves out for a spinning hole or a second hole nearby. Our choice: five degrees.
 */
export const SHADOW_MARGIN = 5 * (Math.PI / 180);
/** The tracer's tolerance and step cap here: enough to tell sky from hole, not to place a star. */
const EDGE_RTOL = 1e-6;
const EDGE_STEPS = 4000;
/** The picture's corners and the middles of its edges, in units of its half width and half height. */
const EDGE_POINTS: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * True when the light reaching the camera through every corner of the picture, and the middle of
 * every edge, would have had to come out of a hole: traced backwards with T02's `traceRay` from
 * the camera's own tetrad. A ray the step cap cuts short counts as reaching the sky, so a doubtful
 * view is never called black.
 */
export function edgesInShadow(state: CameraState, holes: readonly HoleParams[], aspect: number): boolean {
  if (holes.length === 0) return false;
  const ty = Math.tan(Math.min(Math.max(state.fovY, 1e-6), Math.PI - 1e-3) / 2);
  const tx = ty * (aspect > 0 && Number.isFinite(aspect) ? aspect : 1);
  for (const [x, y] of EDGE_POINTS) {
    const ray = traceRay(state, [x * tx, y * ty, 1], holes, { rtol: EDGE_RTOL, maxSteps: EDGE_STEPS, maxCrossings: 0 });
    if (ray.outcome !== 'captured') return false;
  }
  return true;
}

/** A number of gravitational radii as a visitor reads it: "1.3", "4", "12". */
function aboutM(x: number): string {
  if (x < 10) return String(Math.round(x * 10) / 10);
  return String(Math.round(x));
}

/**
 * What to tell the visitor about this view, or null when nothing needs saying. `names` gives a
 * hole's name by its id; `holes` are the holes the lens pass draws (freecam.ts's list), which the
 * corner rays are traced through; `rig` decides the way out offered (the orbit and fly rigs back away with
 * S or the wheel; another rig, such as the ship's, gets no key to press).
 */
export function viewNotice(state: CameraState, solids: readonly Solid[], aspect: number, names: (id: string) => string, goInside: boolean, holes: readonly HoleParams[]): ViewNotice | null {
  const free = state.rig === 'orbit' || state.rig === 'fly';
  const back = free ? ' Hold S, or scroll out, to back away.' : '';
  const forward: Vec3 = [state.tetrad[3][1], state.tetrad[3][2], state.tetrad[3][3]];
  const fn = Math.hypot(forward[0], forward[1], forward[2]);
  const diag = halfDiagonal(state.fovY, aspect);
  for (const s of solids) {
    if (s.kind !== 'blackhole' || !(s.mass > 0)) continue;
    const r = radiusAt(s, state.pos);
    const name = names(s.id);
    if (r < s.size) {
      const out = free ? (goInside ? ' Press I to bring the camera back out, then hold S to back away.' : back) : '';
      return { kind: 'inside', holeId: s.id, text: `The camera is inside the horizon of ${name}: from here every path, even light's, leads further in, so the view may be dark.${out}` };
    }
    // Shadow: the angle between straight ahead and the hole's centre, plus the farthest pixel's.
    const to: Vec3 = [s.center[0] - state.pos[0], s.center[1] - state.pos[1], s.center[2] - state.pos[2]];
    const tn = Math.hypot(to[0], to[1], to[2]);
    if (!(tn > 0) || !(fn > 0)) continue;
    const cos = (forward[0] * to[0] + forward[1] * to[1] + forward[2] * to[2]) / (fn * tn);
    const off = Math.acos(Math.max(-1, Math.min(1, cos)));
    if (off + diag < shadowAngle(r, s.mass) + SHADOW_MARGIN && edgesInShadow(state, holes, aspect)) {
      return {
        kind: 'shadow',
        holeId: s.id,
        text: `The shadow of ${name} fills the view: the camera is about ${aboutM(r / s.mass)} gravitational radii from its centre, and every way you look, the light fell into the hole.${back}`,
      };
    }
  }
  return null;
}
