// Which bodies the fluid leaves out of the field because the gas holds their mass (plan T22,
// Rev 5, review finding 6): a star whose core survived a partial disruption is a point again and
// must pull on the debris it left and take what falls on it.
import { describe, expect, it } from 'vitest';
import { gasBodyIds } from '../../src/sph/external';

describe('the bodies the gas stands for', () => {
  it('are the bodies of live pools and of bodies waiting to be seeded', () => {
    expect([...gasBodyIds([{ bodyId: 'a', condensed: false }], ['b'])].sort()).toEqual(['a', 'b']);
  });
  it('leave out a star whose core was made a star again: the debris pool no longer holds its mass', () => {
    expect(gasBodyIds([{ bodyId: 'star', condensed: true }], []).has('star')).toBe(false);
  });
  it('keep a star that is gas again in a new pool while its old debris pool still lives', () => {
    expect(gasBodyIds([{ bodyId: 'star', condensed: true }, { bodyId: 'star', condensed: false }], []).has('star')).toBe(true);
  });
});
