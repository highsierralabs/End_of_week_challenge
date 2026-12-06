import { describe, expect, it } from 'vitest';
import type { Body, Claim } from '../../src/contracts';
import { judge, judgeLab, starsFor, whereFrom } from '../../src/game/judge';
import { level, LEVEL_CHOOSE, LEVEL_NOTHING, ORE, ROOM } from './fixtures';

// The room is a box centred (4, 9, -3), 4 x 3 x 4 m. Tolerance and precision are 1.5 m.
const sphere = (center: [number, number, number], sign: 'void' | 'dense' = 'void'): Claim =>
  ({ kind: 'sphere', center, radiusM: 2, sign });

function run(claim: Claim, over: { days?: number; ceiling?: 2 | 3; lv?: ReturnType<typeof level> } = {}) {
  return judge({
    level: over.lv ?? level(), claim, detectorDays: over.days ?? 5, claimSigma: 6.2, ceiling: over.ceiling ?? 3,
  });
}

describe('starsFor', () => {
  it('gives nothing for a miss, one for right, two for precise, three for precise within par', () => {
    expect(starsFor(false, false, 1, 10, 3)).toBe(0);
    expect(starsFor(true, false, 1, 10, 3)).toBe(1);
    expect(starsFor(true, true, 11, 10, 3)).toBe(2);
    expect(starsFor(true, true, 10, 10, 3)).toBe(3);
    expect(starsFor(true, true, 1, 10, 3)).toBe(3);
  });

  it('never goes above the ceiling', () => {
    expect(starsFor(true, true, 1, 10, 2)).toBe(2);
    expect(starsFor(true, false, 1, 10, 2)).toBe(1);
  });
});

describe('judge: locate', () => {
  it('is precise and three stars on the middle of the room, within par', () => {
    const r = run(sphere([4, 9, -3]));
    expect(r).toMatchObject({ correct: true, precise: true, stars: 3, distanceM: 0, claimSigma: 6.2, detectorDays: 5, parDetectorDays: 10 });
  });

  it('says "right on the middle" instead of a zero distance', () => {
    expect(run(sphere([4, 9, -3])).message).toContain('right on the middle');
    expect(run(sphere([4.4, 9, -3])).message).toContain('0.4 m from the middle');
  });

  it('is right but not precise when near the surface but far from the middle', () => {
    // 3 m from the centre along x: 1 m outside the box face at x = 6
    const r = run(sphere([7, 9, -3]));
    expect(r.correct).toBe(true);
    expect(r.precise).toBe(false);
    expect(r.stars).toBe(1);
    expect(r.distanceM).toBeCloseTo(3);
  });

  it('counts a point inside the body as right even when it is far from the middle of a big body', () => {
    const big = level({ secrets: [{ ...ROOM, shape: { kind: 'box', center: [0, 9, 0], size: [20, 6, 20] } }] });
    const r = run(sphere([8, 9, 8]), { lv: big });
    expect(r.correct).toBe(true);
    expect(r.precise).toBe(false);
  });

  it('is wrong beyond the tolerance of the surface', () => {
    // box face at x = 6; 1.5 m tolerance reaches x = 7.5
    expect(run(sphere([7.4, 9, -3])).correct).toBe(true);
    const far = run(sphere([8, 9, -3]));
    expect(far.correct).toBe(false);
    expect(far.stars).toBe(0);
    expect(far.distanceM).toBeCloseTo(4);
    expect(far.message).toContain('Not there');
    // the marker (x 8) is 4 m east of the target's middle (x 4): the target lies west of it
    expect(far.message).toContain('right that it is empty space');
    expect(far.message).toContain('the place was wrong');
    expect(far.message).toContain('about 4 m west');
  });

  it('says in which direction a wrong marker is off', () => {
    // target middle (4, 9, -3): lower marker is too high, a marker south of it needs to go north
    expect(run(sphere([4, 20, -3])).message).toContain('about 11 m lower');
    expect(run(sphere([4, 9, 7])).message).toContain('about 10 m north');
    expect(whereFrom([0, 0, 0], [6, 4, 0])).toBe('about 6 m east of your marker and 4 m higher');
    expect(whereFrom([0, 0, 0], [0, 0, 5])).toBe('about 5 m south of your marker');
    expect(whereFrom([0, 0, 0], [0.2, 0.3, 0.1])).toBe('very close by');
  });

  it('explains a high evidence number beside a wrong place, once, and not otherwise', () => {
    const high = judge({ level: level(), claim: sphere([9, 9, 9]), detectorDays: 5, claimSigma: 22.7, ceiling: 3 });
    expect(high.message).toContain('other places along the same lines of sight');
    expect(high.message).toContain('different pad');
    const low = judge({ level: level(), claim: sphere([9, 9, 9]), detectorDays: 5, claimSigma: 1.2, ceiling: 3 });
    expect(low.message).not.toContain('lines of sight');
    const right = judge({ level: level(), claim: sphere([4, 9, -3]), detectorDays: 5, claimSigma: 22.7, ceiling: 3 });
    expect(right.message).not.toContain('lines of sight');
  });

  it('names both parts when the place and the kind are both wrong', () => {
    const r = run(sphere([9, 9, 9], 'dense'));
    expect(r.message).toContain('the kind was wrong too');
    expect(r.message).toContain('not something denser');
  });

  it('explains a two-star result that is right and precise but over par', () => {
    const r = run(sphere([4, 9, -3]), { days: 14, lv: level({ parDetectorDays: 12 }) });
    expect(r.stars).toBe(2);
    expect(r.message).toContain('Two stars: right and precise, but 14 detector-days against par 12.');
    // within par there is nothing to explain
    expect(run(sphere([4, 9, -3]), { days: 12, lv: level({ parDetectorDays: 12 }) }).message).not.toContain('Two stars');
  });

  it('is wrong when the kind is wrong, even at the right place', () => {
    const r = run(sphere([4, 9, -3], 'dense'));
    expect(r.correct).toBe(false);
    expect(r.message).toContain('place was right, but the kind was wrong');
  });

  it('wants a dense claim for a dense target', () => {
    const lv = level({
      secrets: [ORE],
      answer: { kind: 'locate', targetId: 'ore', sign: 'dense', toleranceM: 1, preciseM: 1 },
    });
    expect(run(sphere([-5, 8, 5], 'dense'), { lv }).correct).toBe(true);
    expect(run(sphere([-5, 8, 5], 'void'), { lv }).correct).toBe(false);
  });

  it('is wrong for a "nothing" claim or a choice', () => {
    expect(run({ kind: 'nothing' }).correct).toBe(false);
    expect(run({ kind: 'choice', optionId: 'a' }).correct).toBe(false);
  });

  it('says when an earlier wrong claim caps the stars, and the price of a first wrong claim', () => {
    const capped = run(sphere([4, 9, -3]), { ceiling: 2 });
    expect(capped.stars).toBe(2);
    expect(capped.message).toContain('caps this level at two stars');
    const wrong = run(sphere([9, 9, 9]));
    expect(wrong.message).toContain('tops out at two stars');
  });

  it('takes three stars only within par', () => {
    expect(run(sphere([4, 9, -3]), { days: 10 }).stars).toBe(3);
    expect(run(sphere([4, 9, -3]), { days: 10.5 }).stars).toBe(2);
  });
});

