// What the page tells the app about itself, with stand-ins for the browser.
import { describe, expect, it } from 'vitest';
import { hasWebGL2, NARROW_PX, openStorage, pickQuality, plainDay, plainText, readQuality, todayLocal } from '../../src/app/env';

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
  // dates built from local parts, so these hold in whatever zone the tests run in
  it('is today on the visitor\'s own calendar, up to the last second of it', () => {
    expect(todayLocal(new Date(2026, 11, 5, 21, 44))).toBe('2026-12-05');
    expect(todayLocal(new Date(2026, 11, 5, 0, 0, 0))).toBe('2026-12-05');
    expect(todayLocal(new Date(2026, 11, 5, 23, 59, 59))).toBe('2026-12-05');
    expect(todayLocal(new Date(2026, 11, 6, 0, 0, 0))).toBe('2026-12-06');
    expect(todayLocal(new Date(2027, 0, 1, 0, 30))).toBe('2027-01-01');
  });

  it('pads the month and the day', () => {
    expect(todayLocal(new Date(2026, 0, 3, 12))).toBe('2026-01-03');
  });

  it('is written plainly: day and month', () => {
    expect(plainDay('2026-12-05')).toBe('5 Dec');
    expect(plainDay('2026-01-31')).toBe('31 Jan');
    expect(plainDay('2026-07-04')).toBe('4 Jul');
    expect(plainDay('not a date')).toBe('not a date');
    expect(plainDay('2026-13-01')).toBe('2026-13-01');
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
