// The view from the ship (plan T19, architecture.md sections 5.2 and 5.8): a camera rig whose
// observer is the piloted probe itself, so the lens pass draws the sky with the aberration and
// the Doppler shift of the ship's real motion.
//
// The one thing to know before changing anything: unlike the free camera, this rig does not
// choose where it is. Its position and its four-velocity are the probe's, read from the
// snapshot each frame; the visitor only turns the view (and, in the chase view, steps back a
// little). The frame it hands the lens pass is T02's `tetradFor` for that four-velocity, which
// falls back to the slice observer where the velocity is not a possible one, so no NaN leaves
// here. Keys for thrust are not acted on here: a rig cannot send commands. They are written to
// the shared pilot store (pilot.ts) and the link sends them.
import { type CameraRig, type InputFrame } from '../contracts/camera';
import { type Quat, type Vec3, type Vec4, ZERO3, cross, dot, norm, normalize, quatFromAxisAngle, quatMul, quatNormalize, scale, sub } from '../contracts/math';
import { MAX_HOLES } from '../contracts/physics';
import { type CameraState } from '../contracts/render';
import { type CameraPose } from '../contracts/scene';
import { OFF_MASS, OFF_POS, OFF_VEL, holesOf, indexOfBody, numOf, vecOf, type SimSnapshot } from '../contracts/sim';
import { axis, num, observerState, stepOf, type RigOptions } from '../camera/freecam';
import { DIST_MIN, FOV_DEFAULT, FOV_MAX, FOV_MIN, cleanPose, placementOf, poseOf } from '../camera/pose';
import { AXIS_X, AXIS_Y, AXIS_Z, axesOf, clamp, quatFromBasis, quatLooking } from '../camera/quat';
import { tetradFor, type CameraAxes } from '../physics/kerr/observers';
import { SHIP_RIG_ID, pilot as sharedPilot, type LookAt, type Pilot } from './pilot';

/** The ship's rig, with the two extras the camera controller looks for (it then asks this rig for exact axes when picking). */
export interface ShipRig extends CameraRig {
  setOptions(options: Partial<RigOptions>): void;
  axes(): CameraAxes;
}

/** Fields of view per second for the arrow keys, radians of roll per second, and the same for the field of view itself. */
const KEY_LOOK = 0.9;
const KEY_ROLL = 1;
const KEY_FOV = 1.5;
/** The chase view stands this fraction of the distance to the body being orbited behind the ship, within these bounds. */
export const CHASE_DEFAULT = 0.02;
const CHASE_MIN = 1e-4;
const CHASE_MAX = 0.5;
/** And this far above the line of sight, as a fraction of the distance behind. */
const CHASE_RISE = 0.18;

const finite3 = (v: Vec3): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const finite4 = (v: Vec4): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]) && Number.isFinite(v[3]);

/** The piloted probe in a snapshot, with the body it orbits: its index, state, and the position and velocity of the heaviest pull on it. */
export function shipIn(snapshot: SimSnapshot): { readonly index: number; readonly id: string; readonly pos: Vec3; readonly vel: Vec3; readonly centre: Vec3; readonly centreVel: Vec3; readonly distance: number } | null {
  const index = snapshot.meta.findIndex((m) => m.piloted);
  if (index < 0) return null;
  const pos = vecOf(snapshot, index, OFF_POS);
  const vel = vecOf(snapshot, index, OFF_VEL);
  if (!finite3(pos) || !finite3(vel)) return null;
  // The same choice as the worker's: the hole whose potential is deepest here, or with no hole the body that pulls hardest.
  let best = -1;
  let bestScore = 0;
  let bestIsHole = false;
  for (let k = 0; k < snapshot.n; k++) {
    const m = numOf(snapshot, k, OFF_MASS);
    const kind = snapshot.meta[k]!.kind;
    if (k === index || !(m > 0) || kind === 'probe') continue;
    const d = norm(sub(pos, vecOf(snapshot, k, OFF_POS)));
    if (!(d > 0)) continue;
    const isHole = kind === 'blackhole';
    const score = isHole ? m / d : m / (d * d);
    if ((isHole && !bestIsHole) || (isHole === bestIsHole && score > bestScore)) {
      best = k;
      bestScore = score;
      bestIsHole = isHole;
    }
  }
  const centre = best >= 0 ? vecOf(snapshot, best, OFF_POS) : pos;
  const centreVel = best >= 0 ? vecOf(snapshot, best, OFF_VEL) : ZERO3;
  return { index, id: snapshot.meta[index]!.id, pos, vel, centre, centreVel, distance: best >= 0 ? norm(sub(pos, centre)) : 0 };
}

