// Faults of the third visitor-QA pass and the fourth independent review that are in the game's own
// code: the judge's words, a target that only touches another body, and exact cuts of square boxes.
import { describe, expect, it } from 'vitest';
import type { Body } from '../../src/contracts';
import { buildChallenge, challengeLevel, judgeChallenge } from '../../src/challenge';
import { effectivePart } from '../../src/game/effective';
import { judge, judgeLab, whereFrom } from '../../src/game/judge';
import { SITES as REAL } from '../../src/sites';
import { level } from './fixtures';

const cube = (id: string, center: [number, number, number], size = 4, material: Body['material'] = 'air', label?: string): Body =>
  ({ id, material, shape: { kind: 'box', center, size: [size, size, size] }, ...(label ? { label } : {}) });
const sphere = (center: [number, number, number], sign: 'void' | 'dense' = 'void', radiusM = 2) => ({ kind: 'sphere' as const, center, radiusM, sign });

describe('where the target lies, in words', () => {
  it('puts "of" after the compass words once, and leaves "lower" and "higher" alone', () => {
    expect(whereFrom([0, 0, 0], [0, -9, 20])).toBe('about 20 m south of your marker and 9 m lower');
    expect(whereFrom([0, 0, 0], [12, 0, -11])).toBe('about 12 m east and 11 m north of your marker');
    expect(whereFrom([0, 0, 0], [0, 9, 0])).toBe('about 9 m higher');
    expect(whereFrom([0, 0, 0], [6, 4, 0])).toBe('about 6 m east of your marker and 4 m higher');
    expect(whereFrom([0, 0, 0], [0.2, 0.3, 0.1])).toBe('very close by');
    expect(whereFrom([0, 0, 0], [0, 6, -20], 'it')).toBe('about 20 m north of it and 6 m higher');
  });

  it('is read in the result as "of it", never "south and lower of it"', () => {
    const l = level({ secrets: [cube('room', [4, 9, -3])], answer: { kind: 'locate', targetId: 'room', sign: 'void', toleranceM: 1.5, preciseM: 1.5 } });
    const r = judge({ level: l, claim: sphere([4, 9 + 9, -3 - 20]), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(r.message).toMatch(/south of it and 9 m lower/);
    expect(r.message).not.toMatch(/lower of it/);
  });
});

describe('a marker on another hidden thing', () => {
  const l = level({
    secrets: [cube('door', [4, 9, -3], 4, 'granite'), cube('pocket', [-6, 9, 5], 3, 'air', 'air pocket')],
    answer: { kind: 'locate', targetId: 'door', sign: 'dense', toleranceM: 1.5, preciseM: 1.5 },
  });

  it('says it is a different hidden thing, by name, and where the one that was wanted is', () => {
    const r = judge({ level: l, claim: sphere([-6, 9, 5], 'void'), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(r.correct).toBe(false);
    expect(r.message).toContain('That is a different hidden thing (the air pocket), not the one you were after.');
    expect(r.message).toMatch(/The one you were after is \d+ m from your marker, about/);
    expect(r.distanceM).toBeGreaterThan(10);
  });

  it('does not use a label that already has its article, and does without a label', () => {
    const named = level({ ...l, secrets: [l.secrets[0]!, cube('pocket', [-6, 9, 5], 3, 'air', 'the old well')] });
    expect(judge({ level: named, claim: sphere([-6, 9, 5], 'void'), detectorDays: 3, claimSigma: null, ceiling: 3 }).message).toContain('(the old well)');
    const bare = level({ ...l, secrets: [l.secrets[0]!, cube('pocket', [-6, 9, 5], 3, 'air')] });
    expect(judge({ level: bare, claim: sphere([-6, 9, 5], 'void'), detectorDays: 3, claimSigma: null, ceiling: 3 }).message)
      .toContain('That is a different hidden thing, not the one you were after.');
  });

  it('keeps the ordinary miss when the marker is on nothing, or on another thing of the other kind', () => {
    const far = judge({ level: l, claim: sphere([8, 14, 8], 'dense'), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(far.message).not.toContain('different hidden thing');
    const wrongKind = judge({ level: l, claim: sphere([-6, 9, 5], 'dense'), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(wrongKind.message).not.toContain('different hidden thing');
  });

  it('is said for a challenge too, whose decoys have no names', () => {
    const made = buildChallenge(REAL, {
      siteId: 'block', secrets: [cube('a', [4, 18, -3], 3, 'air'), cube('b', [-6, 12, 4], 3, 'air')],
    })!;
    const lv = challengeLevel(made.challenge, REAL.block);
    const r = judgeChallenge(lv, sphere([-6, 12, 4], 'void'), 3, null);
    expect(r.correct).toBe(false);
    expect(r.message).toContain('That is a different hidden thing, not the one you were after.');
  });
});

describe('a body that only touches the target', () => {
  const answer = { kind: 'locate' as const, targetId: 'air', sign: 'void' as const, toleranceM: 1.5, preciseM: 1.5 };

  it('takes nothing from it: a marker exactly 1.5 m from the free face is a find', () => {
    // a 4 m air cube at the middle and a 4 m dense cube against its east face; the marker is 1.5 m from the west face
    const l = level({ secrets: [cube('air', [0, 18, 0]), cube('dense', [4, 18, 0], 4, 'ore')], answer });
    const r = judge({ level: l, claim: sphere([-3.5, 18, 0]), detectorDays: 3, claimSigma: null, ceiling: 3 });
    expect(r.correct).toBe(true);
    expect(effectivePart(l.secrets[0]!, [l.secrets[1]!])).toMatchObject({ present: true, fraction: 1, centre: [0, 18, 0] });
  });

  it('is exact in the lab too', () => {
    const r = judgeLab([cube('air', [0, 18, 0]), cube('dense', [4, 18, 0], 4, 'ore')], sphere([-3.5, 18, 0]), 1.5, 3, null);
    expect(r.correct).toBe(true);
  });

  it('leaves a strip of a tenth of a meter a strip, and is not "fully buried"', () => {
    const air = cube('air', [0, 18, 0]);
    const over = cube('dense', [0.1, 18, 0], 4, 'ore');
    const left = effectivePart(air, [over]);
    expect(left.present).toBe(true);
    expect(left.fraction).toBeCloseTo(0.1 / 4, 6);
    expect(left.centre[0]).toBeCloseTo(-1.95, 6);
    expect(left.distanceFrom([-1.95, 18, 0])).toBe(0);
    expect(left.distanceFrom([-3.5, 18, 0])).toBeCloseTo(1.5, 9);
    // a challenge made of it is not refused as buried
    const made = buildChallenge(REAL, { siteId: 'block', secrets: [air, over] })!;
    expect(made.problem).toBeNull();
  });

  it('cuts a box into the boxes that are left: a corner out of it, a slab out of it, a hole through it', () => {
    const solid = cube('a', [0, 0, 0], 4);
    expect(effectivePart(solid, [cube('c', [2, 2, 2], 2)]).fraction).toBeCloseTo(1 - 1 / 64, 9);
    expect(effectivePart(solid, [cube('s', [1, 0, 0], 2)]).fraction).toBeCloseTo(0.875, 9);
    const hole = effectivePart(solid, [{ id: 'h', material: 'air', shape: { kind: 'box', center: [0, 0, 0], size: [1, 8, 1] } }]);
    expect(hole.fraction).toBeCloseTo(1 - 1 / 16, 9);
    expect(hole.distanceFrom([0, 0, 0])).toBeCloseTo(0.5, 9);
    expect(hole.distanceFrom([1.5, 0, 0])).toBe(0);
    // two cutters that overlap each other count once
    expect(effectivePart(solid, [cube('x', [1, 0, 0], 2), cube('y', [1.5, 0, 0], 2)]).fraction).toBeCloseTo(0.875, 9);
    expect(effectivePart(solid, [cube('x', [1, 0, 0], 2), cube('y', [-1, 0, 0], 2)]).fraction).toBeCloseTo(0.75, 9);
    // wholly covered
    expect(effectivePart(solid, [cube('big', [0, 0, 0], 6)]).present).toBe(false);
  });

  it('weighs the middle of what is left by volume', () => {
    const left = effectivePart(cube('a', [0, 0, 0], 4), [cube('half', [2, 0, 0], 4)]);
    expect(left.centre).toEqual([-1, 0, 0]);
    expect(left.fraction).toBeCloseTo(0.5, 9);
  });

  it('falls back to the grid for a body that is not a square box, and a touch there takes nothing either', () => {
    const ball: Body = { id: 'ball', material: 'air', shape: { kind: 'ellipsoid', center: [0, 18, 0], radii: [2, 2, 2] } };
    const touching = effectivePart(ball, [cube('dense', [4, 18, 0], 4, 'ore')]);
    expect(touching).toMatchObject({ present: true, fraction: 1 });
    expect(touching.distanceFrom([-3.5, 18, 0])).toBeCloseTo(1.5, 9);
    const biting = effectivePart(ball, [cube('dense', [3, 18, 0], 4, 'ore')]);
    expect(biting.fraction).toBeLessThan(1);
    expect(biting.fraction).toBeGreaterThan(0.5);
    // a turned box is not cut exactly, but is still cut
    const turned: Body = { id: 't', material: 'air', shape: { kind: 'box', center: [0, 18, 0], size: [4, 4, 4], yaw: 0.6 } };
    expect(effectivePart(turned, [cube('c', [2, 18, 0], 4, 'ore')]).fraction).toBeLessThan(1);
  });

  it('keeps every campaign level whole (nothing lies over a target)', async () => {
    const { LEVELS } = await import('../../src/sites');
    for (const l of LEVELS) l.secrets.forEach((b, i) => expect(effectivePart(b, l.secrets.slice(i + 1)).fraction, `${l.id} ${b.id}`).toBe(1));
  });
});
