// A damped orbit camera that stays above the sand, flies between poses, and keeps the site in the
// part of the window the side panels leave clear (by shifting the projection, not the camera).
import { PerspectiveCamera, Vector3 } from 'three';

export interface Pose {
  target: Vector3;
  distance: number;
  /** radians, from +x towards +z */
  azimuth: number;
  /** radians above the horizon */
  elevation: number;
}

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const FOV = 38;

const clonePose = (p: Pose): Pose => ({ target: p.target.clone(), distance: p.distance, azimuth: p.azimuth, elevation: p.elevation });
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Rig {
  camera: PerspectiveCamera;
  /** the pose being shown */
  pose: Pose;
  set(pose: Pose): void;
  fly(pose: Pose, ms: number): Promise<void>;
  rotate(dAzimuth: number, dElevation: number): void;
  zoom(factor: number): void;
  pan(dxPx: number, dyPx: number): void;
  setViewport(width: number, height: number): void;
  setInsets(insets: Insets): void;
  /**
   * scale of the site, the ground under any point, the points of its foot (the lens shift keeps
   * them in view) and the points that outline it (the camera stands back until they fit)
   */
  setWorld(scale: number, heightAt: (x: number, z: number) => number, foot: Vector3[], outline: Vector3[]): void;
  /** the pose the site is meant to be seen from: the standing-back distance is measured from it */
  setHome(pose: Pose): void;
  /** the pose the camera is at, or flying to, or settling on: where it should be put back to after a rebuild */
  goalPose(): Pose;
  /** the pose set with setHome (null before one is set) */
  homePose(): Pose | null;
  /** the insets now asked for */
  insetsGoal(): Insets;
  /** the insets in use this frame (they glide to the goal) */
  insetsNow(): Insets;
  /** how far the camera stands at the opening view, after standing back to fit the window */
  homeReach(): number;
  /** where the horizon sits, as a fraction of the clear height from its top */
  setHorizon(fraction: number): void;
  /** advance; true while something is still moving */
  update(dt: number): boolean;
  /** end a flight at once */
  finish(): void;
}