/** The scene direction a look request points the view along, or null where it has none (prograde at rest). */
export function lookDirection(at: LookAt, ship: NonNullable<ReturnType<typeof shipIn>>): Vec3 | null {
  const r = sub(ship.pos, ship.centre);
  const v = sub(ship.vel, ship.centreVel);
  const unit = (w: Vec3): Vec3 | null => (norm(w) > 1e-12 ? normalize(w) : null);
  switch (at) {
    case 'prograde': return unit(v);
    case 'retrograde': return unit(scale(v, -1));
    case 'hole': return unit(scale(r, -1));
    case 'away': return unit(r);
    case 'normal': return unit(cross(r, v));
  }
}

export function createShipRig(pilot: Pilot = sharedPilot): ShipRig {
  let q: Quat = quatLooking([0, -1, 0]);
  let fov = FOV_DEFAULT;
  let chase = CHASE_DEFAULT;
  let shipId: string | null = null;
  /** Where the camera last was, for the frames after the ship is gone. */
  let lastPos: Vec3 = [0, 0, 60];
  let lastDistance = DIST_MIN;
  let lastAxes: CameraAxes = { right: axesOf(q).right, up: axesOf(q).up, forward: axesOf(q).forward };
  let kept: CameraPose | null = null;
  /**
   * The pose of the rig this one took over from, while no ship has been seen since. Without a
   * ship the view stays where that camera stood (a launch then starts there), not at a fixed
   * point of the scene, which for a large hole lies inside its horizon.
   */
  let from: CameraPose | null = null;
  /** Whether the latest update found a ship. */
  let hadShip = false;
  let wasX = false;

  const setKeys = (dir: Vec3): void => {
    const now = pilot.keys.peek();
    if (now[0] !== dir[0] || now[1] !== dir[1] || now[2] !== dir[2]) pilot.keys.value = dir;
  };

  return {
    update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState {
      const h = stepOf(dt);
      const keys = input.keys;
      const height = Math.max(1, num(input.height));
      let active = false;

      // Look around: a drag turns the view; the arrow keys too; Z and C roll.
      const perPx = fov / height;
      const yaw = num(input.dragX) * perPx + axis(keys, ['ArrowLeft'], ['ArrowRight']) * KEY_LOOK * fov * h;
      const pitch = num(input.dragY) * perPx + axis(keys, ['ArrowUp'], ['ArrowDown']) * KEY_LOOK * fov * h;
      const roll = -num(input.twist) + axis(keys, ['KeyZ'], ['KeyC']) * KEY_ROLL * h;
      if (yaw !== 0 || pitch !== 0 || roll !== 0) {
        let next = q;
        if (yaw !== 0) next = quatMul(next, quatFromAxisAngle(AXIS_Y, yaw));
        if (pitch !== 0) next = quatMul(next, quatFromAxisAngle(AXIS_X, pitch));
        if (roll !== 0) next = quatMul(next, quatFromAxisAngle(AXIS_Z, roll));
        q = quatNormalize(next);
        kept = null;
        active = true;
      }
      // The wheel or a pinch: the field of view in the seat, the distance behind in the chase view.
      const wheel = input.zoom > 0 && Number.isFinite(input.zoom) ? Math.log(input.zoom) : 0;
      const narrow = axis(keys, ['BracketRight'], ['BracketLeft']) * KEY_FOV * h + (pilot.chase.peek() ? 0 : wheel);
      if (narrow !== 0) {
        fov = clamp(fov * Math.exp(-narrow), FOV_MIN, FOV_MAX);
        kept = null;
        active = true;
      }
      if (pilot.chase.peek() && wheel !== 0) {
        chase = clamp(chase * Math.exp(-wheel), CHASE_MIN, CHASE_MAX);
        kept = null;
        active = true;
      }

      const ship = shipIn(snapshot);
      shipId = ship ? ship.id : shipId;
      hadShip = ship !== null;
      if (ship) from = null;
      else if (from) {
        // Follow the other camera's target as it moves, so the view does not jump when the rig changes.
        const k = from.target !== null ? indexOfBody(snapshot, from.target) : -1;
        const at = placementOf(from, k >= 0 ? vecOf(snapshot, k, OFF_POS) : ZERO3).pos;
        if (finite3(at)) lastPos = at;
      }

      // A request from the panel to face somewhere.
      const want = pilot.look.peek();
      if (want !== null) {
        pilot.look.value = null;
        const dir = ship ? lookDirection(want, ship) : null;
        if (dir && ship) {
          // Up on the screen: the orbit's normal where there is one, else the scene's z.
          const normal = lookDirection('normal', ship) ?? AXIS_Z;
          q = quatLooking(scale(dir, -1), Math.abs(dot(normal, dir)) > 0.999 ? AXIS_X : normal);
          kept = null;
          active = true;
        }
      }

      const a = axesOf(q);
      // Thrust from the keys and the touch stick, along the view: W S ahead and back, A D left and right, E Q up and down.
      const kx = axis(keys, ['KeyD'], ['KeyA']) + num(input.stick[0]);
      const ky = axis(keys, ['KeyE'], ['KeyQ']) + num(input.stick[1]);
      const kz = axis(keys, ['KeyW'], ['KeyS']) + num(input.stick[2]);
      const len = Math.hypot(kx, ky, kz);
      if (ship && len > 0) {
        const g = 1 / Math.max(1, len);
        setKeys([(a.right[0] * kx + a.up[0] * ky + a.forward[0] * kz) * g, (a.right[1] * kx + a.up[1] * ky + a.forward[1] * kz) * g, (a.right[2] * kx + a.up[2] * ky + a.forward[2] * kz) * g]);
      } else setKeys(ZERO3);
      // X: engines off.
      const x = keys.has('KeyX');
      if (x && !wasX) pilot.lock.value = 'off';
      wasX = x;

      if (!ship) {
        // No ship (none yet, or the ride is over): stay where the camera last was, as the free camera would see it.
        const made = observerState(lastPos, q, fov, SHIP_RIG_ID, active, snapshot);
        lastAxes = made.axes;
        return made.state;
      }

      // Where the camera is: in the seat, or a little behind and above.
      const behind = pilot.chase.peek() ? clamp(chase * (ship.distance > 0 ? ship.distance : 1), DIST_MIN, Infinity) : 0;
      const pos: Vec3 = behind > 0
        ? [ship.pos[0] + (a.back[0] + CHASE_RISE * a.up[0]) * behind, ship.pos[1] + (a.back[1] + CHASE_RISE * a.up[1]) * behind, ship.pos[2] + (a.back[2] + CHASE_RISE * a.up[2]) * behind]
        : ship.pos;
      lastPos = pos;
      lastDistance = Math.max(behind, DIST_MIN);
      const axes: CameraAxes = { right: a.right, up: a.up, forward: a.forward };
      lastAxes = axes;
      const holes = holesOf(snapshot).slice(0, MAX_HOLES).map((hole) => hole.hole);
      const frame = tetradFor(pos, [1, ship.vel[0], ship.vel[1], ship.vel[2]], axes, holes);
      if (!frame.tetrad.every(finite4)) return observerState(pos, q, fov, SHIP_RIG_ID, active, snapshot).state;
      // The picture changes whenever the ship moves, but "moving" is for the visitor's own changes: the pipeline may lower resolution while it is true.
      return { pos, u: frame.u, tetrad: frame.tetrad, fovY: fov, rig: SHIP_RIG_ID, moving: active };
    },

    pose(): CameraPose {
      if (kept) return kept;
      // Without a ship the camera is a free point: say where, so that the next rig starts there.
      if (!hadShip) return poseOf({ pos: lastPos, q, dist: lastDistance, fovY: fov }, SHIP_RIG_ID, null, ZERO3);
      return { rig: SHIP_RIG_ID, target: shipId, offset: ZERO3, distance: lastDistance, orientation: q, fovY: fov };
    },

    applyPose(pose: CameraPose): void {
      const p = cleanPose(pose);
      q = p.orientation;
      fov = p.fovY;
      // The view is from the ship whenever there is one: a pose made elsewhere then brings only its
      // direction and field of view. (The controller hands over another rig's pose with this rig's
      // id, so its origin cannot be told from `rig`.) Until a ship appears, the camera stands
      // where the pose places it, so a launch starts there and the picture does not jump.
      kept = { ...p, rig: SHIP_RIG_ID };
      from = p;
    },

    setTarget(): void {
      // The ship's view follows the ship and nothing else.
    },

    setOptions(): void {
      // Nothing here glides, so reduced motion changes nothing; and the ship goes inside a hole by falling, not by an option.
    },

    axes(): CameraAxes {
      return lastAxes;
    },
  };
}

/** The orientation that looks from `from` towards `to`, with `up` as near to up on the screen as that allows: for scenarios and the panel's "board" action. */
export function orientationTowards(from: Vec3, to: Vec3, up: Vec3 = AXIS_Z): Quat {
  const back = normalize(sub(from, to), AXIS_Y);
  let right = cross(up, back);
  if (norm(right) < 1e-9) right = cross(AXIS_X, back);
  right = normalize(right, AXIS_X);
  return quatFromBasis(right, cross(back, right), back);
}
