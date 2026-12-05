// Rev 9 (visitor QA): "Build your own" opens the editor on its hole, and the time bar's words for
// the store's warp advice (plan T13 Rev 6).
import { describe, expect, it } from 'vitest';
import { adviceText, factorText } from '../../src/app/timeText';
import { holeToEdit, isBuildScenario } from '../../src/app/guides';
import { type Body } from '../../src/contracts/scene';

const hole = (id: string, mass: number): Body => ({ id, kind: 'blackhole', name: id, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null });
const star = (id: string): Body => ({ id, kind: 'star', name: id, mass: 1, pos: [1e6, 0, 0], vel: [0, 0, 0], radius: 2e5, teff: 5772, polytrope: 3 } as unknown as Body);

describe('building your own', () => {
  it('knows the scenarios of the build group', () => {
    const index = [{ id: 'build-your-own', group: 'build' }, { id: 'known-m87', group: 'known' }];
    expect(isBuildScenario(index, 'build-your-own')).toBe(true);
    expect(isBuildScenario(index, 'known-m87')).toBe(false);
    expect(isBuildScenario(index, 'missing')).toBe(false);
  });

  it('selects the focused hole, else the heaviest, else nothing', () => {
    expect(holeToEdit({ bodies: [hole('a', 10), hole('b', 20)], focus: 'a' })).toBe('a');
    expect(holeToEdit({ bodies: [star('s'), hole('a', 10), hole('b', 20)], focus: 's' })).toBe('b');
    expect(holeToEdit({ bodies: [star('s')], focus: 's' })).toBeNull();
  });
});

describe('the warp advice in words', () => {
  it('says what was done after a throw, and how long the wait is now', () => {
    const text = adviceText({ reason: { kind: 'throw', waitS: 2, name: 'Sun-like star (G)' }, warp: 0.1, previous: 1e-3, applied: true });
    expect(text).toBe('Time sped up to 1 second = 100 milliseconds, so Sun-like star (G) comes closest in about 20 seconds instead of 33 minutes.');
  });

  it('asks before slowing time, or while a mission is up', () => {
    expect(adviceText({ reason: { kind: 'throw', waitS: 3600, name: 'Earth' }, warp: 200, previous: 1e4, applied: false })).toBe('Earth comes closest in 360 milliseconds. Slow time to 1 second = 3.3 minutes to watch it?');
    expect(adviceText({ reason: { kind: 'throw', waitS: 2, name: 'Star' }, warp: 0.1, previous: 1e-3, applied: false })).toMatch(/^At this speed Star comes closest in about 33 minutes\. Speed time up to 1 second = 100 milliseconds\?$/);
  });

  it("says why the clock follows a hole's mass", () => {
    expect(adviceText({ reason: { kind: 'mass', factor: 4e5, name: 'Black hole' }, warp: 400, previous: 1e-3, applied: true }))
      .toBe('Black hole is now heavier, so time near it runs about 400,000 times slower. The clock was sped up to match: 1 second = 6.7 minutes.');
    expect(adviceText({ reason: { kind: 'mass', factor: 1e-3, name: 'Black hole' }, warp: 1, previous: 1e3, applied: false }))
      .toBe('Black hole is now lighter, so time near it runs about 1,000 times faster. Slow the clock to match, real time?');
  });

  it('puts large factors in words', () => {
    expect(factorText(40)).toBe('40');
    expect(factorText(4.2e7)).toBe('42 million');
    expect(factorText(3e9)).toBe('3 billion');
    expect(factorText(1e18)).toBe('about 10 to the 18');
  });
});
