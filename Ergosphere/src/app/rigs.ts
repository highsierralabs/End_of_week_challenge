// Which camera rigs the shell offers, and which one the V key moves on to (plan T14 Rev 2).
// Pure: no DOM, no signals.
//
// The one thing to know before changing anything: the ship's rig (plan T19) is the view from the
// piloted probe and has nothing of its own to show without one. (Before T19's fix of
// 2026-12-04 it fell back to a fixed point near the origin, inside the horizon of most scenes,
// and gave an all-black picture; it now keeps the pose it was handed.) So the shell offers it
// only while a piloted probe exists, and V passes over it otherwise. The shell takes V and I
// from the camera (`shortcuts: false`) to make that choice.
import { type Body } from '../contracts/scene';
import { type SimSnapshot } from '../contracts/sim';
import { SHIP_RIG_ID } from '../ship/pilot';

/** True when the snapshot holds the probe the visitor flies. */
export function shipInSnapshot(snapshot: Pick<SimSnapshot, 'meta'> | null): boolean {
  return snapshot !== null && snapshot.meta.some((m) => m.piloted);
}

/** True when the scene holds the probe the visitor flies. */
export function shipInScene(bodies: readonly Body[]): boolean {
  return bodies.some((b) => b.kind === 'probe' && b.piloted);
}

/** Whether a rig can draw something now: every rig but the ship's always can. */
export function rigOffered(id: string, shipAboard: boolean): boolean {
  return id !== SHIP_RIG_ID || shipAboard;
}

/**
 * The rig after `current` in `ids` (the camera's order), passing over rigs not offered, round
 * to the start. Null when no other rig is offered.
 */
export function nextRig(ids: readonly string[], current: string, shipAboard: boolean): string | null {
  const at = ids.indexOf(current);
  for (let step = 1; step < ids.length + 1; step++) {
    const id = ids[(Math.max(at, 0) + step) % ids.length]!;
    if (id !== current && rigOffered(id, shipAboard)) return id;
  }
  return null;
}
