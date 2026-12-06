// Every number the tour says, checked against the game's own model and level data, and the recipe it
// teaches (a line of sight plus the height from the drawings) followed on the real engine.
import { describe, expect, it } from 'vitest';
import type { Body } from '../../src/contracts';
import { createLocalEngine } from '../../src/engine/local';
import { seedFrom } from '../../src/game/store';
import { survivalAt } from '../../src/pages/skydata';
import { horizontalFlux } from '../../src/physics';
import { LEVELS, SITES } from '../../src/sites';
import { centerOf, distance3, patchPoint } from '../../src/tour/logic';
import { STEPS, TOUR_LEVEL, TOUR_PAD, TOUR_ROOM_HEIGHT_M } from '../../src/tour/steps';

const level = LEVELS.find((l) => l.id === TOUR_LEVEL)!;
const site = SITES[level.siteId];
const caption = (id: string): string => STEPS.find((s) => s.id === id)!.text.replace(/ /g, ' ');
const hostBox = (site.known[0] as Body).shape as { kind: 'box'; size: [number, number, number] };

describe('what the captions claim', () => {
  it('about one muon a minute through each square centimeter, at the block\'s altitude', () => {
    const perMinute = (horizontalFlux(site.altitudeM) * 60) / 1e4;
    expect(perMinute).toBeGreaterThan(0.7);
    expect(perMinute).toBeLessThan(1.1);
    expect(caption('rate')).toContain('About one muon a minute goes through each square centimeter');
  });

  it('more than 200,000 a second over the roof, and not wildly more', () => {
    expect(hostBox.kind).toBe('box');
    const roof = hostBox.size[0] * hostBox.size[2];
    const perSecond = horizontalFlux(site.altitudeM) * roof;
    expect(perSecond).toBeGreaterThan(200_000);
    expect(perSecond).toBeLessThan(300_000);
    expect(caption('rate')).toContain('more than 200,000 a second');
  });

  it('1 muon in 15 through 30 m of the stone and about 1 in 150 through 100 m, straight up', () => {
    const through = (m: number): number => 1 / survivalAt(0, m * 220, site.altitudeM);
    expect(through(30)).toBeGreaterThan(12);
    expect(through(30)).toBeLessThan(18);
    expect(through(100)).toBeGreaterThan(120);
    expect(through(100)).toBeLessThan(180);
    expect(caption('rock')).toContain('30 m of this stone lets about 1 in 15 pass');
    expect(caption('rock')).toContain('100 m about 1 in 150');
    // the block's stone is the 2.2 g/cm3 the survival curve was built for
    expect(site.known.find((b) => b.id === 'block')?.material).toBe('limestone');
  });

  it('the block is 40 m wide and 30 m high, with a trench and a hidden room', () => {
    expect(hostBox.size[0]).toBe(40);
    expect(hostBox.size[1]).toBe(30);
    expect(caption('block')).toContain('40 m wide and 30 m high');
    expect(level.secrets.length).toBe(1);
    expect(site.known.some((b) => b.id === 'trench' && b.material === 'air')).toBe(true);
  });

  it('level 1 puts the room 18 m up and says so, and the tour uses that height', () => {
    expect(centerOf(level.secrets[0])![1]).toBe(TOUR_ROOM_HEIGHT_M);
    expect(level.goal).toContain(`${TOUR_ROOM_HEIGHT_M} m`);
    expect(caption('dig')).toContain(`${TOUR_ROOM_HEIGHT_M} m`);
  });

  it('the telescope stands on a pad of the trench that level 1 allows', () => {
    const pad = site.pads.find((p) => p.id === TOUR_PAD)!;
    expect(pad).toBeTruthy();
    expect(level.pads).toContain(TOUR_PAD);
    expect(level.maxDetectors).toBeGreaterThanOrEqual(1);
    expect(pad.position[1]).toBeLessThan(1);
    expect(pad.kind).toBe('passage');
  });

  it('the old drawings step is a fact of level 1, not of the tour: the goal gives the height', () => {
    expect(level.answer.kind).toBe('locate');
    // the level states the room's height (the tour shows the same number); whether its confidence meter
    // is live or held back until the dig is the level designer's choice and not the tour's concern
    expect(level.goal).toMatch(/\d+(\.\d+)? m above the ground/);
  });
});

describe('the recipe the tour shows, on the real engine', () => {
  it('a day then a week of counting with the trench telescope: the strongest line of sight, taken to 18 m, lands on the room', async () => {
    const engine = createLocalEngine();
    await engine.configure({ site, secrets: level.secrets, seed: seedFrom(level.id), weather: level.weather, barometer: true });
    const pad = site.pads.find((p) => p.id === TOUR_PAD)!;
    await engine.setPlacements([{ id: 'A', padId: pad.id, position: [...pad.position], azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: 'standard' }]);
    const room = centerOf(level.secrets[0])!;
    const results: string[] = [];
    let state = await engine.expose(1);
    // after a day there is already a line, and after a week it is as the tour shows
    const dayPatch = patchPoint(state.peaks, TOUR_ROOM_HEIGHT_M);
    results.push(`day 1: ${dayPatch ? distance3(dayPatch, room).toFixed(2) : 'no line'} m`);
    expect(state.peaks.some((p) => p.sign > 0)).toBe(true);
    state = await engine.expose(6);
    expect(state.images[0]!.days).toBe(7);
    const weekPatch = patchPoint(state.peaks, TOUR_ROOM_HEIGHT_M);
    expect(weekPatch, results.join('; ')).not.toBeNull();
    const off = distance3(weekPatch!, room);
    results.push(`day 7: ${off.toFixed(2)} m`);
    // the level counts a marker within 1.5 m of the room as right, and the tour shows the number
    expect(off, results.join('; ')).toBeLessThan(1.5);
    engine.dispose();
  }, 60_000);
});
