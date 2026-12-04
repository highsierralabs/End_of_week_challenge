// What is kept between visits: it reads back as it was written, and nothing that could be
// sitting in storage, or wrong with storage itself, stops the page from starting.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SAVED, STORAGE_KEY, browserStorage, parseSaved, readSaved, sanitizeSound, sanitizeTier, writeSaved, type Saved, type StorageLike } from '../../src/state/persist';
import { memoryStorage } from './fake-client';
import { asJson, everything } from './fixtures';

const full: Saved = {
  units: { length: 'km', time: 'yr', mass: 'auto', speed: 'c', rgHole: 'hole' },
  tier: 'laptop',
  sound: { muted: true, volume: 0.25 },
  warp: 86400,
  scene: asJson(everything),
  scenario: 'intruder',
};

describe('saved preferences and the last scene', () => {
  it('read back exactly as written', () => {
    const storage = memoryStorage();
    expect(writeSaved(storage, full)).toBe(true);
    expect([...storage.items.keys()]).toEqual([STORAGE_KEY]);
    expect(readSaved(storage)).toEqual(full);
  });

  it('are the defaults when nothing was ever stored', () => {
    expect(readSaved(memoryStorage())).toEqual(DEFAULT_SAVED);
    expect(readSaved(null)).toEqual(DEFAULT_SAVED);
    expect(DEFAULT_SAVED.scene).toBeNull();
  });

  it('fall back to the defaults when the stored value is corrupt', () => {
    for (const text of ['', 'not json', '{', 'null', '5', '"x"', '[]', '[1,2]', '{"v":1']) {
      expect(parseSaved(text)).toEqual(DEFAULT_SAVED);
      expect(readSaved(memoryStorage({ [STORAGE_KEY]: text }))).toEqual(DEFAULT_SAVED);
    }
  });

  it('keep the good fields and replace only the bad ones', () => {
    const saved = parseSaved(JSON.stringify({
      v: 1,
      units: { length: 'km', time: 'furlongs', mass: 7, speed: 'kg', rgHole: 12 },
      tier: 'mega',
      sound: { muted: 'yes', volume: 7 },
      warp: -3,
      scene: { nonsense: true },
      scenario: 'intruder',
    }));
    expect(saved.units).toEqual({ length: 'km', time: 'auto', mass: 'auto', speed: 'auto', rgHole: null });
    expect(saved.tier).toBe('auto');
    expect(saved.sound).toEqual({ muted: false, volume: 1 });
    expect(saved.warp).toBe(1);
    expect(saved.scene).toBeNull();
    // A scenario id means nothing without its scene.
    expect(saved.scenario).toBeNull();
  });

  it('repair a stored scene the way a link is repaired', () => {
    const scene = { ...asJson(everything), focus: 'nobody', bodies: [...asJson(everything).bodies, { kind: 'planet' }] };
    const saved = parseSaved(JSON.stringify({ ...full, scene }));
    expect(saved.scene).toEqual({ ...asJson(everything), focus: null });
  });

  it('survive storage that throws on every call', () => {
    const broken: StorageLike = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
    };
    expect(readSaved(broken)).toEqual(DEFAULT_SAVED);
    expect(writeSaved(broken, full)).toBe(false);
    expect(writeSaved(null, full)).toBe(false);
  });

  it('find no browser storage in Node, without throwing', () => {
    expect(() => browserStorage()).not.toThrow();
  });

  it('accept only real tiers and sound settings', () => {
    for (const tier of ['auto', 'phone', 'laptop', 'desktop', 'ultra'] as const) expect(sanitizeTier(tier)).toBe(tier);
    for (const bad of ['', 'max', 3, null, undefined, {}]) expect(sanitizeTier(bad, 'phone')).toBe('phone');
    expect(sanitizeSound({ muted: true, volume: -2 })).toEqual({ muted: true, volume: 0 });
    expect(sanitizeSound({ volume: NaN }, { muted: true, volume: 0.4 })).toEqual({ muted: true, volume: 0.4 });
    expect(sanitizeSound('loud')).toEqual({ muted: false, volume: 0.7 });
  });
});
