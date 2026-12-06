import { describe, expect, it } from 'vitest';
import type { Body, SiteDef } from '../../src/contracts';
import { detectorFrame, opacityAlong } from '../../src/geometry';
import {
  bodyScale, buildChallenge, challengeHashOf, challengeLevel, decodeChallenge, describeBodies, encodeChallenge, isChallengeId,
  judgeChallenge, precisionFor, previewChallenge, thinnestPad, TARGET_ID, toleranceFor, type Challenge,
} from '../../src/challenge';
import { SITE, SITES } from '../game/fixtures';

const room = (x: number, y: number, z: number, size: [number, number, number] = [4, 3, 4]): Body =>
  ({ id: 'a', material: 'air', shape: { kind: 'box', center: [x, y, z], size } });
const lump = (x: number, y: number, z: number): Body =>
  ({ id: 'c', material: 'ore', shape: { kind: 'box', center: [x, y, z], size: [2, 2, 2] } });
const make = (secrets: Body[], title = ''): Challenge => buildChallenge(SITES, { siteId: 'block', title, secrets })!.challenge;

/** every sentence the level shows, in one string */
const words = (c: Challenge): string => {
  const l = challengeLevel(c, SITE);
  return [l.title, l.goal, ...l.briefing, ...l.hints, l.lesson].join('\n');
};

describe('the level a challenge plays as', () => {
  const c = make([room(4, 9, -3), lump(-5, 8, 5)], 'Find my room');
  const level = challengeLevel(c, SITE);

  it('is a locate answer on the first body, of its kind, with the secrets in order', () => {
    expect(level.answer).toMatchObject({ kind: 'locate', targetId: TARGET_ID, sign: 'void' });
    expect(level.secrets.map((b) => b.id)).toEqual([TARGET_ID, 'challenge-decoy-1']);
    expect(level.secrets[0]!.id).toBe(TARGET_ID);
    const dense = challengeLevel(make([lump(1, 9, 1), room(5, 9, 5)]), SITE);
    expect(dense.answer).toMatchObject({ sign: 'dense' });
  });

  it('allows every pad, four telescopes of any size, with no par, no weather and no live meter', () => {
    expect(level.pads).toEqual([]);
    expect(level.maxDetectors).toBe(4);
    expect(level.sizes).toEqual(['small', 'standard', 'large']);
    expect(level.parDetectorDays).toBe(0);
    expect(level.weather).toBe(false);
    expect(level.barometer).toEqual({ toggle: false, offByDefault: false });
    expect(level.meter).toBe('after');
    expect(level.order).toBe(0);
    expect(level.siteId).toBe('block');
    expect(level.lesson).toBe('');
  });

  it('has the maker\'s title, or one that names what was hidden', () => {
    expect(level.title).toBe('Find my room');
    expect(challengeLevel(make([room(0, 9, 0)]), SITE).title).toBe('The hidden room');
    expect(challengeLevel(make([lump(0, 9, 0)]), SITE).title).toBe('The hidden dense block');
  });

  it('has an id that holds the link, so the address of what is on screen can be read back', () => {
    expect(isChallengeId(level.id)).toBe(true);
    expect(isChallengeId('test-block')).toBe(false);
    expect(isChallengeId('daily-2026-12-05')).toBe(false);
    expect(isChallengeId(null)).toBe(false);
    const hash = challengeHashOf(level.id)!;
    expect(hash).toBe(encodeChallenge(c));
    expect(decodeChallenge(hash, SITES)).toEqual(c);
    expect(challengeHashOf('test-block')).toBeNull();
  });

  it('says what was hidden by kind, and never where', () => {
    expect(level.goal).toBe('Someone hid a room and a dense block in Test rock. Find the room.');
    expect(challengeLevel(make([room(0, 9, 0)]), SITE).goal).toBe('Someone hid a room in Test rock. Find it.');
    expect(challengeLevel(make([lump(0, 9, 0), room(5, 9, 5)]), SITE).goal).toBe('Someone hid a room and a dense block in Test rock. Find the dense block.');
    expect(challengeLevel(make([room(0, 9, 0), room(5, 9, 5)]), SITE).goal).toBe('Someone hid two rooms in Test rock. Find the room they hid first.');
    // "The" starts a name: in the middle of a sentence it is lowercase
    const named: SiteDef = { ...SITE, name: 'The test block' };
    expect(challengeLevel(make([room(0, 9, 0)]), named).goal).toBe('Someone hid a room in the test block. Find it.');
    expect(level.briefing[0]).toContain('Someone made this puzzle for you');
    // the site's own name stands as it is when it does not start with "The"
    const pyramid: SiteDef = { ...SITE, id: 'pyramid', name: "Khufu's Pyramid" };
    expect(challengeLevel(make([room(0, 9, 0)]), pyramid).goal).toContain("in Khufu's Pyramid");
  });

  it('has the same words wherever the hidden things are: the text carries nothing of their positions', () => {
    const here = words(make([room(4, 9, -3), lump(-5, 8, 5)], 'Same'));
    const there = words(make([room(-7, 13, 6.5), lump(8, 4, -9)], 'Same'));
    expect(there).toBe(here);
    // nor of their sizes
    expect(words(make([room(4, 9, -3, [8, 6, 8]), lump(-5, 8, 5)], 'Same'))).toBe(here);
  });

  it('the level does not carry the maker\'s hash in any sentence', () => {
    const text = words(c);
    expect(text).not.toContain(level.id.slice(10, 30));
    expect(text).not.toMatch(/challenge-/);
  });

  it('does not touch the secrets of the challenge it was built from', () => {
    const before = JSON.stringify(c.bodies);
    const l = challengeLevel(c, SITE);
    (l.secrets[0]!.shape as { center: number[] }).center[0] = 999;
    expect(JSON.stringify(c.bodies)).toBe(before);
  });
});

