// The flock: three-rule flocking on the 7 nearest neighbours, a drifting roost, soft walls, fear of
// the falcon and an alarm wave (architecture 5). stepFlock allocates nothing.
import { buildGrid, createGrid, nearest, type Grid } from './grid';
import { createRng, nextFloat, seedRng, type Rng } from './rng';
import type { Falcon, Flock, Params, Vec3 } from './types';

/** Numbers the scene and the tests may rely on. */
export const LIMITS = {
  minSpeed: 8,
  maxSpeed: 18,
  /** Hard floor above the reeds, and the outer box no bird leaves. */
  floorY: 8,
  ceilY: 108,
  outerZ: 100,
  /** The outer box in x is boundsX + outerXMargin, and never more than outerXMax. */
  outerXMargin: 60,
  outerXMax: 250,
  perception: 12,
  neighbours: 7,
  maxCandidates: 64,
  centreY: 45,
} as const;

export const DEFAULT_PARAMS: Readonly<Params> = { separation: 1, alignment: 1, cohesion: 1, fearRadius: 40, boundsX: 150 };

export function defaultParams(): Params {
  return { ...DEFAULT_PARAMS };
}

const CELL = 6; // metres; two shells of cells reach the perception radius
const SEP_R = 4;
const SEP_K = 30;
const ALIGN_K = 1.6;
const COH_K = 0.9;
const ROOST_K = 0.09;
const ROOST_MAX = 6;
const ROOST_FREE = 30; // metres round the roost where it does not pull, so the rules shape the flock
const WALL_K = 0.6;
const WALL_Y_K = 1.4;
const SOFT_Y_LOW = 20;
const SOFT_Y_HIGH = 80;
const SOFT_Z = 70;
const WANDER = 2.0;
const LEVEL_K = 0.5; // damps climbing and diving, which keeps the flock wide and shallow
const MAX_ACC = 30;
const FEAR_K = 70;
const CRUISE = 11;
const ALARM_SPEED = 6;
const ALARM_SPREAD = 0.9;
const ALARM_TAU = 0.8; // seconds
const TWO_PI = Math.PI * 2;

/** The public Flock plus what the step needs between calls. The scene sees only Flock. */
interface FlockState extends Flock {
  grid: Grid;
  rng: Rng;
  time: number;
  steps: number;
  alarmPrev: Float32Array;
  nbrIdx: Int32Array;
  nbrD2: Float32Array;
}

function clampCount(flock: Flock, count: number): number {
  const n = Math.floor(Number.isFinite(count) ? count : 0);
  return n < 0 ? 0 : n > flock.capacity ? flock.capacity : n;
}

export function createFlock(capacity: number, count: number, seed: number): Flock {
  const cap = Math.max(1, Math.floor(capacity));
  const f: FlockState = {
    capacity: cap,
    count: 0,
    px: new Float32Array(cap),
    py: new Float32Array(cap),
    pz: new Float32Array(cap),
    vx: new Float32Array(cap),
    vy: new Float32Array(cap),
    vz: new Float32Array(cap),
    phase: new Float32Array(cap),
    alarm: new Float32Array(cap),
    grid: createGrid(cap, CELL, -LIMITS.outerXMax - 6, 0, -LIMITS.outerZ - 4, LIMITS.outerXMax + 6, LIMITS.ceilY + 4, LIMITS.outerZ + 4),
    rng: createRng(seed),
    time: 0,
    steps: 0,
    alarmPrev: new Float32Array(cap),
    nbrIdx: new Int32Array(LIMITS.neighbours),
    nbrD2: new Float32Array(LIMITS.neighbours),
  };
  f.count = clampCount(f, count);
  resetFlock(f, seed);
  return f;
}

