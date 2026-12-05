// The buzz at events (plan T31): which events are felt, the spacing between buzzes, and the
// browsers that cannot or may not vibrate yet.
import { describe, expect, it } from 'vitest';
import { type SimEvent } from '../../../src/contracts/sim';
import { HAPTICS, HAPTIC_GAP_MS, createBuzzer, hapticFor, type VibrateHost } from '../../../src/ui/touch/haptics';

const capture: SimEvent = { type: 'capture', t: 1, bodyId: 'p', holeId: 'h', mass: 1 };
const peak: SimEvent = { type: 'merger-peak', t: 2, ids: ['a', 'b'] };
const escape: SimEvent = { type: 'escape', t: 3, bodyId: 'p' };

const fake = (active = true): VibrateHost & { calls: number[][] } => {
  const calls: number[][] = [];
  return { calls, userActivation: { hasBeenActive: active }, vibrate: (p) => { calls.push(Array.isArray(p) ? p : [p]); return true; } };
};

describe('hapticFor', () => {
  it('buzzes for a capture, a merger peak and a lost ship, and nothing else', () => {
    expect(hapticFor(capture)).toBe(HAPTICS.capture);
    expect(hapticFor(peak)).toBe(HAPTICS['merger-peak']);
    expect(hapticFor({ type: 'probe-lost', t: 0, bodyId: 's' })).toBe(HAPTICS['probe-lost']);
    expect(hapticFor(escape)).toBeNull();
  });
});

describe('createBuzzer', () => {
  it('spaces lesser buzzes but always lets a merger peak through', () => {
    let t = 0;
    const host = fake();
    const buzz = createBuzzer(host, () => t);
    expect(buzz(capture)).toBe(true);
    t = HAPTIC_GAP_MS / 2;
    expect(buzz(capture)).toBe(false);
    expect(buzz(peak)).toBe(true);
    t += HAPTIC_GAP_MS + 1;
    expect(buzz(capture)).toBe(true);
    expect(host.calls).toEqual([[...HAPTICS.capture], [...HAPTICS['merger-peak']], [...HAPTICS.capture]]);
  });

  it('stays quiet before the visitor has touched the page, without vibrate, and when vibrate throws', () => {
    const idle = fake(false);
    expect(createBuzzer(idle, () => 0)(capture)).toBe(false);
    expect(idle.calls).toHaveLength(0);
    expect(createBuzzer({}, () => 0)(capture)).toBe(false);
    expect(createBuzzer(null, () => 0)(capture)).toBe(false);
    expect(createBuzzer({ vibrate: () => { throw new Error('no'); } }, () => 0)(capture)).toBe(false);
  });
});
