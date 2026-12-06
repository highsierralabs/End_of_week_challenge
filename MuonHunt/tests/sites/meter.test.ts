// The live confidence number (meter: 'live') must not mislead. A visitor who drags the marker to
// make it as large as it will go (east, north, height and size, as the sliders allow) has to end
// at the target, within the level's tolerance, or the level must not show the number live. Level
// 5 (nothing hidden) shows it live and is held to "no number worth reading"; levels 1, 3 and 4
// keep it for the result screen, and the tests below say why.
//
// "Visitor-like" is `climbMeter` in analyst.ts: coordinate steps of 8, 4, 2, 1 and 0.5 m over the
// three positions and the radius, inside the analysis box and the size range the game offers.
// A random place in a large box mostly lies on a flat stretch where the number is about 0 and has
// no slope, so the climbs that count are those that end on a number worth reading (SPOT_SIGMA or
// more); half the starts lie on the drawn sight lines, where a visitor following the beams
// would put the marker.
import { describe, expect, it } from 'vitest';
import type { ExposureState, LevelDef, Vec3 } from '../../src/contracts';
import { SPOT_SIGMA, triangulate } from '../../src/analysis';
import { LEVELS, SITES } from '../../src/sites';
import {
  Session, bestPeaks, climbMeter, distancesToTarget, everyNaming, levelSeed, rng, surveyReport, type Marker, type Setup,
} from './analyst';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;
const seedsOf = (id: string, n = 3): number[] => [levelSeed(id), ...Array.from({ length: n - 1 }, (_, k) => levelSeed(`${id}:${k + 1}`))];
const tolerance = (l: LevelDef): number => (l.answer as { toleranceM: number }).toleranceM;
const STARTS = 20;

/** A start in the box; every other one on a sight line of the strongest peak, 10 to 50 m out. */
function start(k: number, r: () => number, min: Vec3, max: Vec3, state: ExposureState, lockedY?: number): Marker {
  const center = [0, 1, 2].map((a) => min[a]! + r() * (max[a]! - min[a]!)) as Vec3;
  const radiusM = 1 + 4 * r();
  const peak = state.peaks.filter((p) => p.sign === 1)[0];
  if (k % 2 === 1 && peak) {
    const t = 10 + 40 * r();
    center[0] = peak.origin[0] + t * peak.direction[0];
    center[1] = peak.origin[1] + t * peak.direction[1];
    center[2] = peak.origin[2] + t * peak.direction[2];
  }
  if (lockedY !== undefined) center[1] = lockedY;
  return { center, radiusM };
}

interface Tally { readable: number; right: number; best: { sigma: number; surface: number } }

async function climbs(l: LevelDef, setup: Setup, days: number, seed: number, options: { lockedY?: number } = {}): Promise<Tally & { session: Session }> {
  const s = await Session.open(l, setup, { seed });
  const state = await s.runTo(days);
  const { min, max } = s.site.analysis;
  const r = rng(seed);
  const tally: Tally = { readable: 0, right: 0, best: { sigma: -Infinity, surface: Infinity } };
  for (let k = 0; k < STARTS; k++) {
    const c = await climbMeter(s.engine, s.site, start(k, r, min, max, state, options.lockedY), 1, { lockHeight: options.lockedY !== undefined });
    const d = distancesToTarget(l, c.center);
    if (c.sigma >= SPOT_SIGMA) {
      tally.readable++;
      if (d.surface <= tolerance(l)) tally.right++;
    }
    if (c.sigma > tally.best.sigma) tally.best = { sigma: c.sigma, surface: d.surface };
  }
  return { ...tally, session: s };
}

describe('which levels show the number live', () => {
  it('is level 5 only; every level with a marker target keeps it for the result', () => {
    expect(LEVELS.filter((l) => l.meter === 'live').map((l) => l.id)).toEqual(['rumor']);
    for (const l of LEVELS) if (l.answer.kind === 'locate') expect(l.meter, l.id).toBe('after');
  });
  it('is not mentioned as a live guide in the texts of levels that do not show it', () => {
    for (const l of LEVELS.filter((x) => x.meter === 'after')) {
      for (const text of [...l.briefing, ...l.hints, l.goal]) {
        expect(/confidence number is largest|marker.*confidence number|live confidence/i.test(text), `${l.id}: ${text}`).toBe(false);
      }
    }
  });
});

describe('level 5: nothing hidden', () => {
  const l = level('rumor');
  const setup: Setup = [['adit', 'large'], ['mouth', 'large']];
  it('gives no number worth reading with the barometer on, however the marker is moved, and a large one with it off', async () => {
    await everyNaming(2, async (ids) => {
      const lines: string[] = [];
      const worsts: number[] = [];
      for (const barometer of [true, false]) {
        let worst = 0;
        for (const seed of seedsOf(l.id)) {
          const s = await Session.open(l, setup, { seed, barometer });
          const state = await s.runTo(l.parDetectorDays / 2);
          const { min, max } = s.site.analysis;
          const r = rng(seed);
          for (let k = 0; k < STARTS; k++) {
            const c = await climbMeter(s.engine, s.site, start(k, r, min, max, state), 1);
            worst = Math.max(worst, c.sigma);
          }
          s.dispose();
        }
        lines.push(`telescopes ${ids.join(',')}, barometer ${barometer ? 'on' : 'off'}: the largest number found in ${STARTS} climbs on each of three seeds is ${worst.toFixed(1)} sigma`);
        worsts.push(worst);
      }
      console.log(`level 5:\n${lines.join('\n')}`);
      // with the correction on, chance alone gives less than a number worth reading;
      // without it the weather can give a large one: that is the level's point
      expect(worsts[0]!, lines.join('\n')).toBeLessThan(SPOT_SIGMA);
      expect(worsts[1]!, lines.join('\n')).toBeGreaterThan(worsts[0]!);
    });
  });
  it('shows a lean in the pictures with the barometer off', async () => {
    await everyNaming(2, async () => {
      const off = await surveyReport(l, setup, l.parDetectorDays / 2, { barometer: false });
      expect(off.overall[0]!.z).toBeGreaterThan(15);
    });
  });
});

