// The fly rig: six degrees of freedom, with a speed that is a fixed fraction per second of the
// distance to the nearest thing.
//
// The one thing to know before changing anything: the rig's velocity is kept in units of that
// distance (solids.ts, `scaleAt`), not in sim lengths. Holding W therefore closes the same
// fraction of the remaining gap every second, from a parsec out or from ten gravitational
// radii, and a long frame is cut into steps of at most 8 percent of the gap, so the camera
// cannot step over a body however slow the frame was. The position is stored relative to an
// anchor body (the one last focused, or whichever the camera is close to), so that at a high
// time warp the planet being approached does not run away from under the camera.
import { type InputFrame } from '../contracts/camera';
import { type Quat, type Vec3, ZERO3, add, norm, quatFromAxisAngle, quatMul, quatNormalize, scale, sub } from '../contracts/math';
import { type CameraState } from '../contracts/render';
import { type CameraPose } from '../contracts/scene';
import { OFF_POS, indexOfBody, vecOf, type SimSnapshot } from '../contracts/sim';
import { type CameraAxes } from '../physics/kerr/observers';
import { axis, held, num, observerState, stepOf, type FreeRig, type RigOptions } from './freecam';
import { DIST_MAX, DIST_MIN, FOV_DEFAULT, FOV_MAX, FOV_MIN, cleanPose, placementOf, poseOf } from './pose';
import { AXIS_X, AXIS_Y, AXIS_Z, axesOf, clamp, quatLooking } from './quat';
import { clear, scaleAt, solidsOf, type Solid } from './solids';
import { relax, relaxRotation, rotSpring, spring } from './spring';

export const FLY_ID = 'fly';

/** Fraction of the distance to the nearest thing covered per second, and the Shift multiplier. */
export const FLY_CRUISE = 0.8;
export const FLY_BOOST = 4;
/** Seconds for the velocity to follow the keys. */
const RATE_TAU = 0.12;
/** 1/s: how fast a wheel notch's worth of travel is paid out. */
const W_DOLLY = 10;
const W_ROTATE = 32;
const W_FOV = 14;
/** Fields of view per second for the arrow keys. */
const KEY_LOOK = 0.9;
const KEY_ROLL = 1;
const KEY_FOV = 1.5;
/** Largest step, as a fraction of the distance to the nearest thing. */
const STEP = 0.08;
/** The camera starts to move with a body inside this many of its radii, and stops beyond the second. */
const ANCHOR_GRAB = 10;
const ANCHOR_RELEASE = 20;

const HOME: Quat = quatLooking([0, -Math.cos(0.21), Math.sin(0.21)]);

