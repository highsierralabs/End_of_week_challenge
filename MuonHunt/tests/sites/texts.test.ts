// The words a visitor reads must agree with the controls and the numbers in the level data:
// sizes on offer, pad labels and their order, what is switched on by default, the heights and
// distances the hints give. A hint that disagrees with the level is a defect (plan T03).
import { describe, expect, it } from 'vitest';
import type { Body, LevelDef, Vec3 } from '../../src/contracts';
import { LEVELS, SITES, dailyLevel } from '../../src/sites';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;
const all: LevelDef[] = [...LEVELS, dailyLevel('2026-12-05')];
const texts = (l: LevelDef): string[] => [l.title, l.goal, l.lesson, ...l.briefing, ...l.hints];
const centre = (b: Body): Vec3 => {
  const s = b.shape;
  if (s.kind === 'box' || s.kind === 'ellipsoid') return s.center;
  if (s.kind === 'cylinder') return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2];
  throw new Error('no centre');
};
const secret = (l: LevelDef, id: string): Body => l.secrets.find((b) => b.id === id)!;

describe('text against controls', () => {
  it('never asks a visitor to switch on what is on by default (the sight lines)', () => {
    for (const l of all) for (const t of texts(l)) expect(/(turn|switch) on the sight lines/i.test(t), `${l.id}: ${t}`).toBe(false);
  });
  it('names a size of telescope only when the level offers it', () => {
    for (const l of all) {
      for (const t of texts(l)) {
        for (const size of ['small', 'standard', 'large'] as const) {
          if (new RegExp(`\\b${size} telescope`, 'i').test(t)) expect(l.sizes, `${l.id}: ${t}`).toContain(size);
        }
      }
    }
  });
  it('level 4 says which telescopes fit the passage, and offers exactly those', () => {
    const l = level('narrow-passage');
    expect(l.sizes).toEqual(['small', 'standard']);
    expect(l.briefing.join(' ')).toMatch(/small and standard telescopes fit, the large one does not/);
  });
  it('the daily hunt does not mention a size it does not offer', () => {
    const d = dailyLevel('2026-12-05');
    expect(d.sizes).toEqual(['standard']);
    expect(texts(d).join(' ')).not.toMatch(/large/i);
  });
  it('calls the picture "excess", the way the game labels it, and not the code word', () => {
    for (const l of all) for (const t of texts(l)) expect(/\bsigma picture\b/i.test(t), `${l.id}: ${t}`).toBe(false);
  });
  it('allows as many telescopes as the text says', () => {
    expect(level('sealed-vault').briefing.join(' ')).toMatch(/two telescopes/);
    expect(level('sealed-vault').maxDetectors).toBe(2);
    expect(dailyLevel('2026-12-05').briefing.join(' ')).toMatch(/up to three telescopes/);
    expect(dailyLevel('2026-12-05').maxDetectors).toBe(3);
    expect(level('test-block').maxDetectors).toBe(1);
    expect(level('how-far-up').maxDetectors).toBe(2);
  });
});

