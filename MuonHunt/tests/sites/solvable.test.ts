// Every level is solved by a scripted analyst (tests/sites/analyst.ts) that uses only what the game
// shows, within the level's par, and the answers a hasty visitor would give are checked to differ
// where a level promises they do. Seeds: the level's own (FNV-1a of its id, which is what the game
// uses) and three more, so a lucky draw cannot carry a level. Names: the counts depend on the name
// of the telescope, and the game calls them A, B, ... (the first free letter), so each level is
// solved under every naming a player can get: A then B, B then A (after removing and placing one
// again), and a lone telescope that is A or B.
import { describe, expect, it } from 'vitest';
import { SIGNAL_SIGMA, type Body, type LevelDef } from '../../src/contracts';
import { SPOT_SIGMA } from '../../src/analysis';
import { LEVELS, SITES, dailyLevel } from '../../src/sites';
import { box } from '../../src/sites/shapes';
import {
  Session, bestPeaks, chooseDirection, choosePipe, compass, distancesToTarget, everyNaming, levelSeed, locateAtHeight, locateWithViews, surveyReport,
  type LocateRules, type Setup,
} from './analyst';
import { expectSolvedEverywhere, pair, seedsOf, type Run } from './support';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;

const locateRun = async (l: LevelDef, setup: Setup, rules: LocateRules, seed: number): Promise<Run> => {
  const o = await locateWithViews(l, setup, rules, { seed });
  return { days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct, note: `error ${o.judgement.distanceM?.toFixed(1)} m${o.judgement.precise ? ', precise' : ''}` };
};
const views = { views: 2, agreeM: 4, stableM: 3 } as const;

