// Chapter 2 (levels 9 to 11): each solved by the scripted analyst of analyst.ts on the level's own
// seed and three more, with an honest par, and each checked to teach the one thing it says.
import { describe, expect, it } from 'vitest';
import type { Body, DetectorSize, LevelDef, Vec3 } from '../../src/contracts';
import { SPOT_SIGMA } from '../../src/analysis';
import { judge } from '../../src/game/judge';
import { detectorFrame, detectorOrigin, shapeCentre, uvFor } from '../../src/geometry';
import { LEVELS, SITES } from '../../src/sites';
import { box } from '../../src/sites/shapes';
import {
  Session, bestPeaks, chooseCount, countPatches, levelSeed, locateOnPassage, locateWithViews, type Setup,
} from './analyst';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;
const seedsOf = (id: string): number[] => [levelSeed(id), ...[1, 2, 3].map((k) => levelSeed(`${id}:${k}`))];
const pair = (a: string, b: string, size: DetectorSize): Setup => [[a, size], [b, size]];

interface Run { days: number | null; detectorDays: number | null; correct: boolean; note: string }

/** The real seed right and within par; all four seeds right; at least two within par. */
function expectSolved(l: LevelDef, runs: Run[]): void {
  const lines = runs.map((r, i) => `${l.id} seed ${i === 0 ? 'real' : i}: ${r.days ?? '-'} days, ${r.detectorDays ?? '-'} detector-days (par ${l.parDetectorDays}), ${r.correct ? 'right' : 'WRONG'} ${r.note}`);
  console.log(lines.join('\n'));
  expect(runs[0]!.correct, lines.join('\n')).toBe(true);
  expect(runs[0]!.detectorDays!, lines.join('\n')).toBeLessThanOrEqual(l.parDetectorDays);
  for (const r of runs) expect(r.correct, lines.join('\n')).toBe(true);
  expect(runs.filter((r) => r.detectorDays !== null && r.detectorDays <= l.parDetectorDays).length, lines.join('\n')).toBeGreaterThanOrEqual(2);
}

/** Par is 1.3 to 2 times what the analyst needs on the real seed. */
function expectHonestPar(l: LevelDef, real: Run): void {
  const ratio = l.parDetectorDays / real.detectorDays!;
  expect(ratio, `${l.id}: par ${l.parDetectorDays} over need ${real.detectorDays}`).toBeGreaterThanOrEqual(1.3);
  expect(ratio, `${l.id}: par ${l.parDetectorDays} over need ${real.detectorDays}`).toBeLessThanOrEqual(2);
}

describe('levels 9 to 11 are in the campaign', () => {
  it('follow level 8, in order', () => {
    expect(LEVELS.slice(8).map((l) => [l.order, l.id])).toEqual([[9, 'sealed-door'], [10, 'how-many-rooms'], [11, 'thick-rock']]);
  });
});