describe('hints', () => {
  const c = make([room(4, 9, -3), lump(-5, 8, 5)]);
  const hints = challengeLevel(c, SITE).hints;

  it('start with where the rock is thinnest, worked out from the site', () => {
    expect(hints).toHaveLength(4);
    const thin = thinnestPad(SITE)!;
    expect(hints[0]).toContain('Start where the rock is thinnest');
    expect(hints[0]).toContain(thin.label);
    expect(hints[0]).toContain(`about ${Math.round(thin.rockM)} m of ${thin.rock}`);
    // it is the least rock along any pad's own axis
    const all = SITE.pads.map((p) => opacityAlong(p.position, detectorFrame(p).n, SITE.known));
    const least = Math.min(...all.filter((o) => o > 0));
    expect(all[SITE.pads.findIndex((p) => p.label === thin.label)]).toBeCloseTo(least, 6);
    // limestone is 2.2 g/cm^3: 100 m of it is 22,000 g/cm^2
    expect(thin.rockM).toBeCloseTo(least / (2.2 * 100), 6);
  });

  it('teach the color of the kind to find, and warn that other patches may show', () => {
    expect(hints[1]).toContain('cyan');
    expect(hints[1]).toContain('the one you want is cyan');
    const dense = challengeLevel(make([lump(1, 9, 1)]), SITE).hints[1]!;
    expect(dense).toContain('magenta');
    expect(dense).not.toContain('other patches');
  });

  it('say how to find the distance, and give the search box of the site', () => {
    expect(hints[2]).toContain('second one on a spot far from the first');
    // the fixture box is -10..10 east, -10..10 north, 3..15 up
    expect(hints[3]).toContain('between 10 m west and 10 m east');
    expect(hints[3]).toContain('between 10 m south and 10 m north');
    expect(hints[3]).toContain('between 3 m and 15 m above the ground');
  });

  it('are the same for any positions of the same kinds, and say nothing the site does not', () => {
    const other = challengeLevel(make([room(-7, 13, 6.5), lump(8, 4, -9)]), SITE).hints;
    expect(other).toEqual(hints);
  });

  it('leave out the thin-rock hint for a site with no rock or no pads', () => {
    const empty: SiteDef = { ...SITE, known: [], pads: [] };
    expect(thinnestPad(empty)).toBeNull();
    const l = challengeLevel(make([room(0, 9, 0)]), empty);
    expect(l.hints).toHaveLength(3);
    expect(l.hints[0]).not.toContain('thinnest');
  });
});