describe('judge: nothing and choose', () => {
  it('is right to say nothing when nothing is there', () => {
    const r = run({ kind: 'nothing' }, { lv: LEVEL_NOTHING });
    expect(r).toMatchObject({ correct: true, precise: true, stars: 3, distanceM: null });
  });

  it('is wrong to mark a find where nothing is', () => {
    expect(run(sphere([0, 8, 0]), { lv: LEVEL_NOTHING }).correct).toBe(false);
  });

  it('judges a choice by id and names the answer when wrong', () => {
    expect(run({ kind: 'choice', optionId: 'b' }, { lv: LEVEL_CHOOSE })).toMatchObject({ correct: true, stars: 3 });
    const wrong = run({ kind: 'choice', optionId: 'a' }, { lv: LEVEL_CHOOSE });
    expect(wrong.correct).toBe(false);
    expect(wrong.message).toContain('B');
    // sentences end in a full stop, whatever the option's label ended in
    expect(wrong.message).toMatch(/\.$/);
    expect(run({ kind: 'choice', optionId: 'b' }, { lv: LEVEL_CHOOSE }).message).toBe('Right: B.');
    expect(run(sphere([0, 0, 0]), { lv: LEVEL_CHOOSE }).correct).toBe(false);
  });
});

describe('judgeLab', () => {
  const secrets: Body[] = [ROOM, ORE];

  it('finds the nearest hidden thing of the same kind', () => {
    const hit = judgeLab(secrets, sphere([4.5, 9, -3]), 1.5, 8, 4);
    expect(hit).toMatchObject({ correct: true, stars: 0, detectorDays: 8, claimSigma: 4 });
    expect(hit.distanceM).toBeCloseTo(0.5);
    expect(judgeLab(secrets, sphere([-5, 8, 5], 'dense'), 1.5, 8, null).correct).toBe(true);
  });

  it('is wrong for the wrong kind or far away', () => {
    expect(judgeLab(secrets, sphere([-5, 8, 5], 'void'), 1.5, 8, null).message).toContain('the kind was wrong');
    expect(judgeLab(secrets, sphere([0, 14, 9]), 1.5, 8, null).message).toContain('nearest hidden thing');
  });

  it('accepts "nothing" only for an empty lab', () => {
    expect(judgeLab([], { kind: 'nothing' }, 1.5, 3, null).correct).toBe(true);
    expect(judgeLab(secrets, { kind: 'nothing' }, 1.5, 3, null).correct).toBe(false);
    expect(judgeLab([], sphere([0, 0, 0]), 1.5, 3, null).correct).toBe(false);
  });
});