export function createFlyRig(): FreeRig {
  let goInside = false;
  let smooth = true;
  let anchor: string | null = null;
  /** True when the anchor was asked for (a focus or a pose), not picked up by coming close. */
  let chosen = false;
  let anchorPos: Vec3 = ZERO3;
  /** Position relative to the anchor, or in the scene with none. */
  let rel: Vec3 = scale(axesOf(HOME).back, 60);
  let q: Quat = HOME;
  let shownQ: Quat = q;
  const rot = rotSpring();
  let fov = FOV_DEFAULT;
  const eFov = spring();
  /** Velocity along the camera's right, up and back axes, in distances-to-the-nearest-thing per second. */
  const rate: [number, number, number] = [0, 0, 0];
  /** Wheel and pinch travel not yet paid out, natural logarithms of distance; positive is forward. */
  let pending = 0;
  let lastScale = 60;
  let lastSnap: SimSnapshot | null = null;
  let lastAxes: CameraAxes = { right: axesOf(q).right, up: axesOf(q).up, forward: axesOf(q).forward };
  /** The pose last applied, returned as it was given until something moves. */
  let kept: CameraPose | null = null;

  const find = (id: string | null): Vec3 | null => {
    if (id === null || !lastSnap) return null;
    const i = indexOfBody(lastSnap, id);
    return i < 0 ? null : vecOf(lastSnap, i, OFF_POS);
  };

  /** Pick up the body the camera has come close to, and let go of one it has left. */
  const reanchor = (solids: readonly Solid[], pos: Vec3): void => {
    let nearest: Solid | null = null;
    let best = Infinity;
    let current = Infinity;
    for (const s of solids) {
      if (!(s.size > 0) || s.kind === 'probe') continue;
      const d = norm(sub(pos, s.center)) / s.size;
      if (s.id === anchor) current = d;
      if (d < best) {
        best = d;
        nearest = s;
      }
    }
    if (nearest && nearest.id !== anchor && best < ANCHOR_GRAB && best * 1.2 < current) {
      anchor = nearest.id;
      chosen = false;
      anchorPos = nearest.center;
      rel = sub(pos, anchorPos);
      kept = null;
    } else if (anchor !== null && !chosen && !(current <= ANCHOR_RELEASE)) {
      anchor = null;
      rel = pos;
      kept = null;
    }
  };

  return {
    update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState {
      const h = stepOf(dt);
      lastSnap = snapshot;
      const found = find(anchor);
      if (found) anchorPos = found;
      const origin = anchor === null ? ZERO3 : anchorPos;
      const solids = solidsOf(snapshot, goInside);
      const keys = input.keys;
      const alt = held(keys, 'AltLeft', 'AltRight');
      const height = Math.max(1, num(input.height));
      let active = false;

      // Look: a drag takes hold of the scene, so the point under the finger stays under it.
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

      const wheel = input.zoom > 0 && Number.isFinite(input.zoom) ? Math.log(input.zoom) : 0;
      let lnNarrow = axis(keys, ['BracketRight'], ['BracketLeft']) * KEY_FOV * h;
      if (alt) lnNarrow += wheel;
      else pending += wheel;
      if (lnNarrow !== 0) {
        const next = clamp(fov * Math.exp(-lnNarrow), FOV_MIN, FOV_MAX);
        eFov.x += Math.log(fov / next);
        fov = next;
        kept = null;
        active = true;
      }

      // The velocity the keys and the stick ask for, along right, up and back.
      const boost = held(keys, 'ShiftLeft', 'ShiftRight') ? FLY_BOOST : 1;
      const want: [number, number, number] = [
        axis(keys, ['KeyD'], ['KeyA']) + num(input.stick[0]),
        axis(keys, ['KeyE'], ['KeyQ']) + num(input.stick[1]),
        axis(keys, ['KeyS', 'Minus', 'NumpadSubtract'], ['KeyW', 'Equal', 'NumpadAdd']) - num(input.stick[2]),
      ];
      const len = Math.hypot(want[0], want[1], want[2]);
      const gain = (len > 1 ? 1 / len : 1) * FLY_CRUISE * boost;
      const follow = smooth ? 1 - Math.exp(-h / RATE_TAU) : 1;
      for (let i = 0; i < 3; i++) {
        const goal = want[i]! * gain;
        rate[i] = rate[i]! + (goal - rate[i]!) * follow;
        if (goal === 0 && Math.abs(rate[i]!) < 1e-3) rate[i] = 0;
      }
      let pay = smooth ? pending * (1 - Math.exp(-h * W_DOLLY)) : pending;
      pending -= pay;
      if (Math.abs(pending) < 1e-4) {
        pay += pending;
        pending = 0;
      }

      if (!smooth) {
        shownQ = q;
        eFov.x = eFov.v = 0;
        rot.w[0] = rot.w[1] = rot.w[2] = 0;
      } else if (h > 0) {
        relax(eFov, W_FOV, h);
        if (Math.abs(eFov.x) < 1e-7 && Math.abs(eFov.v) < 1e-6) eFov.x = eFov.v = 0;
        if (shownQ !== q) shownQ = relaxRotation(rot, shownQ, q, W_ROTATE, h);
      }

      // Travel this frame in units of the distance to the nearest thing: keys, a two-finger or
      // right-button drag (the scene follows the finger), and the wheel's share.
      const perPxPan = (2 * Math.tan(fov / 2)) / height;
      const dx = rate[0] * h - num(input.panX) * perPxPan;
      const dy = rate[1] * h + num(input.panY) * perPxPan;
      const dz = rate[2] * h - (1 - Math.exp(-pay));
      let pos = add(origin, rel);
      const travel = Math.hypot(dx, dy, dz);
      if (travel > 0) {
        const a = axesOf(shownQ);
        const n = Math.min(64, Math.max(1, Math.ceil(travel / STEP)));
        for (let k = 0; k < n; k++) {
          const s = scaleAt(solids, pos);
          if (Number.isFinite(s)) lastScale = clamp(s, DIST_MIN, DIST_MAX);
          const f = lastScale / n;
          pos = clear(solids, [
            pos[0] + (a.right[0] * dx + a.up[0] * dy + a.back[0] * dz) * f,
            pos[1] + (a.right[1] * dx + a.up[1] * dy + a.back[1] * dz) * f,
            pos[2] + (a.right[2] * dx + a.up[2] * dy + a.back[2] * dz) * f,
          ]);
        }
        rel = sub(pos, origin);
        kept = null;
        active = true;
      } else {
        // Nothing asked for, but a body may have moved onto the camera, or "go inside" was turned off.
        const s = scaleAt(solids, pos);
        if (Number.isFinite(s)) lastScale = clamp(s, DIST_MIN, DIST_MAX);
        const free = clear(solids, pos);
        if (free !== pos) {
          pos = free;
          rel = sub(pos, origin);
          kept = null;
        }
      }
      reanchor(solids, pos);

      const gliding = shownQ !== q || eFov.x !== 0 || pending !== 0;
      const made = observerState(pos, shownQ, fov * Math.exp(eFov.x), FLY_ID, active || gliding, snapshot);
      lastAxes = made.axes;
      return made.state;
    },

    pose(): CameraPose {
      if (kept) return kept;
      // The point looked at is put as far ahead as the anchor is away, so that changing to the
      // orbit rig while facing a body pivots about that body.
      const ahead = clamp(anchor !== null ? norm(rel) : lastScale, DIST_MIN, DIST_MAX);
      return poseOf({ pos: rel, q: shownQ, dist: ahead, fovY: fov * Math.exp(eFov.x) }, FLY_ID, anchor, ZERO3);
    },

    applyPose(pose: CameraPose): void {
      const p = cleanPose(pose);
      if (p.target !== anchor) anchorPos = ZERO3;
      anchor = p.target;
      chosen = anchor !== null;
      anchorPos = find(anchor) ?? anchorPos;
      rel = placementOf(p, ZERO3).pos;
      q = shownQ = p.orientation;
      fov = p.fovY;
      eFov.x = eFov.v = 0;
      rot.w[0] = rot.w[1] = rot.w[2] = 0;
      rate[0] = rate[1] = rate[2] = 0;
      pending = 0;
      kept = p.rig === FLY_ID ? p : { ...p, rig: FLY_ID };
    },

    setTarget(bodyId: string | null): void {
      if (bodyId === anchor) {
        chosen = bodyId !== null;
        return;
      }
      const pos = add(anchor === null ? ZERO3 : anchorPos, rel);
      anchor = bodyId;
      chosen = bodyId !== null;
      anchorPos = find(bodyId) ?? ZERO3;
      rel = sub(pos, anchorPos);
      kept = null;
    },

    setOptions(options: Partial<RigOptions>): void {
      if (options.goInside !== undefined) goInside = options.goInside;
      if (options.smooth !== undefined) smooth = options.smooth;
    },

    axes(): CameraAxes {
      return lastAxes;
    },
  };
}
