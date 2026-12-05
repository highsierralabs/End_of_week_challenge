// A frame's field from two snapshots (plan T33): anchor, shift, the bodies' two ends.
import { describe, expect, it } from 'vitest';
import { type Body } from '../../src/contracts/scene';
import { snapshotOf } from '../../src/sph/snapshot';
import { buildFrameField, type BodyMemory } from '../../src/swarm/field';
import { swarmAdvance } from '../../src/swarm/integrate';

const star = (id: string, x: number, vx: number): Body => ({ kind: 'star', id, name: id, mass: 1, pos: [x, 0, 0], vel: [vx, 0, 0], radius: 1, teff: 5772, polytrope: 3 });
const hole = (id: string, x: number, mass: number): Body => ({ kind: 'blackhole', id, name: id, mass, pos: [x, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.5], disk: null });

describe('buildFrameField', () => {
  it('follows the host, shifts by its motion, and gives each body its two ends relative to the new anchor', () => {
    const memory: BodyMemory = new Map();
    const unit = 10;
    const first = buildFrameField(snapshotOf(0, [star('sun', 100, 1), hole('h', 500, 3)]), 0, unit, 'sun', null, memory);
    expect(first.anchor).toEqual([100, 0, 0]);
    expect(first.shift).toEqual([0, 0, 0]);
    const next = buildFrameField(snapshotOf(20, [star('sun', 120, 1), hole('h', 500, 3)]), 20, unit, 'sun', first.anchor, memory);
    expect(next.anchorId).toBe('sun');
    expect(next.shift).toEqual([2, 0, 0]);
    expect(next.field.span).toBe(2);
    expect(next.field.bodies[0]!.p0).toEqual([-2, 0, 0]);
    expect(next.field.bodies[0]!.p1).toEqual([0, 0, 0]);
    expect(next.field.holes[0]!.p1).toEqual([38, 0, 0]);
    expect(next.field.holes[0]!.mass).toBeCloseTo(0.3, 12);
    expect(next.field.holes[0]!.a).toBeCloseTo(0.15, 12);
  });
  it('falls back to the heaviest hole when the host is gone', () => {
    const memory: BodyMemory = new Map();
    const f = buildFrameField(snapshotOf(0, [hole('a', 5, 2), hole('b', 9, 7)]), 0, 1, 'sun', [1, 0, 0], memory);
    expect(f.anchorId).toBe('b');
    expect(f.shift).toEqual([8, 0, 0]);
  });
  it('keeps a host hole in the field however many heavier holes are far away (Rev 3)', () => {
    // The review's case: a unit host at the origin and four holes of 100 at 1e6 to 4e6. Ranked by
    // mass alone the four 100s filled the slots and a particle 1.9 M from the host, inside its
    // 2 M horizon, lived on.
    const memory: BodyMemory = new Map();
    const scene = [hole('host', 0, 1), hole('far1', 1e6, 100), hole('far2', 2e6, 100), hole('far3', 3e6, 100), hole('far4', 4e6, 100)];
    const f = buildFrameField(snapshotOf(0, scene), 1, 1, 'host', null, memory);
    expect(f.anchorId).toBe('host');
    expect(f.field.holes.length).toBe(4);
    expect(f.field.holes[0]!.p1).toEqual([0, 0, 0]);
    expect(f.field.holes[0]!.mass).toBe(1);
    // The nearest of the far holes pulls hardest at the swarm and keeps its slot; the farthest goes.
    expect(f.field.holes.map((h) => h.p1[0])).toEqual([0, 1e6, 2e6, 3e6]);
    const p = { x: [1.9, 0, 0], v: [0, 0, 0], lag: 0, alive: true };
    swarmAdvance(f.field, p, 8);
    expect(p.alive).toBe(false);
  });
  it('ranks the holes other than the host by their pull at the swarm, not by mass', () => {
    const memory: BodyMemory = new Map();
    // A star host; a hole of 50 far away pulls less at the swarm than a hole of 2 nearby.
    const scene = [star('sun', 0, 0), hole('h1', 1e7, 50), hole('h2', 1e3, 2), hole('h3', 2e7, 60), hole('h4', 3e7, 70), hole('h5', 4e7, 80)];
    const f = buildFrameField(snapshotOf(0, scene), 1, 1, 'sun', null, memory);
    expect(f.field.holes[0]!.p1[0]).toBe(1e3);
    expect(f.field.holes.length).toBe(4);
    expect(f.field.holes.map((h) => h.p1[0])).not.toContain(4e7);
  });
});
