// The camera finds its rigs with its own glob (T11 Rev 4), so that the pointer tools, globbed
// eagerly beside the rigs in src/registry/tools.ts, stay out of the first load. This checks that
// the two lists are the same: one pattern, one set of rigs, in one order.
import { describe, expect, it } from 'vitest';
import { registeredRigs } from '../../src/camera/index';
import { rigs } from '../../src/registry/tools';

describe('the camera rigs', () => {
  it('are the registry rigs, in the same order', () => {
    expect(registeredRigs.map((r) => r.id)).toEqual(rigs.map((r) => r.id));
    expect(registeredRigs.length).toBeGreaterThanOrEqual(2);
  });
});
