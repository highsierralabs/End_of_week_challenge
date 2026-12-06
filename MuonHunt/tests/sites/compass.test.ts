// Every direction a visitor reads (north, south, east, west, left, right) is checked against the
// level data. The scan takes each sentence of each level's goal, briefing, hints, lesson and answer
// options that holds a compass word and demands that a check below claims it; a new sentence with
// a direction in it fails until someone writes the check for it. Axes: x east, z south, y up.
import { describe, expect, it } from 'vitest';
import type { Body, LevelDef, Pad, Vec3 } from '../../src/contracts';
import { detectorFrame, detectorOrigin, uvFor } from '../../src/geometry';
import { LEVELS, SITES, dailyLevel } from '../../src/sites';

const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;
const secret = (l: LevelDef, id: string): Body => l.secrets.find((b) => b.id === id)!;
const known = (siteId: keyof typeof SITES, id: string): Body => SITES[siteId].known.find((b) => b.id === id)!;
const pad = (siteId: keyof typeof SITES, id: string): Pad => SITES[siteId].pads.find((p) => p.id === id)!;

function centre(b: Body): Vec3 {
  const s = b.shape;
  if (s.kind === 'box' || s.kind === 'ellipsoid') return s.center;
  if (s.kind === 'cylinder') return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2];
  throw new Error(`no centre for ${b.id}`);
}