export function createRig(): Rig {
  const camera = new PerspectiveCamera(FOV, 1, 1, 1000);
  const pose: Pose = { target: new Vector3(), distance: 100, azimuth: Math.PI / 2, elevation: 0.25 };
  let goal = clonePose(pose);
  let tween: { from: Pose; to: Pose; t: number; ms: number; done: () => void } | null = null;
  let width = 1;
  let height = 1;
  const insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  const insetGoal: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  let scale = 50;
  let heightAt = (_x: number, _z: number) => 0;
  let horizon = 0.2;
  let keep: Vector3[] = [];
  let outline: Vector3[] = [];
  let home: Pose | null = null;
  let fit = 1;
  let fitGoal = 1;
  let dirty = true;
  const probe = new Vector3();
  const scratch = new PerspectiveCamera(FOV, 1, 1, 1000);

  function endTween(): void {
    if (!tween) return;
    const done = tween.done;
    tween = null;
    done();
  }

  function interrupt(): void {
    if (tween) {
      goal = clonePose(pose);
      endTween();
    }
  }

  function clampGoal(): void {
    goal.distance = Math.min(scale * 11, Math.max(scale * 0.12, goal.distance));
    goal.elevation = Math.min(1.45, Math.max(-0.15, goal.elevation));
    const t = goal.target;
    const reach = scale * 2.2;
    t.x = Math.min(reach, Math.max(-reach, t.x));
    t.z = Math.min(reach, Math.max(-reach, t.z));
    t.y = Math.min(scale * 1.6, Math.max(-scale, t.y));
  }

  /** how far to stand back from the home pose so the whole site fits the clear part of the window */
  function measureFit(): number {
    const clearW = Math.max(80, width - insetGoal.left - insetGoal.right);
    const clearH = Math.max(80, height - insetGoal.top - insetGoal.bottom);
    if (!home || !outline.length) {
      return Math.pow(Math.max(1, 1.3 / (clearW / clearH)), 0.82) * Math.pow(height / clearH, 0.7);
    }
    const d = home.distance;
    scratch.aspect = width / height;
    scratch.position.set(
      home.target.x + d * Math.cos(home.elevation) * Math.cos(home.azimuth),
      home.target.y + d * Math.sin(home.elevation),
      home.target.z + d * Math.cos(home.elevation) * Math.sin(home.azimuth),
    );
    scratch.lookAt(home.target);
    scratch.near = Math.max(scale * 0.004, d * 0.012);
    scratch.far = scale * 60 + d;
    scratch.updateProjectionMatrix();
    scratch.updateMatrixWorld();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of outline) {
      probe.copy(p).project(scratch);
      if (probe.z >= 1) continue;
      const x = ((probe.x + 1) / 2) * width;
      const y = ((1 - probe.y) / 2) * height;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    if (!(maxX > minX)) return 1;
    return Math.max(1, (maxX - minX) / (0.92 * clearW), (maxY - minY) / (0.7 * clearH));
  }

  function refit(snap: boolean): void {
    fitGoal = measureFit();
    if (snap) fit = fitGoal;
    dirty = true;
  }

  function place(): void {
    const clearW = Math.max(80, width - insets.left - insets.right);
    const clearH = Math.max(80, height - insets.top - insets.bottom);
    const d = pose.distance * fit;
    // never below the sand
    let el = pose.elevation;
    const ca = Math.cos(pose.azimuth);
    const sa = Math.sin(pose.azimuth);
    const x = pose.target.x + d * Math.cos(el) * ca;
    const z = pose.target.z + d * Math.cos(el) * sa;
    const floor = Math.max(0, heightAt(x, z)) + scale * 0.045;
    if (pose.target.y + d * Math.sin(el) < floor) el = Math.asin(Math.min(1, Math.max(-1, (floor - pose.target.y) / d)));
    camera.position.set(
      pose.target.x + d * Math.cos(el) * ca,
      pose.target.y + d * Math.sin(el),
      pose.target.z + d * Math.cos(el) * sa,
    );
    camera.lookAt(pose.target);
    camera.near = Math.max(scale * 0.004, d * 0.012);
    camera.far = scale * 60 + d;
    camera.aspect = width / height;

    // shift the lens down so the sky stays in the frame, but not so far that the foot leaves it
    const half = Math.tan((FOV * Math.PI) / 360);
    const natural = 0.5 - Math.tan(el) / (2 * half);
    let shift = Math.min(0.22, Math.max(0, horizon - natural)) * (1 - smooth(0.5, 0.95, el));
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    let lowest = -Infinity;
    for (const p of keep) {
      probe.copy(p).project(camera);
      if (probe.z < 1) lowest = Math.max(lowest, ((1 - probe.y) / 2) * height);
    }
    if (lowest > -Infinity) shift = Math.max(0, Math.min(shift, (0.95 * clearH - lowest + height / 2 - clearH / 2) / clearH));
    const cx = insets.left + clearW / 2;
    const cy = insets.top + clearH / 2 + shift * clearH;
    camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height);
    camera.updateMatrixWorld();
  }

  const rig: Rig = {
    camera,
    pose,
    set(next) {
      endTween();
      Object.assign(pose, clonePose(next));
      goal = clonePose(next);
      dirty = true;
      place();
    },
    fly(next, ms) {
      endTween();
      if (ms <= 0) {
        rig.set(next);
        return Promise.resolve();
      }
      const to = clonePose(next);
      to.azimuth = pose.azimuth + wrapAngle(next.azimuth - pose.azimuth);
      goal = clonePose(to);
      return new Promise<void>((done) => {
        tween = { from: clonePose(pose), to, t: 0, ms, done };
      });
    },
    rotate(da, de) {
      interrupt();
      goal.azimuth += da;
      goal.elevation += de;
      clampGoal();
      dirty = true;
    },
    zoom(factor) {
      interrupt();
      goal.distance *= factor;
      clampGoal();
      dirty = true;
    },
    pan(dx, dy) {
      interrupt();
      const perPx = (2 * camera.position.distanceTo(pose.target) * Math.tan((FOV * Math.PI) / 360)) / height;
      const e = camera.matrixWorld.elements;
      goal.target.addScaledVector(new Vector3(e[0], e[1], e[2]), -dx * perPx);
      goal.target.addScaledVector(new Vector3(e[4], e[5], e[6]), dy * perPx);
      clampGoal();
      dirty = true;
    },
    setViewport(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      refit(true);
      place();
    },
    setInsets(next) {
      Object.assign(insetGoal, next);
      refit(false);
    },
    goalPose: () => clonePose(tween ? tween.to : goal),
    homePose: () => (home ? clonePose(home) : null),
    insetsGoal: () => ({ ...insetGoal }),
    insetsNow: () => ({ ...insets }),
    homeReach: () => (home ?? pose).distance * fit,
    setWorld(s, ground, foot, shape) {
      scale = s;
      heightAt = ground;
      keep = foot;
      outline = shape;
      home = null;
      refit(true);
    },
    setHome(next) {
      home = clonePose(next);
      refit(true);
    },
    setHorizon(fraction) {
      horizon = fraction;
      dirty = true;
    },
    finish() {
      if (!tween) return;
      Object.assign(pose, clonePose(tween.to));
      endTween();
      place();
    },
    update(dt) {
      let moving = dirty;
      dirty = false;
      for (const k of ['left', 'right', 'top', 'bottom'] as const) {
        const diff = insetGoal[k] - insets[k];
        if (Math.abs(diff) > 0.5) {
          insets[k] += diff * (1 - Math.exp(-dt * 9));
          moving = true;
        } else if (diff !== 0) {
          insets[k] = insetGoal[k];
          moving = true;
        }
      }
      if (tween) {
        tween.t = Math.min(1, tween.t + (dt * 1000) / tween.ms);
        const k = ease(tween.t);
        const { from, to } = tween;
        pose.target.lerpVectors(from.target, to.target, k);
        pose.distance = from.distance * Math.pow(to.distance / from.distance, k);
        pose.azimuth = from.azimuth + (to.azimuth - from.azimuth) * k;
        pose.elevation = from.elevation + (to.elevation - from.elevation) * k;
        moving = true;
        if (tween.t >= 1) endTween();
      } else {
        const k = 1 - Math.exp(-dt * 11);
        const da = goal.azimuth - pose.azimuth;
        const de = goal.elevation - pose.elevation;
        const dd = Math.log(goal.distance / pose.distance);
        const dt2 = pose.target.distanceTo(goal.target);
        if (Math.abs(da) > 2e-4 || Math.abs(de) > 2e-4 || Math.abs(dd) > 2e-4 || dt2 > scale * 2e-4) {
          pose.azimuth += da * k;
          pose.elevation += de * k;
          pose.distance *= Math.exp(dd * k);
          pose.target.lerp(goal.target, k);
          moving = true;
        }
      }
      if (Math.abs(fitGoal - fit) > 1e-3) {
        fit += (fitGoal - fit) * (1 - Math.exp(-dt * 6));
        moving = true;
      }
      if (moving) place();
      return moving;
    },
  };
  return rig;
}