describe('1 The hidden room (one telescope and the height from the drawings)', () => {
  const l = level('test-block');
  // the goal says: middle 18 m above the ground
  const run = async (seed: number): Promise<Run> => {
    const o = await locateAtHeight(l, [['trench-mid', 'standard']], 18, { seed });
    return { days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct && o.judgement.precise, note: `error ${o.judgement.distanceM?.toFixed(2)} m` };
  };
  it('is found and placed precisely, whatever the telescope is called', async () => {
    const byNaming = await everyNaming(1, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) runs.push(await run(seed));
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('shows a patch after one day and a clearly stronger one after a week', async () => {
    const s = await Session.open(l, [['trench-mid', 'standard']]);
    const one = bestPeaks(await s.runTo(1), 1, 0).get('A')!.sigma;
    const week = bestPeaks(await s.runTo(7), 1, 0).get('A')!.sigma;
    console.log(`test block: ${one.toFixed(0)} sigma after 1 day, ${week.toFixed(0)} after 7`);
    expect(one).toBeGreaterThan(SIGNAL_SIGMA);
    expect(one).toBeLessThan(25);
    expect(week).toBeGreaterThan(2 * one);
    s.dispose();
  });
});

describe('2 The big void (direction from one telescope)', () => {
  const l = level('big-void');
  it('is answered "north", and the answer is decidable, whatever the telescope is called', async () => {
    const byNaming = await everyNaming(1, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await chooseDirection(l, [['queen', 'standard']], { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.correct, note: String(o.choice) });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('puts the streak well clear of the other answers, and nothing opposite', async () => {
    const s = await Session.open(l, [['queen', 'standard']]);
    const state = await s.runTo(16);
    const peak = bestPeaks(state, 1, SPOT_SIGMA).get('A')!;
    console.log(`big void after 16 days: ${peak.sigma.toFixed(1)} sigma at u ${peak.u.toFixed(2)}, v ${peak.v.toFixed(2)}`);
    expect(compass(peak.u, peak.v)).toBe('north');
    expect(peak.v).toBeGreaterThan(0.3);
    expect(Math.abs(peak.u)).toBeLessThan(0.5 * peak.v);
    s.dispose();
  });
  it('shows nothing yet after one day, so the first look is not the answer', async () => {
    await everyNaming(1, async () => {
      const s = await Session.open(l, [['queen', 'standard']]);
      expect(bestPeaks(await s.runTo(1), 1, SPOT_SIGMA).size).toBe(0);
      s.dispose();
    });
  });
});

describe('3 How far up? (two viewpoints)', () => {
  const l = level('how-far-up');
  it('is placed by two telescopes, whichever is called A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) runs.push(await locateRun(l, pair('queen', 'gallery', 'standard'), views, seed));
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('needs two: after a week one telescope offers no spot in the 3D picture, two offer one close to the chamber', async () => {
    const chamber = (l.secrets[0]!.shape as { center: [number, number, number] }).center;
    const lines: string[] = [];
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const spots: (number | null)[] = [];
        for (const setup of [[['queen', 'standard']], pair('queen', 'gallery', 'standard')] as Setup[]) {
          const s = await Session.open(l, setup, { seed });
          await s.runTo(8);
          const spot = (await s.reconstruct()).voidPeak;
          spots.push(spot ? Math.hypot(...spot.center.map((x, k) => x - chamber[k]!)) : null);
          s.dispose();
        }
        const show = (d: number | null | undefined): string => (d === null || d === undefined ? 'no spot' : `${d.toFixed(1)} m`);
        lines.push(`${ids.join('')} seed ${seed}: one telescope ${show(spots[0])}, two telescopes ${show(spots[1])}`);
        expect(spots[0], lines.join(' / ')).toBeNull();
        expect(spots[1], lines.join(' / ')).not.toBeNull();
        expect(spots[1]!, lines.join(' / ')).toBeLessThan(3.5);
      }
    });
    console.log(`how far up, after 8 days: ${lines.join(' / ')}`);
  });
});

describe('4 The narrow passage (a small target, two spots in one line)', () => {
  const l = level('narrow-passage');
  it('is placed by the 3D spot and the sight lines, with small or standard telescopes, whichever is called A', async () => {
    for (const size of ['small', 'standard'] as const) {
      const byNaming = await everyNaming(2, async () => {
        const runs: Run[] = [];
        for (const seed of seedsOf(l.id)) runs.push(await locateRun(l, pair('desc-high', 'desc-low', size), views, seed));
        return runs;
      });
      // par is from the best telescope the level offers, the standard one (the game's default); small is slower
      expectSolvedEverywhere(l, byNaming, size === 'standard', size === 'standard');
    }
  });
  it('lands the spot a few meters off the corridor, and says so: the two spots are nearly in one line', async () => {
    await everyNaming(2, async () => {
      const o = await locateWithViews(l, pair('desc-high', 'desc-low', 'small'), views, { seed: levelSeed(l.id) });
      const { surface } = distancesToTarget(l, o.claim!);
      console.log(`narrow passage: the spot is ${surface.toFixed(1)} m from the corridor (tolerance ${(l.answer as { toleranceM: number }).toleranceM} m)`);
      expect(surface).toBeGreaterThan(1);
      expect(surface).toBeLessThanOrEqual((l.answer as { toleranceM: number }).toleranceM);
    });
    // the two sight lines meet at a shallow angle
    const pads = ['desc-high', 'desc-low'].map((id) => SITES.pyramid.pads.find((p) => p.id === id)!);
    const target = (l.secrets[0]!.shape as { center: [number, number, number] }).center;
    const dir = pads.map((p) => {
      const d = [0, 1, 2].map((k) => target[k]! - p.position[k]!);
      const n = Math.hypot(d[0]!, d[1]!, d[2]!);
      return d.map((x) => x / n);
    });
    const angle = (Math.acos(dir[0]!.reduce((s, x, k) => s + x * dir[1]![k]!, 0)) * 180) / Math.PI;
    console.log(`narrow passage: the two sight lines meet at ${angle.toFixed(0)} degrees`);
    expect(angle).toBeLessThan(45);
  });
  it('keeps the confidence number for the end: on this level it does not lead to the corridor', () => {
    expect(l.meter).toBe('after');
  });
  it('shows a stripe after one day and a clearly stronger one after a week', async () => {
    const s = await Session.open(l, pair('desc-high', 'desc-low', 'small'));
    const one = Math.max(...[...bestPeaks(await s.runTo(1), 1, 0).values()].map((p) => p.sigma));
    const week = Math.max(...[...bestPeaks(await s.runTo(7), 1, 0).values()].map((p) => p.sigma));
    console.log(`narrow passage: ${one.toFixed(0)} sigma after 1 day, ${week.toFixed(0)} after 7`);
    expect(week).toBeGreaterThan(2 * one);
    s.dispose();
  });
});

describe('5 The rumor (nothing there; the weather)', () => {
  const l = level('rumor');
  const setup = pair('adit', 'mouth', 'large');
  /** days of the survey: par is in detector-days, two telescopes */
  const days = l.parDetectorDays / 2;
  /** the rumored chamber, as the prospector says: above the tunnel a little way in from the portal */
  const rumored: Body[] = [
    box('rumored-a', [60, 10, 5], [4, 3, 4], 'air'),
    box('rumored-b', [62, 9, -6], [4, 3, 4], 'air'),
  ];
  const baited = (body: Body): LevelDef => ({ ...l, secrets: [body], answer: { kind: 'locate', targetId: body.id, sign: 'void', toleranceM: 3, preciseM: 3 } });

  it('with the barometer on shows nothing at the same place from two viewpoints, and no 3D spot, for four seeds and either naming', async () => {
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const r = await surveyReport(l, setup, days, { seed, barometer: true });
        console.log(`rumor ${ids.join('')}, barometer on, ${days} days, seed ${seed}: sigma at most ${r.maxSigma.toFixed(1)}, ${r.peaks} peaks, spot ${r.spot}, crossing ${r.crossing}, overall ${r.overall.map((o) => `${o.id} ${(100 * o.excess).toFixed(3)}%`).join(' ')}`);
        expect(r.spot).toBe(false);
        expect(r.crossing).toBe(false);
        for (const o of r.overall) expect(Math.abs(o.z)).toBeLessThan(4);
      }
    });
  });

  it('with the barometer off, the real pressure record tips the picture where there is little rock', async () => {
    await everyNaming(2, async () => {
      const off = await surveyReport(l, setup, days, { barometer: false });
      const on = await surveyReport(l, setup, days, { barometer: true });
      console.log(`rumor, ${days} days: barometer off ${off.overall.map((o) => `${o.id} ${(100 * o.excess).toFixed(2)}% (z ${o.z.toFixed(0)})`).join(' ')}, sigma at most ${off.maxSigma.toFixed(1)}; on: sigma at most ${on.maxSigma.toFixed(1)}`);
      // the thin telescope (adit, 10 m of rock) leans a long way, the other less
      expect(off.overall[0]!.z).toBeGreaterThan(15);
      expect(off.overall[0]!.excess).toBeGreaterThan(0.002);
      expect(off.maxSigma).toBeGreaterThan(SIGNAL_SIGMA + 2);
      expect(on.maxSigma).toBeLessThan(SIGNAL_SIGMA + 1);
      // the leaning is a blip in each picture, not a body at one place in both
      expect(off.spot).toBe(false);
    });
  });

  it('would have found the rumored chamber in the same survey, so "nothing" means something', async () => {
    await everyNaming(2, async () => {
      for (const body of rumored) {
        const level = baited(body);
        const o = await locateWithViews(level, setup, views, { seed: levelSeed(l.id), barometer: true });
        console.log(`rumor, a chamber at ${JSON.stringify((body.shape as { center: number[] }).center)} would be found after ${o.days} days, error ${o.judgement.distanceM?.toFixed(1)} m`);
        expect(o.judgement.correct).toBe(true);
        expect(o.days!).toBeLessThanOrEqual(days / 2);
      }
    });
  });
});

