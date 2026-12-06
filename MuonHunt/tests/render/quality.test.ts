// The quality ladder and the page's `?quality=` setting (plan T04 follow-up 5).
import { describe, expect, it } from 'vitest';
import { parseQualitySetting, readSceneQuality } from '../../src/app/env';
import { LEVEL_COST, LEVEL_COUNT, LEVELS, PHONE_START } from '../../src/render/quality';

describe('quality ladder', () => {
  it('level 0 is the picture as it was before the governor: nothing given up', () => {
    expect(LEVELS[0]).toMatchObject({ ratio: 1, msaa: true, bloom: 1, steps: 1, muons: 1, shadowTaps: 12, sandDetail: true, cheapFilm: false });
  });

  it('has a cost for every level, falling, starting at 1', () => {
    expect(LEVEL_COST).toHaveLength(LEVEL_COUNT);
    expect(LEVEL_COST[0]).toBe(1);
    for (let i = 1; i < LEVEL_COST.length; i++) expect(LEVEL_COST[i]!).toBeLessThan(LEVEL_COST[i - 1]!);
  });

  it('never asks for more at a lower level than at the level above it, and keeps every canvas pixel count sane', () => {
    for (let i = 1; i < LEVELS.length; i++) {
      const a = LEVELS[i - 1]!;
      const b = LEVELS[i]!;
      expect(b.ratio).toBeLessThanOrEqual(a.ratio);
      expect(b.bloom).toBeLessThanOrEqual(a.bloom);
      expect(b.steps).toBeGreaterThanOrEqual(a.steps);
      expect(b.muons).toBeLessThanOrEqual(a.muons);
      expect(b.shadowTaps).toBeLessThanOrEqual(a.shadowTaps);
      if (!a.msaa) expect(b.msaa).toBe(false);
      if (!a.sandDetail) expect(b.sandDetail).toBe(false);
      if (a.cheapFilm) expect(b.cheapFilm).toBe(true);
    }
    for (const l of LEVELS) {
      expect(l.ratio).toBeGreaterThanOrEqual(0.5);
      expect(l.shadowTaps).toBeGreaterThanOrEqual(1);
      expect(l.shadowTaps).toBeLessThanOrEqual(12);
      expect(l.muons).toBeGreaterThan(0);
    }
  });

  it('the lower half draws at less than the full ratio, and a phone begins one level down, inside the ladder', () => {
    expect(LEVELS.at(-1)!.ratio).toBeLessThan(1);
    expect(PHONE_START).toBe(1);
    expect(PHONE_START).toBeLessThan(LEVEL_COUNT);
  });
});

describe('?quality= setting', () => {
  it('reads low, high and auto; anything else is auto', () => {
    expect(parseQualitySetting('?quality=low')).toBe('low');
    expect(parseQualitySetting('?quality=HIGH')).toBe('high');
    expect(parseQualitySetting('?quality=auto')).toBe('auto');
    expect(parseQualitySetting('')).toBe('auto');
    expect(parseQualitySetting('?quality=ultra')).toBe('auto');
    expect(parseQualitySetting('?x=1&quality=low')).toBe('low');
  });

  const win = (search: string, coarse: boolean, innerWidth: number) =>
    ({ location: { search }, innerWidth, matchMedia: () => ({ matches: coarse }) }) as unknown as Parameters<typeof readSceneQuality>[0];

  it('auto on a desktop: the high build, the governor, starting at the top', () => {
    expect(readSceneQuality(win('', false, 1920))).toEqual({ quality: 'high', adapt: 'auto', phone: false, setting: 'auto' });
  });

  it('auto on a phone: the low build, the governor, one level down', () => {
    expect(readSceneQuality(win('', true, 390))).toEqual({ quality: 'low', adapt: 'auto', phone: true, setting: 'auto' });
    expect(readSceneQuality(win('?quality=auto', false, 600))).toMatchObject({ quality: 'low', adapt: 'auto', phone: true });
  });

  it('high stays at the top and low stays at the bottom, whatever the device', () => {
    expect(readSceneQuality(win('?quality=high', true, 390))).toEqual({ quality: 'high', adapt: 'top', phone: false, setting: 'high' });
    expect(readSceneQuality(win('?quality=low', false, 1920))).toEqual({ quality: 'low', adapt: 'floor', phone: false, setting: 'low' });
  });

  it('survives a window with no location', () => {
    const bare = { innerWidth: 1920, matchMedia: () => ({ matches: false }) } as unknown as Parameters<typeof readSceneQuality>[0];
    expect(readSceneQuality(bare).adapt).toBe('auto');
  });
});
