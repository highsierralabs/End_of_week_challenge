// The swarm's "preparing" caption (plan T14 Rev 10): shown when the flag rises, cleared when it
// falls, but never before it has been up long enough to read.
import { describe, expect, it } from 'vitest';
import { SWARM_CAPTION_MIN_MS, SWARM_PREPARING_TEXT, preparingCaption } from '../../src/app/preparing';

describe('the preparing caption', () => {
  it('says nothing while nothing prepares', () => {
    const c = preparingCaption();
    for (let t = 0; t < 5000; t += 16) expect(c.update(false, t)).toBeNull();
  });

  it('shows once when the flag rises and clears once it has fallen and the least time has passed', () => {
    const c = preparingCaption(1500);
    expect(c.update(true, 100)).toBe('show');
    expect(c.update(true, 116)).toBeNull();
    // The stall of T33 Rev 4 is about 0.4 s: the flag falls before the caption could be read.
    expect(c.update(false, 500)).toBeNull();
    expect(c.update(false, 1599)).toBeNull();
    expect(c.update(false, 1600)).toBe('clear');
    expect(c.update(false, 1616)).toBeNull();
  });

  it('stays up as long as the flag does, and shows again for the next scene', () => {
    const c = preparingCaption(1500);
    expect(c.update(true, 0)).toBe('show');
    expect(c.update(true, 4000)).toBeNull();
    expect(c.update(false, 4016)).toBe('clear');
    expect(c.update(true, 9000)).toBe('show');
  });

  it('has the words and the default the shell uses', () => {
    expect(SWARM_PREPARING_TEXT).toBe('Preparing the particles...');
    expect(SWARM_CAPTION_MIN_MS).toBeGreaterThan(1000);
    const c = preparingCaption();
    expect(c.update(true, 0)).toBe('show');
    expect(c.update(false, SWARM_CAPTION_MIN_MS)).toBe('clear');
  });
});
