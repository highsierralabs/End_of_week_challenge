// Synthetic snapshots for the goal and engine tests of plan T30: bodies placed by hand, events
// and extras given, nothing integrated. Not a test file itself.
import { type Vec3 } from '../../src/contracts/math';
import { type BodyKind } from '../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_VEL, type BodyMeta, type SimEvent, type SimSnapshot } from '../../src/contracts/sim';
import { type Frame } from '../../src/missions/types';
import { plainFormat } from './replay';

export interface FakeBody {
  readonly id: string;
  readonly kind?: BodyKind;
  readonly mass?: number;
  readonly pos: Vec3;
  readonly vel?: Vec3;
  readonly chi?: Vec3;
}

export function snap(t: number, bodies: readonly FakeBody[], events: readonly SimEvent[] = [], extras: Record<string, unknown> = {}): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = bodies.map((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel ?? [0, 0, 0], k + OFF_VEL);
    state[k + OFF_MASS] = b.mass ?? 0;
    state.set(b.chi ?? [0, 0, 0], k + OFF_CHI);
    return { id: b.id, kind: b.kind ?? 'planet', name: b.id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false };
  });
  return { t, rev: 1, n: bodies.length, state, meta, events, warpAchieved: 0, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras };
}

export const frame = (s: SimSnapshot): Frame => ({ snapshot: s, events: s.events, format: plainFormat });

/**
 * A Kepler ellipse round a mass `M` at the origin (G = 1): semi-major axis `a`, eccentricity `e`,
 * its closest point turned by `turn(orbit)` radians from +x, starting at the farthest point.
 * Returns position and velocity at time `t`, by Kepler's equation solved with Newton's method.
 */
export function ellipse(M: number, a: number, e: number, t: number, turn: (orbits: number) => number = () => 0): { pos: Vec3; vel: Vec3 } {
  const n = Math.sqrt(M / (a * a * a));
  const mean = Math.PI + n * t;
  let E = mean;
  for (let k = 0; k < 50; k++) E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e);
  const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const dE = n / (1 - e * Math.cos(E));
  const vx = -a * Math.sin(E) * dE;
  const vy = a * Math.sqrt(1 - e * e) * Math.cos(E) * dE;
  const w = turn(mean / (2 * Math.PI));
  const c = Math.cos(w);
  const s = Math.sin(w);
  return { pos: [c * x - s * y, s * x + c * y, 0], vel: [c * vx - s * vy, s * vx + c * vy, 0] };
}