describe('6 The lost stope (a cavity beside a body of ore)', () => {
  const l = level('lost-stope');
  it('is found by two small telescopes, whichever is called A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) runs.push(await locateRun(l, pair('junction', 'crosscut', 'small'), views, seed));
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('shows the ore as a deficit near the lens, so the sign separates the two', async () => {
    const s = await Session.open(l, pair('junction', 'crosscut', 'small'));
    await s.runTo(16);
    const recon = await s.reconstruct();
    const lens = l.secrets.find((b) => b.id === 'ore-lens')!;
    const c = (lens.shape as { center: [number, number, number] }).center;
    console.log(`lost stope: dense spot ${recon.densePeak?.center.map((x) => x.toFixed(1))}, lens at ${c}`);
    expect(recon.densePeak).not.toBeNull();
    expect(recon.densePeak!.value).toBeLessThan(0);
    expect(Math.hypot(...recon.densePeak!.center.map((x, k) => x - c[k]!))).toBeLessThan(6);
    expect(recon.voidPeak!.value).toBeGreaterThan(0);
    s.dispose();
  });
});

describe('7 Is the pipe open? (sideways, the weak plug)', () => {
  const l = level('open-pipe');
  it('is answered "open at the top and plugged lower down" by the large telescopes, whichever is called A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await choosePipe(l, pair('east', 'south', 'large'), { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.correct, note: String(o.choice) });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('is not given away by the first days: the open top is far stronger than the plug', async () => {
    const s = await Session.open(l, pair('east', 'south', 'standard'));
    const row: string[] = [];
    for (const d of [1, 8]) {
      await s.runTo(d);
      // the test value of a ball of the true size at the true place of each part
      const open = (await s.engine.hypothesis({ center: [0, 14, 0], radiusM: 4, sign: 'void' })).sigma;
      const plug = (await s.engine.hypothesis({ center: [0, 5, 0], radiusM: 4, sign: 'dense' })).sigma;
      row.push(`day ${d}: open ${open.toFixed(0)}, plug ${plug.toFixed(0)}`);
      expect(open).toBeGreaterThan(4 * plug);
    }
    console.log(`pipe, standard telescopes: ${row.join('; ')}`);
    // a visitor who stops at the first picture sees only the open top
    s.dispose();
    const hasty = await choosePipe(l, pair('east', 'south', 'standard'), { looks: 1 });
    console.log(`pipe, hasty visitor with standard telescopes: "${hasty.choice}" after ${hasty.days} days`);
    expect(hasty.correct).toBe(false);
  });
});