/** Where a point appears in a telescope's picture: right and up are positive. */
function seen(p: Pad, target: Vec3, size: 'standard' | 'large' = 'standard'): { u: number; v: number } {
  const origin = detectorOrigin({ position: p.position, azimuthDeg: p.azimuthDeg, tiltDeg: p.tiltDeg, size });
  const d = [0, 1, 2].map((k) => target[k]! - origin[k]!);
  const n = Math.hypot(d[0]!, d[1]!, d[2]!);
  return uvFor(detectorFrame(p), [d[0]! / n, d[1]! / n, d[2]! / n])!;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const NORTH: Vec3 = [0, 0, -1];
const WEST: Vec3 = [-1, 0, 0];

interface Claim { name: string; match: RegExp; check: () => void }

const claims: Claim[] = [
  {
    name: 'an upward telescope turned the default way has north at the top of its picture and west at its right',
    match: /(top of the picture is north and its right side is west|Its top is north and its right side is west)/,
    check: () => {
      const frame = detectorFrame({ azimuthDeg: 90, tiltDeg: 0 });
      expect(dot(frame.w, NORTH)).toBeGreaterThan(0.99);
      expect(dot(frame.r, WEST)).toBeGreaterThan(0.99);
      // and the pads the campaign uses for such pictures look straight up with that heading
      for (const [siteId, id] of [['block', 'trench-mid'], ['pyramid', 'queen'], ['pyramid', 'desc-high'], ['pyramid', 'desc-low']] as const) {
        expect([pad(siteId, id).azimuthDeg, pad(siteId, id).tiltDeg]).toEqual([90, 0]);
      }
    },
  },
  {
    name: 'level 1: the room is above and left of the middle of the picture from the trench, north and east of the telescope',
    match: /the patch is above and left of the center of the picture: north and east of you/,
    check: () => {
      const trench = pad('block', 'trench-mid');
      const room = centre(secret(level('test-block'), 'room'));
      const { u, v } = seen(trench, room);
      expect(v).toBeGreaterThan(0.1); // above
      expect(u).toBeLessThan(-0.1); // left
      expect(room[2]).toBeLessThan(trench.position[2]); // north
      expect(room[0]).toBeGreaterThan(trench.position[0]); // east
    },
  },
  {
    name: 'level 1: 4 m east and 3 m north of the middle of the block',
    match: /about 4 m east and 3 m north of the middle of the block/,
    check: () => {
      const [x, , z] = centre(secret(level('test-block'), 'room'));
      expect([x, -z]).toEqual([4, 3]);
    },
  },
  {
    name: 'level 2: the streak lies above the middle of the picture, toward the north',
    match: /lies above the center of the picture: that is toward the north/,
    check: () => {
      const queen = pad('pyramid', 'queen');
      const hollow = centre(secret(level('big-void'), 'big-void'));
      expect(seen(queen, hollow).v).toBeGreaterThan(0.15);
      expect(hollow[2]).toBeLessThan(queen.position[2]);
    },
  },
  {
    name: "level 2: the options say where over the Queen's Chamber (the gallery lies north of it, the King's Chamber south, and the truth is not west)",
    match: /[Uu]p and to the (north, over the Grand Gallery|south, over the King's Chamber|west, in what the drawings show as solid stone)/,
    check: () => {
      const queen = pad('pyramid', 'queen');
      expect(centre(known('pyramid', 'gallery'))[2]).toBeLessThan(queen.position[2]);
      expect(centre(known('pyramid', 'kings-chamber'))[2]).toBeGreaterThan(queen.position[2]);
      expect(centre(secret(level('big-void'), 'big-void'))[0]).toBeGreaterThanOrEqual(queen.position[0]);
    },
  },
  {
    name: 'level 3: the chamber is west of the passages and north of the middle',
    match: /The chamber is west of the passages, a little north, about 55 m above the base/,
    check: () => {
      const [x, y, z] = centre(secret(level('how-far-up'), 'upper-chamber'));
      const passageX = centre(known('pyramid', 'gallery'))[0];
      expect(x).toBeLessThan(passageX);
      expect(z).toBeLessThan(0);
      expect(y).toBe(55);
    },
  },
  {
    name: 'level 3: the gallery spot is north of the Queen\'s Chamber spot and higher',
    match: /a spot halfway up the Grand Gallery, north of it and higher/,
    check: () => {
      const queen = pad('pyramid', 'queen');
      const gallery = pad('pyramid', 'gallery');
      expect(gallery.position[2]).toBeLessThan(queen.position[2]);
      expect(gallery.position[1]).toBeGreaterThan(queen.position[1]);
    },
  },
  {
    name: 'level 4: the descending passage entrance is on the north face',
    match: /Above the entrance on the north face/,
    check: () => {
      expect(centre(known('pyramid', 'descending'))[2]).toBeLessThan(-80);
    },
  },
  {
    name: 'level 4: the two spots lie on one north-south line',
    match: /about 12 m apart along one north-south line/,
    check: () => {
      const a = pad('pyramid', 'desc-high');
      const b = pad('pyramid', 'desc-low');
      expect(a.position[0]).toBe(b.position[0]);
      expect(Math.abs(a.position[2] - b.position[2])).toBe(12);
    },
  },
  {
    name: 'level 4: the stripe runs from the top to the bottom of the picture, north to south',
    match: /running from top to bottom of the picture, that is, north to south/,
    check: () => {
      const frame = detectorFrame(pad('pyramid', 'desc-high'));
      expect(Math.abs(dot(frame.w, NORTH))).toBeGreaterThan(0.99);
      const [x, , z] = [0, 1, 2].map((k) => (secret(level('narrow-passage'), 'north-corridor').shape as { size: Vec3 }).size[k]!) as Vec3;
      expect(z).toBeGreaterThan(x); // the corridor is longer north to south
    },
  },
  {
    name: 'level 4: in line with the passages, 7 m east and 88 m north of the middle, 23 m up, just inside the north face',
    match: /in line with the passages: about 7 m east and 88 m north of the middle of the pyramid, and 23 m up, just inside the north face/,
    check: () => {
      const [x, y, z] = centre(secret(level('narrow-passage'), 'north-corridor'));
      expect(x).toBe(centre(known('pyramid', 'gallery'))[0]);
      expect(Math.round(x)).toBe(7);
      expect(y).toBe(23);
      expect(Math.abs(-z - 88)).toBeLessThanOrEqual(1);
      expect(z).toBeLessThan(-80);
    },
  },
  {
    name: 'level 6: the stope is a few meters south of the tunnel',
    match: /a few meters south of the tunnel/,
    check: () => {
      const [, , z] = centre(secret(level('lost-stope'), 'lost-stope'));
      expect(z).toBeGreaterThan(3);
      expect(z).toBeLessThan(15);
    },
  },
  {
    name: 'level 8: the cask is in the third bay from the west, toward the south wall',
    match: /third bay from the west, toward the south wall/,
    check: () => {
      const [x, , z] = centre(secret(level('sealed-vault'), 'cask'));
      const bays = ['bay-1', 'bay-2', 'bay-3', 'bay-4'].map((id) => centre(known('vault', id))[0]); // west to east
      const nearest = bays.map((b, i) => [Math.abs(b - x), i] as const).sort((p, q) => p[0] - q[0])[0]![1];
      expect(nearest).toBe(2);
      expect(z).toBeGreaterThan(0);
    },
  },
  {
    name: 'level 8: the two telescopes are on opposite sides of the cask, one under the wall west of its bay and one under the bay',
    match: /under the wall west of that bay and the other under the bay itself/,
    check: () => {
      const [cx] = centre(secret(level('sealed-vault'), 'cask'));
      expect(pad('vault', 'duct-3').position[0]).toBeLessThan(cx);
      expect(pad('vault', 'duct-4').position[0]).toBeGreaterThan(cx);
      expect(pad('vault', 'duct-3').label).toMatch(/wall between bays 2 and 3/);
      expect(pad('vault', 'duct-4').label).toMatch(/under bay 3/);
    },
  },
  {
    name: 'level 9: the door is 7 m east and 16 m north of the middle of the pyramid',
    match: /about 7 m east and 16 m north of the middle of the pyramid, and 39 m up/,
    check: () => {
      const [x, y, z] = centre(secret(level('sealed-door'), 'granite-door'));
      expect(Math.round(x)).toBe(7);
      expect(Math.round(-z)).toBe(16);
      expect(Math.round(y)).toBe(39);
    },
  },
  {
    name: "level 9: one Queen's Chamber spot is aimed north",
    match: /Queen's Chamber spot aimed north/,
    check: () => {
      expect(Math.abs(pad('pyramid', 'queen-north').azimuthDeg - 270)).toBeLessThanOrEqual(20);
      expect(pad('pyramid', 'queen-north').tiltDeg).toBeGreaterThan(0);
    },
  },
  {
    name: 'level 10: the yard is south of the block',
    match: /in the yard, south of the block/,
    check: () => {
      const yard = pad('block', 'yard');
      expect(yard.position[2]).toBeGreaterThan(20); // the block's south face is at z = 20
      expect(Math.abs(yard.azimuthDeg - 270)).toBeLessThanOrEqual(20); // and it looks north
    },
  },
  {
    name: 'level 11: the chamber is west of the passages and north of the middle of the pyramid',
    match: /west of them and north of the middle of the pyramid/,
    check: () => {
      const [x, y, z] = centre(secret(level('thick-rock'), 'summit-chamber'));
      expect(x).toBeLessThan(centre(known('pyramid', 'gallery'))[0]);
      expect(z).toBeLessThan(0);
      expect(y).toBe(74);
    },
  },
];

// "left" and "right" count only where they say where on a picture ("the right answer" does not)
const COMPASS = /\b(north|south|east|west)\b|\bleft of\b|\bto its (left|right)\b|\bright side\b|\bits right\b|\babove and left\b/i;
const sentences = (text: string): string[] => text.split(/(?<=[.?!])\s+/).map((t) => t.trim()).filter(Boolean);

function wordsOf(l: LevelDef): string[] {
  const out = [l.goal, l.lesson, ...l.briefing, ...l.hints];
  if (l.answer.kind === 'choose') out.push(l.answer.question, ...l.answer.options.map((o) => o.label));
  return out.flatMap(sentences);
}

describe('every direction in the texts is checked against the data', () => {
  const levels = [...LEVELS, dailyLevel('2026-12-05')];

  it('has a check for every sentence that holds a compass word', () => {
    const missing: string[] = [];
    for (const l of levels) {
      for (const sentence of wordsOf(l)) {
        if (COMPASS.test(sentence) && !claims.some((c) => c.match.test(sentence))) missing.push(`${l.id}: ${sentence}`);
      }
    }
    expect(missing, `sentences with a direction and no check:\n${missing.join('\n')}`).toEqual([]);
  });

  for (const c of claims) {
    it(`${c.name}`, () => {
      // the claim is used by at least one sentence (a stale check is a defect too)
      const used = levels.some((l) => wordsOf(l).some((s) => c.match.test(s)));
      expect(used, `no sentence matches: ${c.match}`).toBe(true);
      c.check();
    });
  }
});
