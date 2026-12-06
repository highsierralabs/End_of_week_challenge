// The daily hunt: one invented chamber in the pyramid, placed by a hash of the date, so everyone
// gets the same one on the same day.
import type { LevelDef, Vec3 } from '../contracts';
import { box } from './shapes';

/** 32-bit FNV-1a hash of a string. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small seeded generator (mulberry32): numbers in [0, 1). */
function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where the middle of the daily chamber can be, m. The region is clear of the known rooms and
 * passages and in view of the pads in the Queen's Chamber and the Grand Gallery.
 */
export const DAILY_REGION: { min: Vec3; max: Vec3 } = { min: [-15, 57, -22], max: [15, 68, 2] };

/** The level of one day. `isoDate` is YYYY-MM-DD. */
export function dailyLevel(isoDate: string): LevelDef {
  const next = generator(hash(`muon-hunt:${isoDate}`));
  // positions to the half meter, sizes between 6 and 9 m (5 to 7 m high)
  const between = (lo: number, hi: number): number => Math.round((lo + next() * (hi - lo)) * 2) / 2;
  const { min, max } = DAILY_REGION;
  const center: Vec3 = [between(min[0], max[0]), between(min[1], max[1]), between(min[2], max[2])];
  const size: Vec3 = [between(6, 9), between(5, 7), between(6, 9)];
  return {
    id: `daily-${isoDate}`,
    order: 0,
    title: `Daily hunt: ${isoDate}`,
    siteId: 'pyramid',
    briefing: [
      "Today's chamber is hidden somewhere high in the middle of the pyramid. Everyone who plays on the same date gets the same chamber, and tomorrow's is different.",
      'It is invented for the game: it is not a real discovery.',
      'You have up to three telescopes. Find the chamber in as few detector-days as you can.',
    ],
    goal: "Mark today's hidden chamber.",
    hints: [
      "Start with a telescope in the Queen's Chamber to get a direction.",
      'Add a second viewpoint well away from the first, such as the Grand Gallery, and cross the sight lines.',
      'The chamber is higher than 50 m above the base.',
    ],
    lesson: 'Direction from one view, depth from two, and enough days to trust both.',
    secrets: [box('daily-chamber', center, size, 'air', "today's chamber")],
    pads: ['queen', 'gallery', 'king'],
    maxDetectors: 3,
    sizes: ['standard'],
    parDetectorDays: 12,
    weather: false,
    barometer: { toggle: false, offByDefault: false },
    meter: 'after',
    answer: { kind: 'locate', targetId: 'daily-chamber', sign: 'void', toleranceM: 4, preciseM: 4 },
  };
}