/** Put every live bird back in a loose cloud round the centre, flying the same way. */
export function resetFlock(flock: Flock, seed: number): void {
  const f = flock as FlockState;
  seedRng(f.rng, seed);
  f.time = 0;
  f.steps = 0;
  f.alarm.fill(0);
  f.alarmPrev.fill(0);
  const n = f.count;
  // The cloud grows with the cube root of the count, so the spacing stays about the same.
  const scale = Math.min(1.3, Math.max(0.45, Math.cbrt(n / 4000)));
  const heading = nextFloat(f.rng) * TWO_PI;
  const hx = Math.cos(heading);
  const hz = Math.sin(heading) * 0.4;
  for (let i = 0; i < n; i++) {
    // A point in the unit ball by rejection, stretched wide and shallow.
    let x = 0;
    let y = 0;
    let z = 0;
    for (let tries = 0; tries < 16; tries++) {
      x = nextFloat(f.rng) * 2 - 1;
      y = nextFloat(f.rng) * 2 - 1;
      z = nextFloat(f.rng) * 2 - 1;
      if (x * x + y * y + z * z <= 1) break;
    }
    f.px[i] = x * 60 * scale;
    f.py[i] = LIMITS.centreY + y * 18 * scale;
    f.pz[i] = z * 30 * scale;
    f.vx[i] = hx * CRUISE + (nextFloat(f.rng) - 0.5) * 3;
    f.vy[i] = (nextFloat(f.rng) - 0.5) * 2;
    f.vz[i] = hz * CRUISE + (nextFloat(f.rng) - 0.5) * 3;
    f.phase[i] = nextFloat(f.rng) * TWO_PI;
  }
}

/** Change the number of live birds. New birds spawn near the centroid, flying with the flock. */
export function setCount(flock: Flock, count: number): void {
  const f = flock as FlockState;
  const target = clampCount(f, count);
  const old = f.count;
  if (target <= old) {
    f.count = target;
    return;
  }
  let cx = 0;
  let cy: number = LIMITS.centreY;
  let cz = 0;
  let mvx: number = CRUISE;
  let mvy = 0;
  let mvz = 0;
  if (old > 0) {
    cx = 0;
    cy = 0;
    mvx = 0;
    for (let i = 0; i < old; i++) {
      cx += f.px[i]!;
      cy += f.py[i]!;
      cz += f.pz[i]!;
      mvx += f.vx[i]!;
      mvy += f.vy[i]!;
      mvz += f.vz[i]!;
    }
    cx /= old;
    cy /= old;
    cz /= old;
    mvx /= old;
    mvy /= old;
    mvz /= old;
  }
  const spread = Math.min(40, 8 + Math.cbrt(target - old) * 2.5);
  for (let i = old; i < target; i++) {
    f.px[i] = cx + (nextFloat(f.rng) * 2 - 1) * spread;
    f.py[i] = Math.min(LIMITS.ceilY - 10, Math.max(LIMITS.floorY + 4, cy + (nextFloat(f.rng) * 2 - 1) * spread * 0.4));
    f.pz[i] = cz + (nextFloat(f.rng) * 2 - 1) * spread * 0.6;
    f.vx[i] = mvx + (nextFloat(f.rng) - 0.5) * 3;
    f.vy[i] = mvy + (nextFloat(f.rng) - 0.5) * 2;
    f.vz[i] = mvz + (nextFloat(f.rng) - 0.5) * 3;
    f.phase[i] = nextFloat(f.rng) * TWO_PI;
    f.alarm[i] = 0;
  }
  f.count = target;
}

/** The mean position of the live birds; the box centre when there are none. */
export function centroid(flock: Flock, out: Vec3): Vec3 {
  const n = flock.count;
  if (n <= 0) {
    out.x = 0;
    out.y = LIMITS.centreY;
    out.z = 0;
    return out;
  }
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < n; i++) {
    x += flock.px[i]!;
    y += flock.py[i]!;
    z += flock.pz[i]!;
  }
  out.x = x / n;
  out.y = y / n;
  out.z = z / n;
  return out;
}

