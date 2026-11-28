import { describe, expect, it } from 'vitest';
import { findBlocks, plan, weaveProfile, samplePicture } from '../../src/core/profile';
import { floats, problems } from '../../src/core/draft';
import { hangs } from '../../src/core/fabric';
import { yarn } from '../../src/core/yarns';

const Y = { light: yarn('cotton', 'natural'), dark: yarn('wool', 'indigo'), tabby: yarn('cotton', 'natural') };

describe('block profiles', () => {
  it('finds one block per distinct column', () => {
    const b = findBlocks(samplePicture());
    expect(b.count).toBe(4);
    expect(b.columns).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
  });
  it('knows what each structure can weave', () => {
    const b = findBlocks(samplePicture());
    expect(plan(b, 'overshot').ok).toBe(false);
    expect(plan(b, 'summer-winter')).toMatchObject({ ok: true, shafts: 6 });
    expect(plan(b, 'double')).toMatchObject({ ok: true, shafts: 16 });
  });
  it('weaves the picture as summer and winter: floats of three at most, and it holds', () => {
    const { draft } = weaveProfile(samplePicture(), 'summer-winter', Y);
    expect(problems(draft!)).toEqual([]);
    expect(floats(draft!).longest).toBeLessThanOrEqual(3);
    expect(hangs(draft!).hangs).toBe(true);
  });
  it('weaves it as double weave, locked into one cloth', () => {
    const { draft } = weaveProfile(samplePicture(), 'double', Y);
    expect(problems(draft!)).toEqual([]);
    expect(hangs(draft!).hangs).toBe(true);
  });
  it('weaves a one-block-per-row picture as overshot', () => {
    const g = ['1100', '0011', '1100'].map((r) => [...r].map((c) => c === '1'));
    const { draft, plan: p } = weaveProfile(g, 'overshot', Y);
    expect(p.ok).toBe(true);
    expect(problems(draft!)).toEqual([]);
    expect(hangs(draft!).hangs).toBe(true);
  });
});
describe('overshot pictures with no spare block', () => {
  it('refuses an empty row when all four blocks are in use', () => {
    const g = ['1000', '0100', '0010', '0001', '0000'].map((r) => [...r].map((c) => c === '1'));
    const p = plan(findBlocks(g), 'overshot');
    expect(p.ok).toBe(false);
    expect(p.why).toMatch(/Row 5/);
  });
});