// Rev 9 (visitor QA): an open sheet leaves the picture in view, and the picture moves so its
// middle is in the part left; a tab bar wider than the window says there is more.
import { describe, expect, it } from 'vitest';
import { tabOverflow, toastFloor, viewShift } from '../../../src/ui/shell/layout';

// Rev 11 (visitor QA): a notice covered a throw's caption; toasts now stack above it.
describe('toastFloor', () => {
  it('is the bars alone while the caption is empty', () => {
    expect(toastFloor(120, null, 900)).toBe(120);
    expect(toastFloor(-3, null, 900)).toBe(0);
  });

  it('is above the caption while it has text (1440 by 900, caption top at 715.3 px)', () => {
    expect(toastFloor(108, 715.3, 900)).toBe(185);
  });

  it('never goes below the bars', () => {
    expect(toastFloor(120, 850, 900)).toBe(120);
    expect(toastFloor(120, Number.NaN, 900)).toBe(120);
  });
});

describe('viewShift', () => {
  it('moves the picture up to the middle of the room above a half-height sheet (412 by 915)', () => {
    // Top bar foot at 100 px, sheet top at 353 px: the middle of the room is at 226.5 px.
    const s = viewShift({ left: 0, top: 353, width: 412 }, 100, 412, 915);
    expect(s.side).toBe(false);
    expect(s.dx).toBe(0);
    expect(s.dy).toBeCloseTo(226.5 - 457.5, 9);
  });

  it('moves the picture left by half a side column (915 by 412)', () => {
    const s = viewShift({ left: 476, top: 62, width: 439 }, 62, 915, 412);
    expect(s).toEqual({ dx: -219.5, dy: 0, side: true });
  });

  it('never moves the picture down', () => {
    expect(viewShift({ left: 0, top: 900, width: 400 }, 50, 400, 900).dy).toBe(0);
  });
});

describe('tabOverflow', () => {
  it('says which edges have tabs beyond them', () => {
    expect(tabOverflow(0, 412, 412)).toEqual({ before: false, after: false });
    expect(tabOverflow(0, 412, 700)).toEqual({ before: false, after: true });
    expect(tabOverflow(150, 412, 700)).toEqual({ before: true, after: true });
    expect(tabOverflow(288, 412, 700)).toEqual({ before: true, after: false });
  });
});
