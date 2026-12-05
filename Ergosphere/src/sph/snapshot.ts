// A snapshot made by hand from a list of bodies, for the fluid's self-test, its dev page and its
// tests (plan T22): the fluid reads heavy bodies only from a `SimSnapshot`, and those callers
// have no worker to make one.
//
// The one thing to know before changing anything: this is not how the app gets snapshots (the
// worker makes them, src/sim/core) and it fills in only what the fluid reads: the state array,
// the body list and the time. Everything else is empty.
import { type Body } from '../contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, OFF_VEL, type BodyMeta, type SimEvent, type SimSnapshot } from '../contracts/sim';

/** The snapshot of `bodies` at simulation time `t`, with the given events. */
export function snapshotOf(t: number, bodies: readonly Body[], events: readonly SimEvent[] = [], ghosts: ReadonlySet<string> = new Set()): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = [];
  bodies.forEach((body, i) => {
    const k = i * BODY_STRIDE;
    state.set(body.pos, k + OFF_POS);
    state.set(body.vel, k + OFF_VEL);
    state[k + OFF_MASS] = body.mass;
    if (body.kind === 'blackhole') state.set(body.chi, k + OFF_CHI);
    state[k + OFF_RADIUS] = 'radius' in body ? body.radius : 0;
    state[k + OFF_TAU] = body.kind === 'probe' ? body.tau : 0;
    meta.push({
      id: body.id,
      kind: body.kind,
      name: body.name,
      color: body.color ?? null,
      disk: body.kind === 'blackhole' ? body.disk : null,
      temperature: body.kind === 'star' ? body.teff : body.kind === 'cloud' ? body.temperature : null,
      polytrope: body.kind === 'star' ? body.polytrope : null,
      type: body.kind === 'star' ? (body.type ?? null) : null,
      piloted: body.kind === 'probe' && body.piloted,
      ghost: ghosts.has(body.id),
    });
  });
  return {
    t, rev: 0, n: bodies.length, state, meta, events, warpAchieved: 0, limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {},
  };
}
