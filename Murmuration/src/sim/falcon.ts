// The falcon: faster than the birds, with limited turn acceleration, so it sweeps through the
// flock. With a target it pursues it; without one it runs the autopilot cycle of architecture 5:
// climb to a point above and beside the flock, stoop through the centroid, pull out past it.
import { centroid } from './flock';
import type { Falcon, Flock, Vec3 } from './types';

const CRUISE = 30;
const STOOP = 45;
const MIN_SPEED = 14;
const TURN_GAIN = 4;
const MAX_ACC = 55;
// Pursuit of a target: a sprint toward a distant one and a much harder turn, so steering feels direct.
const SPRINT = 140;
const PURSUIT_GAIN = 8;
const PURSUIT_ACC = 320;
const PURSUIT_ACC_NEAR = 25; // close to the target it turns gently: a circle of about 8 m at the least speed
const PURSUIT_SLOW = 2.5; // wanted speed per metre left, which brings it in without a wide orbit
const MIN_Y = 10;
const MAX_Y = 112;
const MAX_X = 320;
const MAX_Z = 130;

const CLIMB = 0;
const DIVE = 1;
const PULL_OUT = 2;

/** The public Falcon plus the autopilot's state. The scene sees only Falcon. */
interface FalconState extends Falcon {
  mode: number;
  timer: number;
  side: number;
  /** Where the pull-out is heading. */
  ox: number;
  oy: number;
  oz: number;
  c: Vec3;
}

export function createFalcon(): Falcon {
  const f: FalconState = {
    x: -150, y: 85, z: 30,
    vx: CRUISE, vy: 0, vz: 0,
    autopilot: true,
    mode: CLIMB, timer: 0, side: 1,
    ox: 0, oy: 0, oz: 0,
    c: { x: 0, y: 0, z: 0 },
  };
  return f;
}

function steer(f: Falcon, tx: number, ty: number, tz: number, speed: number, dt: number, gain = TURN_GAIN, maxAcc = MAX_ACC, maxSpeed = STOOP): void {
  const dx = tx - f.x;
  const dy = ty - f.y;
  const dz = tz - f.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > 1e-3) {
    let ax = ((dx / d) * speed - f.vx) * gain;
    let ay = ((dy / d) * speed - f.vy) * gain;
    let az = ((dz / d) * speed - f.vz) * gain;
    const a2 = ax * ax + ay * ay + az * az;
    if (a2 > maxAcc * maxAcc) {
      const sc = maxAcc / Math.sqrt(a2);
      ax *= sc;
      ay *= sc;
      az *= sc;
    }
    f.vx += ax * dt;
    f.vy += ay * dt;
    f.vz += az * dt;
  }
  // A falcon cannot hover: keep it moving, and never faster than a stoop (a sprint in pursuit).
  let sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz);
  if (maxSpeed > STOOP && sp < MIN_SPEED && f.vx * dx + f.vy * dy + f.vz * dz < 0) {
    // In pursuit, a falcon that has flown straight past a still target and braked to the least
    // speed is pushed sideways (level, toward the target's side) so that it turns back. Otherwise
    // the least speed would hold it on its way out for good.
    const h = Math.sqrt(f.vx * f.vx + f.vz * f.vz);
    let sx = h > 1e-6 ? f.vz / h : 0;
    let sz = h > 1e-6 ? -f.vx / h : 1;
    if (sx * dx + sz * dz < 0) {
      sx = -sx;
      sz = -sz;
    }
    f.vx += sx * maxAcc * dt;
    f.vz += sz * maxAcc * dt;
    sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz);
  }
  if (sp < 1e-6) {
    f.vx = MIN_SPEED;
    f.vy = 0;
    f.vz = 0;
  } else if (sp < MIN_SPEED || sp > maxSpeed) {
    const sc = (sp < MIN_SPEED ? MIN_SPEED : maxSpeed) / sp;
    f.vx *= sc;
    f.vy *= sc;
    f.vz *= sc;
  }
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  f.z += f.vz * dt;
  if (f.y < MIN_Y) {
    f.y = MIN_Y;
    if (f.vy < 0) f.vy = 0;
  } else if (f.y > MAX_Y) {
    f.y = MAX_Y;
    if (f.vy > 0) f.vy = 0;
  }
  if (f.x > MAX_X) f.x = MAX_X;
  else if (f.x < -MAX_X) f.x = -MAX_X;
  if (f.z > MAX_Z) f.z = MAX_Z;
  else if (f.z < -MAX_Z) f.z = -MAX_Z;
}

/** Advance the falcon. `target` null means autopilot. Allocates nothing. */
export function stepFalcon(falcon: Falcon, target: Vec3 | null, flock: Flock, dt: number): void {
  const f = falcon as FalconState;
  if (!(dt > 0)) return;
  if (target !== null) {
    if (f.autopilot) f.autopilot = false;
    // The autopilot starts its cycle afresh when it next takes over.
    f.mode = CLIMB;
    f.timer = 0;
    const dx = target.x - f.x;
    const dy = target.y - f.y;
    const dz = target.z - f.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const speed = Math.min(SPRINT, Math.max(MIN_SPEED, d * PURSUIT_SLOW));
    const acc = Math.min(PURSUIT_ACC, Math.max(PURSUIT_ACC_NEAR, d * 16));
    steer(f, target.x, target.y, target.z, speed, dt, PURSUIT_GAIN, acc, SPRINT);
    return;
  }

  f.autopilot = true;
  f.timer += dt;
  const c = centroid(flock, f.c);
  if (f.mode === CLIMB) {
    const tx = c.x + f.side * 95;
    const ty = Math.min(MAX_Y - 6, c.y + 42);
    const tz = c.z + f.side * 25;
    const dx = tx - f.x;
    const dy = ty - f.y;
    const dz = tz - f.z;
    if (dx * dx + dy * dy + dz * dz < 30 * 30 || f.timer > 7) {
      f.mode = DIVE;
      f.timer = 0;
    }
    steer(f, tx, ty, tz, CRUISE, dt);
  } else if (f.mode === DIVE) {
    const dx = c.x - f.x;
    const dy = c.y - f.y;
    const dz = c.z - f.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < 10 * 10 || f.timer > 6) {
      // Carry on past: aim well beyond the flock along the present heading, levelling out.
      const sp = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz) + 1e-6;
      f.ox = f.x + (f.vx / sp) * 140;
      f.oy = Math.max(MIN_Y + 12, c.y - 8);
      f.oz = f.z + (f.vz / sp) * 140;
      f.mode = PULL_OUT;
      f.timer = 0;
    }
    steer(f, c.x, c.y, c.z, STOOP, dt);
  } else {
    if (f.timer > 2.2) {
      f.mode = CLIMB;
      f.timer = 0;
      f.side = -f.side;
    }
    steer(f, f.ox, f.oy, f.oz, CRUISE, dt);
  }
}