describe('9 The sealed door (the dense thing, the opposite sign)', () => {
  const l = level('sealed-door');
  const setup: Setup = [['queen-north', 'standard']];

  it('is found by one telescope aimed up and north, and placed by the gallery on the drawings', async () => {
    const runs: Run[] = [];
    for (const seed of seedsOf(l.id)) {
      const o = await locateOnPassage(l, setup, 'gallery', { seed });
      runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct && o.judgement.precise, note: `error ${o.judgement.distanceM?.toFixed(2)} m` });
    }
    expectSolved(l, runs);
    expectHonestPar(l, runs[0]!);
  });

  it('is at the edge of the view of the spot that looks straight up, and near the middle of the one aimed north', () => {
    const door = shapeCentre(l.secrets.find((b) => b.id === 'granite-door')!.shape);
    const look = (padId: string): { u: number; v: number } => {
      const pad = SITES.pyramid.pads.find((p) => p.id === padId)!;
      const origin = detectorOrigin({ position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: 'standard' });
      const d = [0, 1, 2].map((k) => door[k]! - origin[k]!);
      const n = Math.hypot(d[0]!, d[1]!, d[2]!);
      return uvFor(detectorFrame(pad), [d[0]! / n, d[1]! / n, d[2]! / n])!;
    };
    expect(Math.abs(look('queen').v)).toBeGreaterThan(0.8);
    expect(Math.abs(look('queen-north').v)).toBeLessThan(0.3);
    expect(Math.abs(look('queen-north').u)).toBeLessThan(0.3);
  });

  it('takes the spot that looks straight up several times as long', async () => {
    const up = await locateOnPassage(l, [['queen', 'standard']], 'gallery');
    const north = await locateOnPassage(l, setup, 'gallery');
    console.log(`sealed door: straight up ${up.days} days, aimed north ${north.days}`);
    expect(up.days === null || up.days >= 3 * north.days!).toBe(true);
  });

  it('shows the door as a deficit (magenta) and the air pocket as an excess (cyan), both clear', async () => {
    const s = await Session.open(l, setup);
    const state = await s.runTo(16);
    const dense = Math.max(...[...bestPeaks(state, -1, 0).values()].map((p) => p.sigma));
    const empty = Math.max(...[...bestPeaks(state, 1, 0).values()].map((p) => p.sigma));
    console.log(`sealed door after 16 days: door ${dense.toFixed(1)} sigma (magenta), air pocket ${empty.toFixed(1)} sigma (cyan)`);
    expect(dense).toBeGreaterThan(SPOT_SIGMA);
    expect(empty).toBeGreaterThan(SIGNAL_FLOOR);
    s.dispose();
  });

  it('is judged on the kind of marker: right place and "empty space" is wrong, "something dense" is right', () => {
    const door = shapeCentre(l.secrets.find((b) => b.id === 'granite-door')!.shape);
    const claim = (sign: 'void' | 'dense'): ReturnType<typeof judge> =>
      judge({ level: l, claim: { kind: 'sphere', center: door, radiusM: 2, sign }, detectorDays: 4, claimSigma: null, ceiling: 3 });
    const wrong = claim('void');
    const right = claim('dense');
    expect(wrong.correct).toBe(false);
    expect(wrong.message).toMatch(/place was right, but the kind was/);
    expect(right.correct).toBe(true);
    expect(right.stars).toBe(3);
  });

  it('takes small telescopes far longer than standard ones, so the choice of size matters', async () => {
    const small = await locateOnPassage(l, [['queen-north', 'small']], 'gallery');
    const standard = await locateOnPassage(l, setup, 'gallery');
    console.log(`sealed door: small ${small.days} days, standard ${standard.days} days`);
    expect(small.days === null || small.days >= 4 * standard.days!).toBe(true);
  });

  it('shows the door only faintly after one day and clearly after two weeks', async () => {
    const s = await Session.open(l, setup);
    const one = Math.max(...[...bestPeaks(await s.runTo(1), -1, 0).values()].map((p) => p.sigma));
    const fortnight = Math.max(...[...bestPeaks(await s.runTo(14), -1, 0).values()].map((p) => p.sigma));
    console.log(`sealed door: ${one.toFixed(1)} sigma after 1 day, ${fortnight.toFixed(1)} after 14`);
    expect(one).toBeLessThan(SPOT_SIGMA + 1);
    expect(fortnight).toBeGreaterThan(2 * one);
    s.dispose();
  });
});

/** Below this a patch is speckle (the engine's signal sigma, 4, less a little). */
const SIGNAL_FLOOR = 4;

