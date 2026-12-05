// Which heavy body sits in which uniform slot (plan T22 Rev 2, review finding 5). A particle that
// dies in a hole is written with the hole's slot number, and the death is read back a few substeps
// later. A slot whose body left the set must therefore not be given to another body until a
// readback started after the change has been counted, and until then the deaths in it belong to
// the body that left.
import { describe, expect, it } from 'vitest';
import { createSlotTable } from '../../src/sph/slots';

describe('the slot table', () => {
  it('keeps ids in the slots they have and fills free ones', () => {
    const t = createSlotTable<string>(3);
    t.assign(['a', 'b'], (id) => id);
    expect(t.ids).toEqual(['a', 'b', null]);
    t.assign(['b', 'c', 'a'], (id) => id);
    expect(t.ids).toEqual(['a', 'b', 'c']);
  });

  it('does not give a vacated slot to another body before a later readback has been counted', () => {
    const t = createSlotTable<string>(1);
    t.assign(['A'], (id) => `hole ${id}`);
    // A readback is started; A swallows a particle (slot 0) in a substep; then A leaves the set.
    const early = t.requested();
    t.assign([], (id) => id);
    expect(t.ids).toEqual([null]);
    // B wants a slot: before Rev 2 it took slot 0 and was credited with A's swallowed gas.
    t.assign(['B'], (id) => `hole ${id}`);
    expect(t.ids).toEqual([null]);
    // Deaths read back now are A's.
    expect(t.attribution()[0]).toBe('hole A');
    // A readback requested before the change does not free it; one requested after does, once counted.
    t.counted(early);
    t.assign(['B'], (id) => `hole ${id}`);
    expect(t.ids).toEqual([null]);
    const late = t.requested();
    t.counted(late);
    t.assign(['B'], (id) => `hole ${id}`);
    expect(t.ids).toEqual(['B']);
    expect(t.attribution()[0]).toBe('hole B');
  });

  it('uses another free slot at once when there is one', () => {
    const t = createSlotTable<string>(2);
    t.assign(['A'], (id) => id);
    t.assign([], (id) => id);
    t.assign(['B'], (id) => id);
    expect(t.ids).toEqual([null, 'B']);
    expect(t.attribution()).toEqual(['A', 'B']);
  });

  it('forgets everything on reset', () => {
    const t = createSlotTable<string>(2);
    t.assign(['A'], (id) => id);
    t.assign([], (id) => id);
    t.reset();
    t.assign(['B'], (id) => id);
    expect(t.ids).toEqual(['B', null]);
  });
});
