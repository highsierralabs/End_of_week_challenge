// The orbit rig: the camera circles a pivot (a body it follows, or a free point) at a distance.
//
// The one thing to know before changing anything: there are two copies of the camera in here.
// The *goal* is where the visitor's input has put it; what is *shown* trails the goal by a
// spring, and the springs hold the difference between the two (spring.ts), so with the
// differences at zero the shown camera is the goal exactly. Input always edits the goal and
// compensates the difference, which is why a wheel notch glides and a drag never jumps. Both
// copies are kept out of solid bodies by lengthening the distance along the view axis, never by
// moving the pivot.
import { type InputFrame } from '../contracts/camera';
import { type Quat, type Vec3, ZERO3, add, cross, norm, quatFromAxisAngle, quatMul, quatNormalize, quatRotate, scale, sub } from '../contracts/math';
import { type CameraState } from '../contracts/render';
import { type CameraPose } from '../contracts/scene';
import { OFF_POS, indexOfBody, vecOf, type SimSnapshot } from '../contracts/sim';
import { type CameraAxes } from '../physics/kerr/observers';
import { axis, held, num, observerState, stepOf, type FreeRig, type RigOptions } from './freecam';
import { DIST_MAX, DIST_MIN, FOV_DEFAULT, FOV_MAX, FOV_MIN, cleanPose } from './pose';
import { AXIS_X, AXIS_Z, axesOf, clamp, quatLooking } from './quat';
import { SCALE_FLOOR, exitAlong, radiusAt, solidsOf, type Solid } from './solids';
import { relax, relaxRotation, rotSpring, spring } from './spring';

export const ORBIT_ID = 'orbit';

/** Radians of orbit per CSS pixel of drag: a drag across a 500 pixel canvas goes about half way round. */
export const ORBIT_RAD_PER_PX = 0.006;
/** The camera stops this far short of looking straight down the scene's z axis when dragged; a pose may still sit on the axis. */
const ELEVATION_MAX = Math.PI / 2 - 0.002;
const KEY_ORBIT = 1.2;
const KEY_ROLL = 1;
/** Natural logarithms of distance per second. */
const KEY_DOLLY = 1.6;
const KEY_FOV = 1.5;
/** Canvas heights per second. */
const KEY_PAN = 0.6;
const W_ROTATE = 32;
const W_DISTANCE = 14;
const W_PIVOT = 20;
const W_FOV = 14;

/** Twelve degrees above the scene's xy plane, seen from -y: a disk in that plane shows its far side lifted over the hole. */
const HOME: Quat = quatLooking([0, -Math.cos(0.21), Math.sin(0.21)]);

/**
 * A turntable step. `right` and `down` are how far the finger moved, in radians of orbit; the
 * scene follows the finger. Motion across the scene's z axis as it appears on screen turns the
 * camera about that axis; motion along it raises or lowers the camera, stopping short of the
 * axis. Whatever roll the camera has is kept, and the drag is read in the rolled frame.
 */
export function turntable(q: Quat, right: number, down: number): Quat {
  const a = axesOf(q);
  // The scene's z axis as a direction on the screen (x right, y up).
  const zx = a.right[2];
  const zy = a.up[2];
  const len = Math.hypot(zx, zy);
  let across = right;
  let along = -down;
  if (len > 1e-6) {
    along = (right * zx - down * zy) / len;
    across = (right * zy + down * zx) / len;
  }
  let out = across !== 0 ? quatMul(quatFromAxisAngle(AXIS_Z, -across), q) : q;
  const back = quatRotate(out, AXIS_Z);
  const elevation = Math.asin(clamp(back[2], -1, 1));
  const change = clamp(elevation - along, -ELEVATION_MAX, ELEVATION_MAX) - elevation;
  if (change !== 0) {
    let level = cross(AXIS_Z, back);
    if (norm(level) < 1e-9) level = quatRotate(out, AXIS_X);
    out = quatMul(quatFromAxisAngle(level, -change), out);
  }
  return quatNormalize(out);
}

/**
 * How much slower than `ORBIT_RAD_PER_PX` a drag turns the camera, 1 for no slower. When a
 * solid body on the view axis is large on screen, turning at the full rate would whip its
 * surface past many times faster than the finger; the rate is then cut so that the surface
 * under the pointer keeps pace with it, as a globe turned by hand does. A horizon has no surface
 * to follow, so beside a hole the cut stops at a tenth; beside a star or planet at a hundredth.
 */
export function grabFactor(solids: readonly Solid[], pivot: Vec3, back: Vec3, d: number, fovY: number, height: number): number {
  let factor = 1;
  for (const s of solids) {
    if (s.soft) continue;
    const t = exitAlong(s, pivot, back, s.keep);
    if (t === null || !(t > 0) || !(t < d)) continue;
    // The body's radius along the axis, in pixels as seen from the camera.
    const pixels = (t * height) / (2 * Math.tan(fovY / 2) * (d - t));
    factor = Math.min(factor, Math.max(1 / (pixels * ORBIT_RAD_PER_PX), s.kind === 'blackhole' ? 0.1 : 0.01));
  }
  return factor;
}

