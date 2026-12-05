// The massive bodies of a frame as a swarm sees them (plan T33): from the previous and the new
// snapshot to a `SwarmField` in the swarm's units, relative to the anchor at the new snapshot,
// and how far the anchor moved. Float64 throughout; the layer turns the result into Float32
// uniforms only after every subtraction is done.
//
// The one thing to know before changing anything: a body the field leaves out still moves its
// host and the swarm does not feel it, so a body with a strong direct pull must never be dropped:
// holes and bodies are ranked by their pull at the swarm's centre, and the host always comes
// first. With MAX_HOLES holes and twelve other bodies every scene of this build fits whole.
import { type Vec3 } from '../contracts/math';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot } from '../contracts/sim';
import { holeFrame } from '../physics/kerr/field';
import { SWARM_MAX_BODIES, SWARM_MAX_HOLES, type SwarmBody, type SwarmField, type SwarmHole } from './integrate';

/** Where every body was at the last snapshot, by id. Sim units, scene coordinates. */
export type BodyMemory = Map<string, { pos: Vec3; vel: Vec3 }>;

export interface FrameField {
  readonly field: SwarmField;
  /** The anchor's scene position at the new snapshot, and its id (null: no body to follow). */
  readonly anchor: Vec3;
  readonly anchorId: string | null;
  /** How far the anchor moved since the last frame, in L: subtract it from every particle. */
  readonly shift: Vec3;
}

const at = (s: SimSnapshot, i: number, off: number): Vec3 => {
  const k = i * BODY_STRIDE + off;
  return [s.state[k] ?? 0, s.state[k + 1] ?? 0, s.state[k + 2] ?? 0];
};

/**
 * The field of the frame from `before` (the memory of the last snapshot, null on the first
 * frame) to `snapshot`, which lasted `span` sim times, in units of `unit` sim lengths. `host` is
 * the id the anchor follows when it is in the scene, else the heaviest hole; `lastAnchor` is
 * where the anchor was last frame (the particles' origin now). `memory` is updated to the new
 * snapshot.
 */
export function buildFrameField(snapshot: SimSnapshot, span: number, unit: number, host: string, lastAnchor: Vec3 | null, memory: BodyMemory): FrameField {
  const L = unit;
  // The anchor: the host, else the heaviest hole, else where it was.
  let anchorIndex = snapshot.meta.findIndex((m) => m.id === host);
  if (anchorIndex < 0) {
    let best = -1;
    for (let i = 0; i < snapshot.n; i++) {
      if (snapshot.meta[i]!.kind !== 'blackhole') continue;
      if (best < 0 || (snapshot.state[i * BODY_STRIDE + OFF_MASS] ?? 0) > (snapshot.state[best * BODY_STRIDE + OFF_MASS] ?? 0)) best = i;
    }
    anchorIndex = best;
  }
  const anchor: Vec3 = anchorIndex >= 0 ? at(snapshot, anchorIndex, OFF_POS) : (lastAnchor ?? [0, 0, 0]);
  const from = lastAnchor ?? anchor;
  const shift: Vec3 = [(anchor[0] - from[0]) / L, (anchor[1] - from[1]) / L, (anchor[2] - from[2]) / L];

  const ends = (i: number, id: string): { p0: Vec3; v0: Vec3; p1: Vec3; v1: Vec3 } => {
    const pos = at(snapshot, i, OFF_POS);
    const vel = at(snapshot, i, OFF_VEL);
    const old = memory.get(id);
    // A body new this frame came from where its velocity says.
    const pos0: Vec3 = old ? old.pos : [pos[0] - vel[0] * span, pos[1] - vel[1] * span, pos[2] - vel[2] * span];
    const vel0: Vec3 = old ? old.vel : vel;
    return {
      p0: [(pos0[0] - anchor[0]) / L, (pos0[1] - anchor[1]) / L, (pos0[2] - anchor[2]) / L],
      v0: vel0,
      p1: [(pos[0] - anchor[0]) / L, (pos[1] - anchor[1]) / L, (pos[2] - anchor[2]) / L],
      v1: vel,
    };
  };

  // Holes and other bodies alike are ranked by their pull at the anchor (the swarm's centre),
  // and the anchor itself always takes the first slot (Rev 3: ranked by mass alone, four heavy
  // holes far away pushed a host hole out of its own swarm's field).
  const holes: { i: number; pull: number }[] = [];
  const others: { i: number; pull: number }[] = [];
  for (let i = 0; i < snapshot.n; i++) {
    const m = snapshot.meta[i]!;
    const mass = snapshot.state[i * BODY_STRIDE + OFF_MASS] ?? 0;
    if (m.kind === 'probe' || m.ghost || !(mass > 0)) continue;
    const p = at(snapshot, i, OFF_POS);
    const d = Math.hypot(p[0] - anchor[0], p[1] - anchor[1], p[2] - anchor[2]);
    const pull = i === anchorIndex ? Infinity : mass / Math.max(d * d, 1e-300);
    (m.kind === 'blackhole' ? holes : others).push({ i, pull });
  }
  holes.sort((a, b) => b.pull - a.pull || a.i - b.i);
  others.sort((a, b) => b.pull - a.pull || a.i - b.i);

  const fieldHoles: SwarmHole[] = holes.slice(0, SWARM_MAX_HOLES).map(({ i }) => {
    const f = holeFrame({ mass: snapshot.state[i * BODY_STRIDE + OFF_MASS]!, chi: at(snapshot, i, OFF_CHI), pos: [0, 0, 0], vel: [0, 0, 0] });
    return { ...ends(i, snapshot.meta[i]!.id), mass: f.hole.mass / L, a: f.hole.a / L, rot: f.rot };
  });
  const fieldBodies: SwarmBody[] = others.slice(0, SWARM_MAX_BODIES).map(({ i }) => ({
    ...ends(i, snapshot.meta[i]!.id),
    mass: snapshot.state[i * BODY_STRIDE + OFF_MASS]! / L,
    radius: (snapshot.state[i * BODY_STRIDE + OFF_RADIUS] ?? 0) / L,
  }));

  memory.clear();
  for (let i = 0; i < snapshot.n; i++) memory.set(snapshot.meta[i]!.id, { pos: at(snapshot, i, OFF_POS), vel: at(snapshot, i, OFF_VEL) });
  return { field: { span: span / L, holes: fieldHoles, bodies: fieldBodies }, anchor, anchorId: anchorIndex >= 0 ? snapshot.meta[anchorIndex]!.id : null, shift };
}
