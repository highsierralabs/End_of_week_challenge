// Chapter 2 (levels 9 to 11): each solved by the scripted analyst of analyst.ts on the level's own
// seed and three more, under every naming of the telescopes the game can give (A then B, B then A,
// a lone A or B), with an honest par, and each checked to teach the one thing it says.
import { describe, expect, it } from 'vitest';
import type { Body, LevelDef, Vec3 } from '../../src/contracts';
import { SPOT_SIGMA } from '../../src/analysis';
import { judge } from '../../src/game/judge';
import { detectorFrame, detectorOrigin, shapeCentre, uvFor } from '../../src/geometry';
import { LEVELS, SITES } from '../../src/sites';
import { box } from '../../src/sites/shapes';
import {
  Session, bestPeaks, chooseRooms, crossingPoints, everyNaming, levelSeed, locateOnPassage, locateWithViews, type Setup,
} from './analyst';
import { expectSolvedEverywhere, pair, seedsOf, type Run } from './support';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;

describe('levels 9 to 11 are in the campaign', () => {
  it('follow level 8, in order', () => {
    expect(LEVELS.slice(8).map((l) => [l.order, l.id])).toEqual([[9, 'sealed-door'], [10, 'how-many-rooms'], [11, 'thick-rock']]);
  });
});

