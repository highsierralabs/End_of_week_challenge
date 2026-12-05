// A frame's field from two snapshots (plan T33): anchor, shift, the bodies' two ends.
import { describe, expect, it } from 'vitest';
import { type Body } from '../../src/contracts/scene';
import { snapshotOf } from '../../src/sph/snapshot';
import { buildFrameField, type BodyMemory } from '../../src/swarm/field';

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
});