describe('text against the level data', () => {
  it('level 1: the room is where the hints say (18 m up, 4 m east, 3 m north)', () => {
    const [x, y, z] = centre(secret(level('test-block'), 'room'));
    expect([x, y, -z]).toEqual([4, 18, 3]);
    expect(level('test-block').goal).toContain('18 m');
    expect(level('test-block').hints.join(' ')).toContain('18 m up, about 4 m east and 3 m north');
  });
  it('level 3 and the daily region: "about 55 m above the base", "west of the passages, a little north"', () => {
    const [x, y, z] = centre(secret(level('how-far-up'), 'upper-chamber'));
    expect(y).toBe(55);
    expect(x).toBeLessThan(7);
    expect(z).toBeLessThan(0);
    expect(dailyLevel('2026-12-05').hints.join(' ')).toContain('higher than 50 m above the base');
  });
  it('level 4: "about 23 m up and just inside the north face"', () => {
    const [, y, z] = centre(secret(level('narrow-passage'), 'north-corridor'));
    expect(y).toBe(23);
    // the north face at that height is at z = -115 * (1 - 23 / 139) = -96; the corridor starts inside it
    expect(z - 4.5).toBeGreaterThan(-96);
    expect(z - 4.5).toBeLessThan(-90);
  });
  it('level 4: "about 12 m apart along one north-south line"', () => {
    const pads = ['desc-high', 'desc-low'].map((id) => SITES.pyramid.pads.find((p) => p.id === id)!);
    expect(pads[0]!.position[0]).toBe(pads[1]!.position[0]);
    expect(Math.abs(pads[0]!.position[2] - pads[1]!.position[2])).toBe(12);
  });
  it('level 6: the stope is 20 m up and about 60 m in from the portal; the pads are listed from the portal inwards, with their distances', () => {
    const l = level('lost-stope');
    const [x, y] = centre(secret(l, 'lost-stope'));
    const portal = 75; // the east end of the drift
    expect(y).toBe(20);
    expect(Math.abs(portal - x - 60)).toBeLessThanOrEqual(2);
    expect(l.hints.join(' ')).toContain('about 60 m in from the portal');
    expect(l.briefing.join(' ')).toContain('listed from the portal inwards');
    const mine = SITES.mine;
    const inward = (id: string): number => portal - mine.pads.find((p) => p.id === id)!.position[0];
    // every drift pad's label gives its distance, and the order of the list is the order along the drift
    const distances = ['adit', 'mouth', 'junction', 'crosscut', 'face'].map((id) => {
      const label = mine.pads.find((p) => p.id === id)!.label;
      const n = Number(/(\d+) m in/.exec(label)?.[1]);
      expect(n, label).toBe(inward(id));
      return n;
    });
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    const order = (ids: string[]): string[] => mine.pads.map((p) => p.id).filter((id) => ids.includes(id));
    expect(order(l.pads)).toEqual(l.pads);
    // the hint's pair: 45 m and 63 m in, which are the junction and the crosscut, close enough to share the stope
    expect(l.hints.join(' ')).toContain('45 m and 63 m in from the portal');
    expect(inward('junction')).toBe(45);
    expect(inward('crosscut')).toBe(63);
  });
  it('level 8: the cask is "about 4.5 m up on the Height slider", in the third bay from the west, on the south side', () => {
    const l = level('sealed-vault');
    const [x, y, z] = centre(secret(l, 'cask'));
    expect(Math.abs(y - 4.5)).toBeLessThan(0.3);
    expect(x).toBeGreaterThan(0.5); // third of the four bays, which span -12.5 to 12.5
    expect(x).toBeLessThan(6);
    expect(z).toBeGreaterThan(0);
    expect(l.hints.join(' ')).toContain('4.5 m up on the Height slider');
  });
  it('level 8: the pair the last hint names are the pads that see the cask from opposite sides', () => {
    const [cx] = centre(secret(level('sealed-vault'), 'cask'));
    const pads = SITES.vault.pads;
    const west = pads.find((p) => p.id === 'duct-3')!.position[0];
    const under = pads.find((p) => p.id === 'duct-4')!.position[0];
    expect(west).toBeLessThan(cx);
    expect(under).toBeGreaterThan(cx);
    expect(pads.find((p) => p.id === 'duct-3')!.label).toMatch(/wall between bays 2 and 3/);
    expect(pads.find((p) => p.id === 'duct-4')!.label).toMatch(/under bay 3/);
    expect(level('sealed-vault').hints.join(' ')).toMatch(/under the wall west of that bay and the other under the bay itself/);
  });
  it('level 2: the options split the sky the way the picture does (top north, right west)', () => {
    const labels = (level('big-void').answer as { options: { label: string }[] }).options.map((o) => o.label).join(' | ');
    expect(labels).toMatch(/north/);
    expect(labels).toMatch(/south/);
    expect(labels).toMatch(/west/);
  });
});