/** The least distance not below `d` at which a camera `d` behind `pivot` along `back` is outside every solid. */
export function clearDistance(solids: readonly Solid[], pivot: Vec3, back: Vec3, d: number): number {
  let out = d;
  for (let pass = 0; pass < 2; pass++) {
    for (const s of solids) {
      if (s.soft) continue;
      if (radiusAt(s, add(pivot, scale(back, out))) >= s.keep) continue;
      const t = exitAlong(s, pivot, back, s.keep);
      if (t !== null && t > out) out = t * (1 + 1e-9);
    }
  }
  return clamp(out, DIST_MIN, DIST_MAX);
}

export function createOrbitRig(): FreeRig {
  let goInside = false;
  let smooth = true;
  let target: string | null = null;
  let targetPos: Vec3 = ZERO3;
  // The goal.
  let off: Vec3 = ZERO3;
  let dist = 60;
  let q: Quat = HOME;
  let fov = FOV_DEFAULT;
  // What is shown, as differences from the goal: pivot (sim lengths), ln distance, ln field of view.
  const ePivot = [spring(), spring(), spring()] as const;
  const eDist = spring();
  const eFov = spring();
  let shownQ: Quat = q;
  const rot = rotSpring();
  let lastSnap: SimSnapshot | null = null;
  let lastAxes: CameraAxes = { right: axesOf(q).right, up: axesOf(q).up, forward: axesOf(q).forward };

  const settle = (): void => {
    for (const s of ePivot) s.x = s.v = 0;
    eDist.x = eDist.v = eFov.x = eFov.v = 0;
    rot.w[0] = rot.w[1] = rot.w[2] = 0;
    shownQ = q;
  };
  const shownOff = (): Vec3 => [off[0] + ePivot[0].x, off[1] + ePivot[1].x, off[2] + ePivot[2].x];
  const find = (id: string | null): Vec3 | null => {
    if (id === null || !lastSnap) return null;
    const i = indexOfBody(lastSnap, id);
    return i < 0 ? null : vecOf(lastSnap, i, OFF_POS);
  };

  /**
   * Move the goal in or out by `ln` natural logarithms: of its distance from the pivot, or,
   * when a solid body lies on the line from the pivot to the camera (the body orbited, as a
   * rule), of its height above that body along the line. So a pinch scales the picture by the
   * ratio of the finger spacing at any distance, and an approach to a surface slows as it nears.
   */
  const dolly = (ln: number, pivot: Vec3, solids: readonly Solid[]): void => {
    const n = Math.min(64, Math.max(1, Math.ceil(Math.abs(ln) / 0.1)));
    const f = Math.exp(-ln / n) - 1;
    const back = quatRotate(q, AXIS_Z);
    for (let k = 0; k < n; k++) {
      let room = dist;
      for (const s of solids) {
        if (s.soft) continue;
        const t = exitAlong(s, pivot, back, s.keep);
        if (t !== null && t > 0 && t <= dist * (1 + 1e-9)) room = Math.min(room, Math.max(dist - t, SCALE_FLOOR * s.size));
      }
      dist = clamp(dist + room * f, DIST_MIN, DIST_MAX);
    }
  };

  return {
    update(dt: number, input: InputFrame, snapshot: SimSnapshot): CameraState {
      const h = stepOf(dt);
      lastSnap = snapshot;
      const found = find(target);
      if (found) targetPos = found;
      const origin = target === null ? ZERO3 : targetPos;
      const solids = solidsOf(snapshot, goInside);
      const keys = input.keys;
      const shift = held(keys, 'ShiftLeft', 'ShiftRight');
      const alt = held(keys, 'AltLeft', 'AltRight');
      const height = Math.max(1, num(input.height));
      const arrowX = axis(keys, ['ArrowRight'], ['ArrowLeft']);
      const arrowY = axis(keys, ['ArrowUp'], ['ArrowDown']);
      let active = false;

      // Orbit. A key moves the camera, so the scene goes the other way, as a drag that way would.
      const orbitX = axis(keys, ['KeyD'], ['KeyA']) + (shift ? 0 : arrowX);
      const orbitY = axis(keys, ['KeyE'], ['KeyQ']) + (shift ? 0 : arrowY);
      const right = num(input.dragX) * ORBIT_RAD_PER_PX - orbitX * KEY_ORBIT * h;
      const down = num(input.dragY) * ORBIT_RAD_PER_PX + orbitY * KEY_ORBIT * h;
      if (right !== 0 || down !== 0) {
        const grab = grabFactor(solids, add(origin, off), quatRotate(q, AXIS_Z), dist, fov, height);
        q = turntable(q, right * grab, down * grab);
        active = true;
      }
      // A twist turns the picture with the fingers, so the camera rolls the other way.
      const roll = -num(input.twist) + axis(keys, ['KeyZ'], ['KeyC']) * KEY_ROLL * h;
      if (roll !== 0) {
        q = quatNormalize(quatMul(q, quatFromAxisAngle(AXIS_Z, roll)));
        active = true;
      }

      // Pan: the pivot slides in the picture plane so that the scene follows the finger.
      const panX = num(input.panX) - (shift ? arrowX : 0) * KEY_PAN * height * h;
      const panY = num(input.panY) + (shift ? arrowY : 0) * KEY_PAN * height * h;
      if (panX !== 0 || panY !== 0) {
        const a = axesOf(q);
        const k = (2 * dist * Math.tan(fov / 2)) / height;
        const d = add(scale(a.right, -panX * k), scale(a.up, panY * k));
        off = add(off, d);
        for (let i = 0; i < 3; i++) ePivot[i]!.x -= d[i]!;
        active = true;
      }

      // Zoom: distance, or the field of view while Alt is held.
      const wheel = input.zoom > 0 && Number.isFinite(input.zoom) ? Math.log(input.zoom) : 0;
      let lnIn = axis(keys, ['KeyW', 'Equal', 'NumpadAdd'], ['KeyS', 'Minus', 'NumpadSubtract']) * KEY_DOLLY * h;
      let lnNarrow = axis(keys, ['BracketRight'], ['BracketLeft']) * KEY_FOV * h;
      if (alt) lnNarrow += wheel;
      else lnIn += wheel;
      if (lnNarrow !== 0) {
        const next = clamp(fov * Math.exp(-lnNarrow), FOV_MIN, FOV_MAX);
        eFov.x += Math.log(fov / next);
        fov = next;
        active = true;
      }
      if (lnIn !== 0) {
        const before = dist;
        dolly(lnIn, add(origin, off), solids);
        eDist.x += Math.log(before / dist);
        active = true;
      }

      // Keep the goal out of solid bodies.
      const kept = clearDistance(solids, add(origin, off), quatRotate(q, AXIS_Z), dist);
      if (kept !== dist) {
        eDist.x += Math.log(dist / kept);
        dist = kept;
      }

      // Let what is shown close on the goal.
      if (!smooth) settle();
      else if (h > 0) {
        for (const s of ePivot) {
          relax(s, W_PIVOT, h);
          if (Math.abs(s.x) < 1e-7 * dist && Math.abs(s.v) < 1e-6 * dist) s.x = s.v = 0;
        }
        relax(eDist, W_DISTANCE, h);
        if (Math.abs(eDist.x) < 1e-7 && Math.abs(eDist.v) < 1e-6) eDist.x = eDist.v = 0;
        relax(eFov, W_FOV, h);
        if (Math.abs(eFov.x) < 1e-7 && Math.abs(eFov.v) < 1e-6) eFov.x = eFov.v = 0;
        if (shownQ !== q) shownQ = relaxRotation(rot, shownQ, q, W_ROTATE, h);
      }
      const gliding = shownQ !== q || eDist.x !== 0 || eFov.x !== 0 || ePivot[0].x !== 0 || ePivot[1].x !== 0 || ePivot[2].x !== 0;

      // Keep what is shown out of solid bodies too: a rotation in progress may sweep it through one.
      const pivot = add(origin, shownOff());
      const back = quatRotate(shownQ, AXIS_Z);
      let shownDist = dist * Math.exp(eDist.x);
      const keptShown = clearDistance(solids, pivot, back, shownDist);
      if (keptShown !== shownDist) {
        eDist.x = Math.log(keptShown / dist);
        eDist.v = 0;
        shownDist = keptShown;
      }
      const made = observerState(add(pivot, scale(back, shownDist)), shownQ, fov * Math.exp(eFov.x), ORBIT_ID, active || gliding, snapshot);
      lastAxes = made.axes;
      return made.state;
    },

    pose(): CameraPose {
      return { rig: ORBIT_ID, target, offset: shownOff(), distance: dist * Math.exp(eDist.x), orientation: shownQ, fovY: fov * Math.exp(eFov.x) };
    },

    applyPose(pose: CameraPose): void {
      const p = cleanPose(pose);
      if (p.target !== target) targetPos = ZERO3;
      target = p.target;
      targetPos = find(target) ?? targetPos;
      off = p.offset;
      dist = p.distance;
      q = p.orientation;
      fov = p.fovY;
      settle();
    },

    setTarget(bodyId: string | null): void {
      if (bodyId === target) return;
      const from = target === null ? ZERO3 : targetPos;
      const shown = add(from, shownOff());
      if (bodyId === null) {
        // Let go: the pivot stays where it is in the scene.
        off = add(from, off);
        target = null;
        return;
      }
      target = bodyId;
      const to = find(bodyId);
      targetPos = to ?? ZERO3;
      // The pivot goes to the body; what is shown starts from where it was and glides there.
      off = ZERO3;
      const gap = to ? sub(shown, to) : ZERO3;
      for (let i = 0; i < 3; i++) {
        ePivot[i]!.x = gap[i]!;
        ePivot[i]!.v = 0;
      }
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
