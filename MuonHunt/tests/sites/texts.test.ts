// The words a visitor reads must agree with the controls and the numbers in the level data:
// sizes on offer, pad labels and their order, what is switched on by default, the heights and
// distances the hints give. A hint that disagrees with the level is a defect (plan T03).
import { describe, expect, it } from 'vitest';
import { DETECTORS, type Body, type LevelDef, type Vec3 } from '../../src/contracts';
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

describe('chapter 2 text against the level data', () => {
  it('level 9: the door is 7 m east, 16 m north and 39 m up, the marker kinds are named as the game names them', () => {
    const l = level('sealed-door');
    const [x, y, z] = centre(secret(l, 'granite-door'));
    expect(Math.round(x)).toBe(7);
    expect(Math.round(-z)).toBe(16);
    expect(Math.round(y)).toBe(39);
    expect(l.hints.join(' ')).toContain('7 m east and 16 m north of the middle of the pyramid, and 39 m up');
    expect(l.briefing.join(' ')).toContain('"Something dense"');
    expect(l.briefing.join(' ')).toContain('"Empty space"');
    expect((l.answer as { sign: string }).sign).toBe('dense');
  });
  it('level 9: four spots are on offer, named as the hints name them', () => {
    const l = level('sealed-door');
    const pads = SITES.pyramid.pads;
    const get = (id: string) => pads.find((p) => p.id === id)!;
    expect(l.pads).toEqual(['queen', 'queen-north', 'corridor', 'gallery']);
    expect(l.briefing.join(' ')).toContain('Four spots are on offer');
    expect(get('queen').tiltDeg).toBe(0);
    expect(get('queen-north').tiltDeg).toBeGreaterThan(0);
    expect(Math.abs(get('queen-north').azimuthDeg - 270)).toBeLessThanOrEqual(20); // aimed north, a little east of it
    expect(get('queen-north').label).toMatch(/aimed north/);
    expect(get('corridor').label).toMatch(/Passage to the Queen's Chamber/);
    expect(get('gallery').label).toMatch(/Grand Gallery/);
    const hints = l.hints.join(' ');
    expect(hints).toContain("The passage to the Queen's Chamber is too far from the door");
    expect(hints).toContain('The spot in the Grand Gallery is the closest');
    expect(hints).toContain("Queen's Chamber spot aimed north");
    expect(hints).toContain("spot that looks straight up");
  });
  it('level 9: the air pocket is a labelled decoy, the only secret that is not the target', () => {
    const l = level('sealed-door');
    const others = l.secrets.filter((b) => b.id !== (l.answer as { targetId: string }).targetId);
    expect(others.map((b) => [b.id, b.label, b.material])).toEqual([['air-pocket', 'air pocket', 'air']]);
  });
  it('level 10: three rooms in the data, the answer "three", and the two spots the hint names', () => {
    const l = level('how-many-rooms');
    expect(l.secrets).toHaveLength(3);
    expect((l.answer as { correct: string }).correct).toBe('three');
    expect((l.answer as { options: { id: string }[] }).options.map((o) => o.id)).toEqual(['one', 'two', 'three']);
    const pads = SITES.block.pads;
    expect(pads.find((p) => p.id === 'trench-mid')!.label).toMatch(/middle/);
    const yard = pads.find((p) => p.id === 'yard')!;
    expect(yard.label).toMatch(/south of the block/);
    expect(yard.azimuthDeg).toBe(270); // looks north
    expect(yard.tiltDeg).toBeGreaterThan(0);
    expect(l.hints.join(' ')).toContain('middle of the trench');
    // two of the rooms are one behind the other over the middle of the trench, 17 m apart
    expect(l.pads).toEqual(['trench-mid', 'yard']);
    const [a, b] = ['room-a', 'room-b'].map((id) => centre(secret(l, id)));
    expect(Math.hypot(a![0] - b![0], a![2] - b![2])).toBeLessThan(2);
    expect(Math.round(Math.abs(a![1] - b![1]))).toBe(17);
  });
  it('level 11: the chamber is about 74 m up, west and north, under more than 100 m of limestone; a large telescope has four times the area', () => {
    const l = level('thick-rock');
    const [x, y, z] = centre(secret(l, 'summit-chamber'));
    expect(y).toBe(74);
    expect(x).toBeLessThan(7); // west of the passages
    expect(z).toBeLessThan(0); // north of the middle
    const queen = SITES.pyramid.pads.find((p) => p.id === 'queen')!;
    expect(139 - queen.position[1]).toBeGreaterThan(100);
    expect((DETECTORS.large.sizeM / DETECTORS.standard.sizeM) ** 2).toBe(4);
    expect(l.sizes).toEqual(['small', 'standard', 'large']);
    expect(l.briefing.join(' ')).toContain('four times the area');
  });
});

describe('the campaign list', () => {
  it('shows every level the same way: no title is a site name, so each line shows the place', () => {
    // the game puts the site's name under a level's title, and the site's description instead when the two are the same
    const names = Object.values(SITES).map((site) => site.name);
    for (const l of all) expect(names, `${l.id}: ${l.title}`).not.toContain(l.title);
    for (const site of Object.values(SITES)) {
      expect(site.name.length).toBeGreaterThan(3);
      expect(site.blurb.length).toBeGreaterThan(10);
    }
  });
  it('has distinct titles', () => {
    expect(new Set(LEVELS.map((l) => l.title)).size).toBe(LEVELS.length);
  });
});