describe('why levels 1, 3 and 4 do not show the number live', () => {
  it('level 1: with the height kept at 18 m every readable climb ends in the room; with it let go, some do not', async () => {
    const l = level('test-block');
    const setup: Setup = [['trench-mid', 'standard']];
    const lines: string[] = [];
    let strayed = 0;
    await everyNaming(1, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const free = await climbs(l, setup, l.parDetectorDays, seed);
        free.session.dispose();
        const kept = await climbs(l, setup, l.parDetectorDays, seed, { lockedY: 18 });
        kept.session.dispose();
        lines.push(`telescope ${ids.join('')}, seed ${seed}: height free ${free.right}/${free.readable} readable climbs end in the room; height kept ${kept.right}/${kept.readable}`);
        expect(kept.right, lines.join('\n')).toBe(kept.readable);
        expect(kept.best.surface, lines.join('\n')).toBeLessThanOrEqual(tolerance(l));
        strayed += free.readable - free.right;
      }
    });
    console.log(`level 1:\n${lines.join('\n')}`);
    expect(strayed, lines.join('\n')).toBeGreaterThan(0);
  });
  it('level 3: the largest number is on the chamber, but smaller peaks of it lie elsewhere and catch some climbs', async () => {
    const l = level('how-far-up');
    const setup: Setup = [['queen', 'standard'], ['gallery', 'standard']];
    const lines: string[] = [];
    let caught = 0;
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const t = await climbs(l, setup, l.parDetectorDays / 2, seed);
        t.session.dispose();
        lines.push(`telescopes ${ids.join(',')}, seed ${seed}: best ${t.best.sigma.toFixed(1)} sigma, ${t.best.surface.toFixed(1)} m from the chamber; ${t.right}/${t.readable} readable climbs end in it`);
        expect(t.best.surface, lines.join('\n')).toBeLessThanOrEqual(tolerance(l));
        caught += t.readable - t.right;
      }
    });
    console.log(`level 3:\n${lines.join('\n')}`);
    expect(caught, lines.join('\n')).toBeGreaterThan(0);
  });
  it('level 3: the 3D spot and the crossing of the sight lines do lead to the chamber', async () => {
    const l = level('how-far-up');
    const setup: Setup = [['queen', 'standard'], ['gallery', 'standard']];
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const s = await Session.open(l, setup, { seed });
        const state = await s.runTo(l.parDetectorDays / 2);
        const spot = (await s.reconstruct()).voidPeak;
        const peaks = [...bestPeaks(state, 1).values()];
        const crossing = peaks.length === 2 ? triangulate(peaks) : null;
        expect(spot, `${ids.join('')} seed ${seed}`).not.toBeNull();
        expect(crossing, `${ids.join('')} seed ${seed}`).not.toBeNull();
        for (const [name, at] of [['spot', spot!.center], ['crossing', crossing!.point]] as const) {
          expect(distancesToTarget(l, at).surface, `${ids.join('')} seed ${seed} ${name}`).toBeLessThanOrEqual(tolerance(l));
        }
        s.dispose();
      }
    });
  });
  it('level 4: climbs end on a ridge away from the corridor, nearly as high as the corridor itself', async () => {
    const l = level('narrow-passage');
    const setup: Setup = [['desc-high', 'standard'], ['desc-low', 'standard']];
    const lines: string[] = [];
    let caught = 0;
    await everyNaming(2, async (ids) => {
      for (const seed of seedsOf(l.id)) {
        const t = await climbs(l, setup, l.parDetectorDays / 2, seed);
        t.session.dispose();
        lines.push(`telescopes ${ids.join(',')}, seed ${seed}: best ${t.best.sigma.toFixed(1)} sigma, ${t.best.surface.toFixed(1)} m from the corridor; ${t.right}/${t.readable} readable climbs end in it`);
        caught += t.readable - t.right;
      }
    });
    console.log(`level 4:\n${lines.join('\n')}`);
    expect(caught, lines.join('\n')).toBeGreaterThan(0);
  });
});

describe('every site', () => {
  for (const site of Object.values(SITES)) {
    it(`${site.id}: pad labels are unique and say where the pad is`, () => {
      const labels = site.pads.map((p) => p.label);
      expect(new Set(labels).size).toBe(labels.length);
      for (const label of labels) expect(label.trim().length).toBeGreaterThan(3);
    });
  }
});