describe('tolerances', () => {
  const big = make([room(0, 9, 0, [10, 8, 10])]).bodies[0]!;
  const small = make([room(0, 9, 0, [2, 2, 2])]).bodies[0]!;

  it('grow with the size of the target, within a voxel and a half and 6 m', () => {
    expect(bodyScale(big)).toBeGreaterThan(bodyScale(small));
    expect(toleranceFor(big, SITE)).toBeGreaterThan(toleranceFor(small, SITE));
    expect(toleranceFor(small, SITE)).toBeGreaterThanOrEqual(1.5);
    expect(toleranceFor(big, SITE)).toBeLessThanOrEqual(6);
    // the lab holds no body bigger than a third of the box's smallest side (8 m across here): a
    // bigger one is clamped, and so is its tolerance, which never passes 6 m
    const huge = make([room(0, 9, 0, [30, 30, 30])]).bodies[0]!;
    expect(toleranceFor(huge, SITE)).toBe(toleranceFor(big, SITE));
    expect(toleranceFor(huge, SITE)).toBeLessThanOrEqual(6);
  });

  it('keep "precise" no tighter than "right"', () => {
    for (const b of [big, small]) expect(precisionFor(b, SITE)).toBeGreaterThanOrEqual(toleranceFor(b, SITE));
  });
});

describe('judging', () => {
  const c = make([room(4, 9, -3)]);
  const level = challengeLevel(c, SITE);
  const mark = (center: [number, number, number], sign: 'void' | 'dense' = 'void') =>
    judgeChallenge(level, { kind: 'sphere', center, radiusM: 2, sign }, 5, 6.2);

  it('is right and precise in the middle, with at most two stars and no talk of par or a cap', () => {
    const r = mark([4, 9, -3]);
    expect(r).toMatchObject({ correct: true, precise: true, stars: 2, distanceM: 0, detectorDays: 5, parDetectorDays: 0 });
    expect(r.message).not.toMatch(/par|tops out|caps/);
  });

  it('is right, not precise, near the edge of the tolerance', () => {
    const r = mark([4, 9, -3 + 2 + toleranceFor(c.bodies[0]!, SITE) - 0.05]);
    expect(r.correct).toBe(true);
    expect(r.precise).toBe(false);
    expect(r.stars).toBe(1);
  });

  it('is a miss far away, and says which way, with no talk of a cap on stars', () => {
    const r = mark([4, 15, -3]);
    expect(r).toMatchObject({ correct: false, stars: 0 });
    expect(r.distanceM).toBeCloseTo(6);
    expect(r.message).toContain('the place was wrong');
    expect(r.message).toContain('about 6 m lower');
    expect(r.message).not.toContain('tops out');
    expect(mark([-8, 14, 8]).distanceM).toBeGreaterThan(10);
  });

  it('is a miss in the right place but the wrong kind', () => {
    expect(mark([4, 9, -3], 'dense').message).toContain('the kind was wrong');
  });
});

describe('what a maker sees before the link is made', () => {
  it('is the level a friend would get, with a warning when the friend cannot tell which room is first', () => {
    const c = make([room(4, 9, -3), room(-5, 8, 5)]);
    const p = previewChallenge(c, SITE);
    expect(p.level.goal).toContain('Find the room they hid first');
    expect(p.warnings).toHaveLength(1);
    expect(p.warnings[0]).toContain('cannot tell which room is the first');
    expect(previewChallenge(make([room(4, 9, -3), lump(-5, 8, 5)]), SITE).warnings).toEqual([]);
    expect(previewChallenge(make([lump(4, 9, -3), lump(-5, 8, 5)]), SITE).warnings[0]).toContain('dense block');
  });

  it('describes bodies in words', () => {
    expect(describeBodies([room(0, 9, 0)])).toBe('a room');
    expect(describeBodies([room(0, 9, 0), lump(0, 9, 0), room(1, 9, 1)])).toBe('two rooms and a dense block');
    expect(describeBodies([lump(0, 9, 0), lump(1, 9, 1), lump(2, 9, 2)])).toBe('three dense blocks');
  });
});