export function stepFlock(flock: Flock, params: Params, falcon: Falcon, dt: number): void {
  const f = flock as FlockState;
  const n = f.count;
  if (n <= 0 || !(dt > 0)) return;
  const { px, py, pz, vx, vy, vz, phase, alarm, alarmPrev, nbrIdx, nbrD2, grid, rng } = f;
  f.time += dt;
  f.steps++;
  const t = f.time;

  buildGrid(grid, px, py, pz, n);
  alarmPrev.set(alarm);

  const boundsX = Math.min(LIMITS.outerXMax - LIMITS.outerXMargin, Math.max(20, params.boundsX));
  const outerX = boundsX + LIMITS.outerXMargin;
  // The roost drifts on a Lissajous path, so an undisturbed flock wheels.
  // On a narrow (phone) screen the box is tall and thin: `narrow` is 0 at the default width and
  // grows as the box narrows. The roost then drifts further up and down, pulls from closer in
  // and weighs height less, so the flock follows it across the width and uses the height. At
  // the default width nothing changes.
  const narrow = Math.min(1, Math.max(0, 1 - boundsX / DEFAULT_PARAMS.boundsX));
  const roostFree = ROOST_FREE * Math.min(1, Math.max(0.5, boundsX / 100));
  const roostYW = 2.5 - narrow;
  const rx = boundsX * 0.55 * Math.sin(t * 0.11 + 0.4);
  const ry = LIMITS.centreY + 13 * (1 + narrow) * Math.sin(t * 0.17 + 1.3);
  const rz = 28 * Math.sin(t * 0.07 + 2.1);

  const sepW = SEP_K * params.separation;
  const alignW = ALIGN_K * params.alignment;
  const cohW = COH_K * params.cohesion;
  const fearR = params.fearRadius;
  const fearR2 = fearR * fearR;
  const fx = falcon.x;
  const fy = falcon.y;
  const fz = falcon.z;
  const fSpeed = Math.sqrt(falcon.vx * falcon.vx + falcon.vy * falcon.vy + falcon.vz * falcon.vz);
  const hasLine = fSpeed > 1;
  const ux = hasLine ? falcon.vx / fSpeed : 0;
  const uy = hasLine ? falcon.vy / fSpeed : 0;
  const uz = hasLine ? falcon.vz / fSpeed : 0;
  const decay = Math.exp(-dt / ALARM_TAU);
  const speedEase = Math.min(1, 2 * dt);
  const flipBase = f.steps & 1;

  for (let i = 0; i < n; i++) {
    const x = px[i]!;
    const y = py[i]!;
    const z = pz[i]!;
    let bvx = vx[i]!;
    let bvy = vy[i]!;
    let bvz = vz[i]!;
    const own = alarmPrev[i]!;
    let ax = 0;
    let ay = 0;
    let az = 0;
    let heard = 0;

    const k = nearest(grid, px, py, pz, i, LIMITS.perception, LIMITS.neighbours, LIMITS.maxCandidates, ((i ^ flipBase) & 1) === 1, nbrIdx, nbrD2);
    if (k > 0) {
      let mx = 0;
      let my = 0;
      let mz = 0;
      let mvx = 0;
      let mvy = 0;
      let mvz = 0;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let q = 0; q < k; q++) {
        const j = nbrIdx[q]!;
        const jx = px[j]!;
        const jy = py[j]!;
        const jz = pz[j]!;
        mx += jx;
        my += jy;
        mz += jz;
        mvx += vx[j]!;
        mvy += vy[j]!;
        mvz += vz[j]!;
        const a = alarmPrev[j]!;
        if (a > heard) heard = a;
        const d2 = nbrD2[q]!;
        if (d2 < SEP_R * SEP_R) {
          const d = Math.sqrt(d2) + 1e-3;
          const w = (1 - d / SEP_R) / d;
          sx += (x - jx) * w;
          sy += (y - jy) * w;
          sz += (z - jz) * w;
        }
      }
      const inv = 1 / k;
      const coh = cohW * (1 + own); // alarmed birds hold tighter
      ax += (mx * inv - x) * coh + (mvx * inv - bvx) * alignW + sx * sepW;
      ay += (my * inv - y) * coh + (mvy * inv - bvy) * alignW + sy * sepW;
      az += (mz * inv - z) * coh + (mvz * inv - bvz) * alignW + sz * sepW;
    }

    // Roost: no pull close to it, a soft and limited pull beyond. Height counts for more than
    // width, which keeps the flock wide and shallow.
    let gx = rx - x;
    let gy = (ry - y) * roostYW;
    let gz = (rz - z) * 1.5;
    const gd = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (gd > roostFree) {
      let g = ROOST_K * (gd - roostFree);
      if (g > ROOST_MAX) g = ROOST_MAX;
      g /= gd;
      gx *= g;
      gy *= g;
      gz *= g;
    } else {
      gx = 0;
      gy = 0;
      gz = 0;
    }
    ax += gx;
    ay += gy;
    az += gz;

    // Soft walls, stronger in y.
    if (x > boundsX) ax -= (x - boundsX) * WALL_K;
    else if (x < -boundsX) ax -= (x + boundsX) * WALL_K;
    if (y < SOFT_Y_LOW) ay += (SOFT_Y_LOW - y) * WALL_Y_K;
    else if (y > SOFT_Y_HIGH) ay -= (y - SOFT_Y_HIGH) * WALL_Y_K;
    if (z > SOFT_Z) az -= (z - SOFT_Z) * WALL_K;
    else if (z < -SOFT_Z) az -= (z + SOFT_Z) * WALL_K;
    ay -= bvy * LEVEL_K;

    // A small seeded wander.
    ax += (nextFloat(rng) - 0.5) * 2 * WANDER;
    ay += (nextFloat(rng) - 0.5) * WANDER;
    az += (nextFloat(rng) - 0.5) * 2 * WANDER;

    const a2 = ax * ax + ay * ay + az * az;
    if (a2 > MAX_ACC * MAX_ACC) {
      const sc = MAX_ACC / Math.sqrt(a2);
      ax *= sc;
      ay *= sc;
      az *= sc;
    }

    // Fear: away from the falcon, and away from the line it is flying along. Not clamped with
    // the rest, so nothing the flock wants outweighs it.
    let na = own * decay;
    const spread = heard * ALARM_SPREAD;
    if (spread > na) na = spread;
    const dfx = x - fx;
    const dfy = y - fy;
    const dfz = z - fz;
    const df2 = dfx * dfx + dfy * dfy + dfz * dfz;
    if (df2 < fearR2) {
      na = 1;
      const d = Math.sqrt(df2) + 1e-3;
      const push = FEAR_K * (1 - (d / fearR) * 0.75);
      ax += (dfx / d) * push;
      ay += (dfy / d) * push * 0.6;
      az += (dfz / d) * push;
      if (hasLine) {
        const along = dfx * ux + dfy * uy + dfz * uz;
        const qx = dfx - along * ux;
        const qy = dfy - along * uy;
        const qz = dfz - along * uz;
        const ql = Math.sqrt(qx * qx + qy * qy + qz * qz) + 1e-3;
        const side = push * 0.8;
        ax += (qx / ql) * side;
        ay += (qy / ql) * side * 0.6;
        az += (qz / ql) * side;
      }
    }
    alarm[i] = na;

    bvx += ax * dt;
    bvy += ay * dt;
    bvz += az * dt;

    // Speed eases toward cruise (faster when alarmed) and stays inside the limits.
    const sp = Math.sqrt(bvx * bvx + bvy * bvy + bvz * bvz);
    if (sp > 1e-6) {
      let want = sp + (CRUISE + ALARM_SPEED * na - sp) * speedEase;
      if (want < LIMITS.minSpeed) want = LIMITS.minSpeed;
      else if (want > LIMITS.maxSpeed) want = LIMITS.maxSpeed;
      const sc = want / sp;
      bvx *= sc;
      bvy *= sc;
      bvz *= sc;
    } else {
      bvx = LIMITS.minSpeed;
      bvy = 0;
      bvz = 0;
    }

    let nx = x + bvx * dt;
    let ny = y + bvy * dt;
    let nz = z + bvz * dt;
    // Hard floor above the reeds, then the outer box.
    if (ny < LIMITS.floorY) {
      ny = LIMITS.floorY;
      if (bvy < 0) bvy = -bvy;
    } else if (ny > LIMITS.ceilY) {
      ny = LIMITS.ceilY;
      if (bvy > 0) bvy = -bvy;
    }
    if (nx > outerX) {
      nx = outerX;
      if (bvx > 0) bvx = -bvx;
    } else if (nx < -outerX) {
      nx = -outerX;
      if (bvx < 0) bvx = -bvx;
    }
    if (nz > LIMITS.outerZ) {
      nz = LIMITS.outerZ;
      if (bvz > 0) bvz = -bvz;
    } else if (nz < -LIMITS.outerZ) {
      nz = -LIMITS.outerZ;
      if (bvz < 0) bvz = -bvz;
    }

    px[i] = nx;
    py[i] = ny;
    pz[i] = nz;
    vx[i] = bvx;
    vy[i] = bvy;
    vz[i] = bvz;
    let ph = phase[i]! + dt * TWO_PI * (5 + 3 * na);
    if (ph >= TWO_PI) ph -= TWO_PI;
    phase[i] = ph;
  }
}
