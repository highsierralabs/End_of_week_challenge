// When the fainter stars are fetched (T05 Rev 4): `loadSky` waits for `faintAfter`, or by default
// for `afterTwoFrames()`, so their 110 kB do not compete with the first picture. This checks the
// default wait: two animation frames, not one, and none at all where there are no frames (Node).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterTwoFrames } from '../../../src/render/sky/index';

describe('afterTwoFrames', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves at once where there are no animation frames', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    await expect(afterTwoFrames()).resolves.toBeUndefined();
  });

  it('waits for the second animation frame', async () => {
    const queue: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => queue.push(fn));
    let done = false;
    const wait = afterTwoFrames().then(() => { done = true; });
    const frame = async (): Promise<void> => {
      const fns = queue.splice(0);
      for (const fn of fns) fn();
      await Promise.resolve();
    };
    await frame();
    expect(done).toBe(false);
    await frame();
    await wait;
    expect(done).toBe(true);
  });
});