describe('10 How many rooms? (a patch is a direction, not a room)', () => {
  const l = level('how-many-rooms');

  it('is answered "three" by large telescopes in the middle of the trench and in the yard', async () => {
    const runs: Run[] = [];
    for (const seed of seedsOf(l.id)) {
      const o = await chooseCount(l, pair('trench-mid', 'yard', 'large'), { seed });
      runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.correct, note: `counts ${o.counts.join('')}` });
    }
    expectSolved(l, runs);
    expectHonestPar(l, runs[0]!);
  });

  it('is answered "two" by the telescope in the middle of the trench alone: two rooms in a row make one patch', async () => {
    for (const seed of seedsOf(l.id)) {
      const o = await chooseCount(l, [['trench-mid', 'large']], { seed });
      expect(o.choice, `seed ${seed}: ${o.log.join(' / ')}`).toBe('two');
    }
  });

  it('is answered "three" from the side alone, once the picture has built up', async () => {
    const o = await chooseCount(l, [['yard', 'large']]);
    console.log(`how many rooms, the yard alone: ${o.choice} after ${o.days} days`);
    expect(o.choice).toBe('three');
  });

  it('has an answer in the pictures for each option: one room, two and three give one, two and three patches', async () => {
    const a = box('room-a', [0.5, 10, 0.5], [3, 3, 3], 'air');
    const b = box('room-b', [-0.5, 22, -0.5], [3, 3, 3], 'air');
    const c = box('room-c', [8.5, 16, -2], [3, 3, 3], 'air');
    const truths: [string, Body[]][] = [['one', [c]], ['two', [a, c]], ['three', [a, b, c]]];
    for (const [name, secrets] of truths) {
      const variant: LevelDef = { ...l, secrets };
      const o = await chooseCount(variant, pair('trench-mid', 'yard', 'large'), { seed: levelSeed(l.id) });
      console.log(`how many rooms, ${name} hidden: the analyst answers ${o.choice} after ${o.days} days`);
      expect(o.choice, o.log.join(' / ')).toBe(name === 'two' ? 'two' : name);
    }
  });

  it('does not count speckle: with nothing hidden no telescope shows three patches at the same look twice in a row', async () => {
    let worst = 0;
    for (const seed of seedsOf(l.id)) {
      const s = await Session.open({ ...l, secrets: [] }, pair('trench-mid', 'yard', 'large'), { seed });
      let previous = 0;
      for (const d of [1, 2, 4, 8, 16, 32]) {
        const st = await s.runTo(d);
        const count = Math.max(...st.images.map((img) => countPatches(img.sigma, img.bins)));
        worst = Math.max(worst, Math.min(count, previous));
        previous = count;
      }
      s.dispose();
    }
    console.log(`how many rooms, nothing hidden: the largest count seen at two looks in a row is ${worst}`);
    expect(worst).toBeLessThan(2);
  });

  it('shows the side view build up: nothing clear after one day, three patches within a week', async () => {
    const s = await Session.open(l, [['yard', 'large']]);
    const one = countPatches((await s.runTo(1)).images[0]!.sigma, 40);
    const week = countPatches((await s.runTo(8)).images[0]!.sigma, 40);
    console.log(`how many rooms: the yard shows ${one} patches after 1 day, ${week} after 8`);
    expect(one).toBeLessThan(3);
    expect(week).toBe(3);
    s.dispose();
  });
});

describe('11 Thick rock, patient count (the count rate sets the time)', () => {
  const l = level('thick-rock');
  const views = { views: 2, agreeM: 4, stableM: 3 } as const;

  it('is found by two large telescopes in weeks', async () => {
    const runs: Run[] = [];
    for (const seed of seedsOf(l.id)) {
      const o = await locateWithViews(l, pair('queen', 'gallery', 'large'), views, { seed });
      runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct, note: `error ${o.judgement.distanceM?.toFixed(1)} m` });
    }
    expectSolved(l, runs);
    expectHonestPar(l, runs[0]!);
  });

  it('takes standard telescopes about four times as long, as the area says', async () => {
    const large = await locateWithViews(l, pair('queen', 'gallery', 'large'), views);
    const standard = await locateWithViews(l, pair('queen', 'gallery', 'standard'), views);
    console.log(`thick rock: large ${large.days} days, standard ${standard.days} days`);
    expect(large.judgement.correct && standard.judgement.correct).toBe(true);
    expect(standard.days! / large.days!).toBeGreaterThanOrEqual(3);
    expect(standard.detectorDays!).toBeGreaterThan(l.parDetectorDays);
  });

  it('shows the patch in both pictures only after weeks, and in all of them by a month, as the hint says', async () => {
    const lines: string[] = [];
    for (const seed of seedsOf(l.id)) {
      const s = await Session.open(l, pair('queen', 'gallery', 'large'), { seed });
      const early = bestPeaks(await s.runTo(4), 1).size;
      const month = bestPeaks(await s.runTo(32), 1).size;
      lines.push(`seed ${seed}: pictures showing the patch (4 sigma or more) after 4 days ${early}, after 32 days ${month}`);
      s.dispose();
      expect(early, lines.join(' / ')).toBeLessThan(2);
      expect(month, lines.join(' / ')).toBe(2);
    }
    console.log(`thick rock: ${lines.join(' / ')}`);
  });

  it('is much slower than the same chamber nearer the telescopes, which is the point', async () => {
    const near: LevelDef = { ...l, secrets: [box('summit-chamber', [-6, 54, -8], [4, 4, 4], 'air')] };
    const far = await locateWithViews(l, pair('queen', 'gallery', 'large'), views);
    const close = await locateWithViews(near, pair('queen', 'gallery', 'large'), views);
    console.log(`thick rock: the chamber at 74 m takes ${far.days} days, at 54 m ${close.days}`);
    expect(close.days!).toBeLessThan(far.days!);
  });
});

void ({} as Vec3);
