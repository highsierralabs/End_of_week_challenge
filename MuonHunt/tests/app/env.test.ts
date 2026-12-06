// What the page tells the app about itself, with stand-ins for the browser.
import { describe, expect, it } from 'vitest';
import { hasWebGL2, NARROW_PX, openStorage, pickQuality, plainText, readQuality, todayUtc } from '../../src/app/env';

describe('quality', () => {
  it('is low on a coarse pointer or a narrow window, else high', () => {
    expect(pickQuality({ coarsePointer: false, innerWidth: 1920 })).toBe('high');
    expect(pickQuality({ coarsePointer: true, innerWidth: 1920 })).toBe('low');
    expect(pickQuality({ coarsePointer: false, innerWidth: NARROW_PX - 1 })).toBe('low');
    expect(pickQuality({ coarsePointer: false, innerWidth: NARROW_PX })).toBe('high');
  });

  it('reads the window, and survives a matchMedia that throws or is missing', () => {
    const win = (matches: boolean, innerWidth: number) =>
      ({ innerWidth, matchMedia: () => ({ matches }) }) as unknown as Pick<Window, 'matchMedia' | 'innerWidth'>;
    expect(readQuality(win(true, 1600))).toBe('low');
    expect(readQuality(win(false, 1600))).toBe('high');
    const throws = { innerWidth: 1600, matchMedia: () => { throw new Error('no'); } } as unknown as Pick<Window, 'matchMedia' | 'innerWidth'>;
    expect(readQuality(throws)).toBe('high');
    const none = { innerWidth: 500 } as unknown as Pick<Window, 'matchMedia' | 'innerWidth'>;
    expect(readQuality(none)).toBe('low');
  });
});

describe('the daily hunt date', () => {
  it('is today in UTC, whatever the local zone says', () => {
    expect(todayUtc(new Date('2026-12-05T23:59:59Z'))).toBe('2026-12-05');
    expect(todayUtc(new Date('2026-12-06T00:00:00Z'))).toBe('2026-12-06');
    expect(todayUtc(new Date('2027-01-01T05:30:00+09:00'))).toBe('2026-12-31');
  });
});

describe('storage', () => {
  it('returns the storage when it works', () => {
    const storage = { getItem: () => null, setItem: () => {} } as unknown as Storage;
    expect(openStorage({ localStorage: storage })).toBe(storage);
  });

  it('returns null when it is missing, when reading it throws, and when a read throws', () => {
    expect(openStorage({})).toBeNull();
    const refuses = {
      get localStorage(): Storage {
        throw new Error('SecurityError');
      },
    };
    expect(openStorage(refuses)).toBeNull();
    const broken = { getItem: () => { throw new Error('quota'); }, setItem: () => {} } as unknown as Storage;
    expect(openStorage({ localStorage: broken })).toBeNull();
  });
});

describe('WebGL 2', () => {
  const canvasWith = (context: unknown, throws = false) => () =>
    ({ getContext: () => { if (throws) throw new Error('blocked'); return context; } }) as unknown as HTMLCanvasElement;

  it('is there when the canvas hands out a context, and the probe gives it back', () => {
    let lost = false;
    const gl = { getExtension: () => ({ loseContext: () => { lost = true; } }) };
    expect(hasWebGL2(canvasWith(gl))).toBe(true);
    expect(lost).toBe(true);
  });

  it('is there even without the lose-context extension', () => {
    expect(hasWebGL2(canvasWith({ getExtension: () => null }))).toBe(true);
  });

  it('is missing when the canvas says null or throws', () => {
    expect(hasWebGL2(canvasWith(null))).toBe(false);
    expect(hasWebGL2(canvasWith(null, true))).toBe(false);
  });
});

describe('plainText', () => {
  it('keeps printable ASCII on one line, bounded', () => {
    expect(plainText(new Error('bad\n  thing — here'))).toBe('bad thing here');
    expect(plainText('x'.repeat(500), 20)).toHaveLength(20);
    expect(plainText(42)).toBe('42');
  });
});