describe('9 The sealed door (the dense thing, the opposite sign)', () => {
  const l = level('sealed-door');
  const setup: Setup = [['queen-north', 'standard']];

  it('is found by one telescope aimed up and north, and placed by the gallery on the drawings, whatever it is called', async () => {
    const byNaming = await everyNaming(1, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await locateOnPassage(l, setup, 'gallery', { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct && o.judgement.precise, note: `error ${o.judgement.distanceM?.toFixed(2)} m` });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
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

  it('has four spots that differ as the hints say: the passage sees nothing, straight up is slow, the gallery looks along itself', async () => {
    const pads = ['queen', 'queen-north', 'corridor', 'gallery'];
    const signal: Record<string, number[]> = {};
    for (const pad of pads) {
      signal[pad] = [];
      // the game names the telescopes A, B, C; the counts depend on the name
      for (const id of ['A', 'B', 'C']) {
        const s = await Session.open(l, [[pad, 'standard']], { ids: [id] });
        const seven = Math.min(0, ...(await s.runTo(7)).images[0]!.sigma);
        const fortnight = Math.min(0, ...(await s.runTo(14)).images[0]!.sigma);
        signal[pad]!.push(-seven, -fortnight);
        s.dispose();
      }
    }
    const lines = pads.map((p) => `${p}: ${signal[p]!.map((v) => v.toFixed(1)).join(' ')}`);
    console.log(`sealed door, the deepest deficit (sigma) at 7 and 14 days for telescopes A, B, C:\n${lines.join('\n')}`);
    for (let k = 0; k < 3; k++) {
      const at = (pad: string, day: 7 | 14): number => signal[pad]![2 * k + (day === 7 ? 0 : 1)]!;
      // nothing above the speckle from the passage, in two weeks
      expect(at('corridor', 14), lines.join('\n')).toBeLessThan(SIGNAL_FLOOR);
      // straight up is slower than the two others at a week
      expect(at('queen', 7), lines.join('\n')).toBeLessThan(at('queen-north', 7));
      expect(at('queen', 7), lines.join('\n')).toBeLessThan(at('gallery', 7));
      // and those two show it clearly
      expect(at('queen-north', 7), lines.join('\n')).toBeGreaterThan(SPOT_SIGMA);
      expect(at('gallery', 7), lines.join('\n')).toBeGreaterThan(SPOT_SIGMA);
    }
    // the gallery spot looks along the gallery; the Queen's Chamber spots look across it
    const door = shapeCentre(l.secrets.find((b) => b.id === 'granite-door')!.shape);
    const axis = [0, 0.4431, 0.8965];
    const angle = (padId: string): number => {
      const pad = SITES.pyramid.pads.find((p) => p.id === padId)!;
      const origin = detectorOrigin({ position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: 'standard' });
      const d = [0, 1, 2].map((k) => door[k]! - origin[k]!);
      const n = Math.hypot(d[0]!, d[1]!, d[2]!);
      return (Math.acos(Math.abs(d.reduce((sum, x, k) => sum + (x / n) * axis[k]!, 0))) * 180) / Math.PI;
    };
    console.log(`sealed door, angle between the line to the door and the gallery: gallery ${angle('gallery').toFixed(0)}, aimed north ${angle('queen-north').toFixed(0)}, straight up ${angle('queen').toFixed(0)} degrees`);
    expect(angle('gallery')).toBeLessThan(50);
    expect(angle('queen-north')).toBeGreaterThan(60);
    expect(angle('queen')).toBeGreaterThan(60);
    // and so it places the door less sharply
    const miss = async (pad: string): Promise<number> => {
      let total = 0;
      for (const seed of seedsOf(l.id)) {
        const o = await locateOnPassage(l, [[pad, 'standard']], 'gallery', { seed, ids: ['A'] });
        total += o.judgement.distanceM ?? 99;
      }
      return total / 4;
    };
    const gallery = await miss('gallery');
    const north = await miss('queen-north');
    console.log(`sealed door, mean error over four seeds: gallery ${gallery.toFixed(2)} m, aimed north ${north.toFixed(2)} m`);
    expect(gallery).toBeGreaterThan(2 * north);
  });

  it('takes the spot that looks straight up longer than the one aimed north, whatever the telescope is called', async () => {
    await everyNaming(1, async (ids) => {
      const up = await locateOnPassage(l, [['queen', 'standard']], 'gallery');
      const north = await locateOnPassage(l, setup, 'gallery');
      console.log(`sealed door ${ids.join('')}: straight up ${up.days} days, aimed north ${north.days}`);
      expect(up.days === null || up.days >= 2 * north.days!, `${ids.join('')}: up ${up.days}, north ${north.days}`).toBe(true);
    });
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
    await everyNaming(1, async (ids) => {
      const small = await locateOnPassage(l, [['queen-north', 'small']], 'gallery');
      const standard = await locateOnPassage(l, setup, 'gallery');
      console.log(`sealed door ${ids.join('')}: small ${small.days} days, standard ${standard.days} days`);
      expect(small.days === null || small.days >= 4 * standard.days!, `${ids.join('')}: small ${small.days}, standard ${standard.days}`).toBe(true);
    });
  });

  it('shows the door only faintly after one day and clearly after two weeks', async () => {
    const s = await Session.open(l, setup);
    const deepest = (map: ArrayLike<number>): number => -Math.min(0, ...Array.from(map));
    const one = deepest((await s.runTo(1)).images[0]!.sigma);
    const fortnight = deepest((await s.runTo(14)).images[0]!.sigma);
    console.log(`sealed door: ${one.toFixed(1)} sigma after 1 day, ${fortnight.toFixed(1)} after 14`);
    expect(one).toBeLessThan(SPOT_SIGMA + 1);
    expect(fortnight).toBeGreaterThan(2 * one);
    s.dispose();
  });
});

/** Below this a patch is speckle (the engine's signal sigma, 4, less a little). */
const SIGNAL_FLOOR = 4;

describe('10 How many rooms? (a real room grows and shows in both telescopes; a patch is a direction)', () => {
  const l = level('how-many-rooms');
  // trench first: the telescope in the trench is the first of the setup; the namings give it A or B
  const both: Setup = pair('trench-mid', 'yard', 'large');

  it('is answered "three" from the places where the sight lines cross, whichever telescope is A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await chooseRooms(l, both, { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.correct, note: `counts ${o.counts.join('')}` });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });

  it('shows no chance patch where a good player stops: days 5 to 8 mark exactly the real patches, whichever telescope is A', async () => {
    await everyNaming(2, async (ids) => {
      const s = await Session.open(l, both);
      for (const d of [5, 6, 7, 8]) {
        const st = await s.runTo(d);
        const marked = s.placements.map((p) => st.peaks.filter((k) => k.detectorId === p.id).length);
        // [trench, yard]: two patches and three
        expect(marked, `telescopes ${ids.join(',')}, day ${d}`).toEqual([2, 3]);
        expect(crossingPoints(st, s.site), `telescopes ${ids.join(',')}, day ${d}`).toHaveLength(3);
      }
      s.dispose();
    });
  });

  it('reads the lobes as three separate patches in the yard from day 5, each growing as you count', async () => {
    await everyNaming(2, async (ids) => {
      const s = await Session.open(l, both);
      const yard = s.placements[1]!.id;
      const strongest: number[][] = [];
      for (const d of [5, 8, 16]) {
        const st = await s.runTo(d);
        const sigmas = st.peaks.filter((k) => k.detectorId === yard && k.sign === 1).map((k) => k.sigma).sort((a, b) => a - b);
        strongest.push(sigmas);
        expect(sigmas, `telescopes ${ids.join(',')}, day ${d}`).toHaveLength(3);
      }
      console.log(`how many rooms ${ids.join('')}, the yard's three patches (sigma): ${strongest.map((x) => x.map((v) => v.toFixed(0)).join('/')).join(' then ')}`);
      for (let k = 0; k < 3; k++) expect(strongest[2]![k]!).toBeGreaterThan(1.3 * strongest[0]![k]!);
      s.dispose();
    });
  });

  it('is answered "two" by the telescope in the middle of the trench alone: two rooms in a row make one patch', async () => {
    await everyNaming(1, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const o = await chooseRooms(l, [['trench-mid', 'large']], { seed });
        expect(o.choice, `${ids.join('')} seed ${seed}: ${o.log.join(' / ')}`).toBe('two');
      }
    });
  });

  it('is answered "three" from the yard alone, once the picture has built up', async () => {
    await everyNaming(1, async (ids) => {
      const o = await chooseRooms(l, [['yard', 'large']]);
      console.log(`how many rooms, the yard alone (${ids.join('')}): ${o.choice} after ${o.days} days`);
      expect(o.choice).toBe('three');
    });
  });

  it('has an answer in the pictures for each option: one, two and three rooms give one, two and three crossings', async () => {
    const [a, b, c] = l.secrets;
    const truths: [string, Body[]][] = [['one', [c!]], ['two', [a!, c!]], ['three', [a!, b!, c!]]];
    await everyNaming(2, async (ids) => {
      for (const [name, secrets] of truths) {
        const o = await chooseRooms({ ...l, secrets }, both, { seed: levelSeed(l.id) });
        console.log(`how many rooms ${ids.join('')}, ${name} hidden: the analyst answers ${o.choice} after ${o.days} days`);
        expect(o.choice, `${ids.join('')}: ${o.log.join(' / ')}`).toBe(name);
      }
    });
  });

  it('does not count chance: with nothing hidden, no crossing is counted twice in a row, on eight seeds and both namings', async () => {
    let worst = 0;
    await everyNaming(2, async () => {
      for (const seed of [...seedsOf(l.id), ...[4, 5, 6, 7].map((k) => levelSeed(`${l.id}:${k}`))]) {
        const s = await Session.open({ ...l, secrets: [] }, both, { seed });
        let previous = 0;
        for (const d of [1, 2, 4, 8, 16, 32]) {
          const count = crossingPoints(await s.runTo(d), s.site).length;
          worst = Math.max(worst, Math.min(count, previous));
          previous = count;
        }
        s.dispose();
      }
    });
    console.log(`how many rooms, nothing hidden: the largest crossing count seen at two looks in a row is ${worst}`);
    expect(worst).toBe(0);
  });
});

describe('11 Thick rock, patient count (the count rate sets the time)', () => {
  const l = level('thick-rock');
  const views = { views: 2, agreeM: 4, stableM: 3 } as const;

  it('is found by two large telescopes in weeks, whichever is A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await locateWithViews(l, pair('queen', 'gallery', 'large'), views, { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct, note: `error ${o.judgement.distanceM?.toFixed(1)} m` });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });

  it('takes standard telescopes about four times as long, as the area says', async () => {
    await everyNaming(2, async (ids) => {
      const large = await locateWithViews(l, pair('queen', 'gallery', 'large'), views);
      const standard = await locateWithViews(l, pair('queen', 'gallery', 'standard'), views);
      console.log(`thick rock ${ids.join('')}: large ${large.days} days, standard ${standard.days} days`);
      expect(large.judgement.correct && standard.judgement.correct).toBe(true);
      expect(standard.days! / large.days!).toBeGreaterThanOrEqual(3);
      expect(standard.detectorDays!).toBeGreaterThan(l.parDetectorDays);
    });
  });

  it('shows the patch in both pictures only after weeks, and in all of them by a month, as the hint says', async () => {
    const lines: string[] = [];
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const s = await Session.open(l, pair('queen', 'gallery', 'large'), { seed });
        const early = bestPeaks(await s.runTo(4), 1).size;
        const month = bestPeaks(await s.runTo(32), 1).size;
        lines.push(`${ids.join('')} seed ${seed}: pictures showing the patch (4 sigma or more) after 4 days ${early}, after 32 days ${month}`);
        s.dispose();
        expect(early, lines.join(' / ')).toBeLessThan(2);
        expect(month, lines.join(' / ')).toBe(2);
      }
    });
    console.log(`thick rock: ${lines.join(' / ')}`);
  });

  it('is much slower than the same chamber nearer the telescopes, which is the point', async () => {
    const near: LevelDef = { ...l, secrets: [box('summit-chamber', [-6, 54, -8], [4, 4, 4], 'air')] };
    await everyNaming(2, async (ids) => {
      const far = await locateWithViews(l, pair('queen', 'gallery', 'large'), views);
      const close = await locateWithViews(near, pair('queen', 'gallery', 'large'), views);
      console.log(`thick rock ${ids.join('')}: the chamber at 74 m takes ${far.days} days, at 54 m ${close.days}`);
      expect(close.days!).toBeLessThan(far.days!);
    });
  });
});

void ({} as Vec3);
