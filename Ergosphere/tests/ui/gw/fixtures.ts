// Fake snapshots and payloads for the wave panel's tests (plan T27). Not named *.test.ts, so
// importing it registers no tests twice.
import { GW_STRIDE } from '../../../src/contracts/gw';
import { type Vec3 } from '../../../src/contracts/math';
import { type BodyKind } from '../../../src/contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { type GwExtra } from '../../../src/sim/systems/gw/wire';
import { type MergerExtra, type MergerSummary } from '../../../src/sim/systems/merger/wire';

export interface FakeBody {
  readonly id: string;
  readonly kind?: BodyKind;
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

export function fakeSnapshot(bodies: readonly FakeBody[], t = 0, extras: Record<string, unknown> = {}): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = [];
  bodies.forEach((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel, k + OFF_VEL);
    state[k + OFF_MASS] = b.mass;
    meta.push({ id: b.id, kind: b.kind ?? 'blackhole', name: b.id.toUpperCase(), color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false });
  });
  return { t, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras };
}

/** Two bodies on a circular orbit about their centre of mass at the origin, in the x-y plane, anticlockwise seen from +z. */
export function circularPair(m1: number, m2: number, a: number, kind: BodyKind = 'blackhole'): FakeBody[] {
  const M = m1 + m2;
  const v = Math.sqrt(M / a);
  return [
    { id: 'primary', kind, mass: m1, pos: [(m2 / M) * a, 0, 0], vel: [0, (m2 / M) * v, 0] },
    { id: 'secondary', kind, mass: m2, pos: [-(m1 / M) * a, 0, 0], vel: [0, -(m1 / M) * v, 0] },
  ];
}

export function fakeGw(waveOmega: number, power: number, count = 8): GwExtra {
  return { dt: 1, t0: 0, count, q2: new Float32Array(count * GW_STRIDE), origin: [0, 0, 0], epoch: 1, appended: count, capacity: 4096, power, waveOmega };
}

export function fakeSummary(): MergerSummary {
  return {
    ids: ['primary', 'secondary'],
    remnantId: 'primary',
    masses: [35.6, 30.6],
    remnant: { mass: 63.04, chi: [0, 0, 0.6832], kick: [0, 1e-4, 0], radiated: 3.16, outsideCalibration: false, modelled: true },
    spin: 0.6832,
    kickSpeed: 1e-3,
    peakLuminosity: 9.15e-5,
    ringdownOmega: 0.5293 / 63.04,
    ringdownTau: 12.21 * 63.04,
    tHandOver: 100,
    tPeak: 900,
    cause: 'speed',
    energyMatched: true,
    rateMatched: true,
  };
}

export function fakeMerger(over: Partial<MergerExtra> = {}): MergerExtra {
  return { active: [], last: null, books: { radiatedMass: 0, radiatedMomentum: [0, 0, 0] }, jump: null, ...over };
}
