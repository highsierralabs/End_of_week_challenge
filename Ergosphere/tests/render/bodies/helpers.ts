// Small builders shared by the tests of plan T16: a snapshot from a list of bodies and a camera
// in flat space from a position and two directions.
import { type Vec3, type Vec4 } from '../../../src/contracts/math';
import { type DiskSpec } from '../../../src/contracts/physics';
import { type CameraState, type RenderFrame } from '../../../src/contracts/render';
import { type BodyKind } from '../../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';

export interface TestBody {
  readonly id: string;
  readonly kind: BodyKind;
  readonly pos: Vec3;
  readonly vel?: Vec3;
  readonly mass?: number;
  readonly radius?: number;
  readonly chi?: Vec3;
  readonly temperature?: number;
  readonly color?: string;
  readonly ghost?: boolean;
  readonly disk?: DiskSpec;
}

export function makeSnapshot(bodies: readonly TestBody[], t = 0, rev = 1, extras: Record<string, unknown> = {}): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = bodies.map((b, i) => {
    const k = i * BODY_STRIDE;
    for (let c = 0; c < 3; c++) {
      state[k + OFF_POS + c] = b.pos[c]!;
      state[k + OFF_VEL + c] = b.vel?.[c] ?? 0;
      state[k + OFF_CHI + c] = b.chi?.[c] ?? 0;
    }
    state[k + OFF_MASS] = b.mass ?? 0;
    state[k + OFF_RADIUS] = b.radius ?? 0;
    return {
      id: b.id,
      kind: b.kind,
      name: b.id,
      color: b.color ?? null,
      disk: b.disk ?? null,
      temperature: b.temperature ?? null,
      polytrope: b.kind === 'star' ? 3 : null,
      type: null,
      piloted: false,
      ghost: b.ghost ?? false,
    };
  });
  return { t, rev, n: bodies.length, state, meta, events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras };
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A camera at rest in flat space: `forward` and `up` must be perpendicular unit vectors; right is forward x up. */
export function makeCamera(pos: Vec3, forward: Vec3 = [0, 0, -1], up: Vec3 = [0, 1, 0], fovY = 0.8): CameraState {
  const right = cross(forward, up);
  return {
    pos,
    u: [1, 0, 0, 0],
    tetrad: [
      [1, 0, 0, 0],
      [0, right[0], right[1], right[2]],
      [0, up[0], up[1], up[2]],
      [0, forward[0], forward[1], forward[2]],
    ],
    fovY,
    rig: 'test',
    moving: false,
  };
}

/** A camera in flat space moving at speed `beta` along its forward direction -z: `makeCamera`'s frame boosted. */
export function movingCamera(pos: Vec3, beta: number): CameraState {
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const rest = makeCamera(pos);
  const e0: Vec4 = [gamma, 0, 0, -gamma * beta];
  const e3: Vec4 = [gamma * beta, 0, 0, -gamma];
  return { ...rest, u: e0, tetrad: [e0, rest.tetrad[1], rest.tetrad[2], e3] };
}

export const frameAt =(origin: Vec3 = [0, 0, 0], unit = 1): RenderFrame => ({ origin, unit, holeId: null });