describe('8 What is in the vault? (the cask and its decoy)', () => {
  const l = level('sealed-vault');
  it('is found by two small telescopes placed to cover all four bays, with the height the hint gives, whichever is called A', async () => {
    const byNaming = await everyNaming(2, async () => {
      const runs: Run[] = [];
      for (const seed of seedsOf(l.id)) {
        const o = await locateAtHeight(l, pair('duct-2', 'duct-4', 'small'), 4.5, { seed });
        runs.push({ days: o.days, detectorDays: o.detectorDays, correct: o.judgement.correct && o.judgement.precise, note: `error ${o.judgement.distanceM?.toFixed(2)} m` });
      }
      return runs;
    });
    expectSolvedEverywhere(l, byNaming);
  });
  it('is also placed in 3D by the one pair that has both telescopes on it, the pair the hint names', async () => {
    // duct-3 (under the wall west of bay 3) and duct-4 (under bay 3) see the cask from opposite sides
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const o = await locateWithViews(l, pair('duct-3', 'duct-4', 'small'), views, { seed });
        console.log(`vault duct-3 + duct-4 (${ids.join('')}): ${o.days} days, error ${o.judgement.distanceM?.toFixed(2)} m`);
        expect(o.judgement.correct).toBe(true);
        expect(o.judgement.precise).toBe(true);
        expect(o.detectorDays!).toBeLessThanOrEqual(l.parDetectorDays);
      }
    });
  });
  it('offers no 3D spot where only one telescope sees the cask (the pad that scans all four bays)', async () => {
    await everyNaming(2, async (ids) => {
      const o = await locateWithViews(l, pair('duct-2', 'duct-4', 'small'), { views: 1, agreeM: 4, stableM: 3 }, { seed: levelSeed(l.id) });
      console.log(`vault duct-2 + duct-4 (${ids.join('')}): 3D spot ${o.claim ? 'offered' : 'not offered'} (the radiographs and the height do the work)`);
      expect(o.claim).toBeNull();
    });
    // the hint's 3D pair is what the text names
    expect(l.hints.some((h) => h.includes('opposite sides'))).toBe(true);
  });
  it('leaves the stack of concrete a fair decoy: seen, and clearly weaker than the cask', async () => {
    await everyNaming(2, async () => {
      const s = await Session.open(l, pair('duct-2', 'duct-4', 'small'));
      const state = await s.runTo(4);
      const peaks = [...bestPeaks(state, -1, 0).values()].sort((a, b) => b.sigma - a.sigma);
      console.log(`vault after 4 days: dense peaks ${peaks.map((p) => `${p.detectorId} ${p.sigma.toFixed(0)}`).join(', ')}`);
      expect(peaks).toHaveLength(2);
      expect(peaks[1]!.sigma).toBeGreaterThan(SIGNAL_SIGMA);
      expect(peaks[0]!.sigma).toBeGreaterThan(3 * peaks[1]!.sigma);
      s.dispose();
    });
  });
  it('shows the cask after one day and a clearly stronger one after a week', async () => {
    const s = await Session.open(l, pair('duct-2', 'duct-4', 'small'));
    const one = Math.max(...[...bestPeaks(await s.runTo(1), -1, 0).values()].map((p) => p.sigma));
    const week = Math.max(...[...bestPeaks(await s.runTo(7), -1, 0).values()].map((p) => p.sigma));
    console.log(`vault: ${one.toFixed(0)} sigma after 1 day, ${week.toFixed(0)} after 7`);
    expect(week).toBeGreaterThan(2 * one);
    s.dispose();
  });
});

