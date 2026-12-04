// Snapshots and input frames for the camera's tests, built by hand: no worker runs here.
import { type InputFrame } from '../../src/contracts/camera';
import { type Vec3, ZERO3 } from '../../src/contracts/math';
import { type DiskSpec } from '../../src/contracts/physics';
import { type BodyKind } from '../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot } from '../../src/contracts/sim';
import { idleInput } from '../../src/camera/gestures';

export interface TestBody {
  readonly id: string;
  readonly kind: BodyKind;
  readonly mass: number;
  readonly pos: Vec3;
  readonly chi?: Vec3;
  readonly radius?: number;
  readonly disk?: DiskSpec | null;
  readonly ghost?: boolean;
}

export function snap(bodies: readonly TestBody[], t = 0): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  bodies.forEach((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(ZERO3, k + OFF_VEL);
    state[k + OFF_MASS] = b.mass;
    state.set(b.chi ?? ZERO3, k + OFF_CHI);
    state[k + OFF_RADIUS] = b.radius ?? 0;
  });
  return {
    t, rev: 1, n: bodies.length, state,
    meta: bodies.map((b) => ({ id: b.id, kind: b.kind, name: b.id, color: null, disk: b.disk ?? null, temperature: null, polytrope: null, type: null, piloted: false, ghost: b.ghost ?? false })),
    events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: ZERO3, angMom: ZERO3, steps: 0, dt: 0 }, extras: {},
  };
}

/** An input frame with the given fields changed; keys as a list of codes. */
export function input(changes: Partial<Omit<InputFrame, 'keys'>> & { readonly keys?: readonly string[] } = {}): InputFrame {
  const { keys, ...rest } = changes;
  return { ...idleInput(1000, 500), ...rest, keys: new Set(keys ?? []) };
}

export const hole = (id: string, mass: number, pos: Vec3 = ZERO3, chi: Vec3 = ZERO3): TestBody => ({ id, kind: 'blackhole', mass, pos, chi });
export const planet = (id: string, radius: number, pos: Vec3, mass = 1e-6): TestBody => ({ id, kind: 'planet', mass, pos, radius });

export const length = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
export const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