describe('daily hunt', () => {
  const dates = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 11, 5 + 7 * i)).toISOString().slice(0, 10));
  // up to three telescopes may be placed, so a pair can be called any two of A, B, C, in either order
  const pairs = ['A', 'B', 'C'].flatMap((a) => ['A', 'B', 'C'].filter((b) => b !== a).map((b) => [a, b]));
  it('is solved by the analyst on ten different dates, most within par, with any two telescopes of three', async () => {
    for (const ids of pairs) {
      let within = 0;
      const lines: string[] = [];
      for (const date of dates) {
        const l = dailyLevel(date);
        const o = await locateWithViews(l, pair('queen', 'gallery', 'standard'), views, { seed: levelSeed(l.id), ids });
        lines.push(`${date}: ${o.days} days, ${o.detectorDays} detector-days (par ${l.parDetectorDays}), error ${o.judgement.distanceM?.toFixed(1)} m ${o.judgement.correct ? 'right' : 'WRONG'}`);
        expect(o.judgement.correct, `${ids.join(',')}: ${lines.join(' / ')}`).toBe(true);
        if (o.detectorDays! <= l.parDetectorDays) within++;
      }
      console.log(`daily, telescopes ${ids.join(',')}: ${within} of 10 within par ${dailyLevel(dates[0]!).parDetectorDays}`);
      expect(within, `${ids.join(',')}: ${lines.join(' / ')}`).toBeGreaterThanOrEqual(6);
    }
  });
  it('is solved with all three telescopes too (queen, gallery, king), on every date', async () => {
    for (const date of dates) {
      const l = dailyLevel(date);
      const o = await locateWithViews(l, [['queen', 'standard'], ['gallery', 'standard'], ['king', 'standard']], views, { seed: levelSeed(l.id), ids: ['A', 'B', 'C'] });
      expect(o.judgement.correct, `${date}: ${o.log.join(' / ')}`).toBe(true);
    }
  });
});
