// The phone's gestures as the camera's input layer (T11, src/camera/gestures.ts) reads them,
// checked from T31's side: the plan's list (tap, double tap, long press, pinch with twist, a palm
// resting while one finger drags) and the on-screen stick held while a finger turns the view.
// The rows are T11's recordings from Chromium (tests/camera/recorded.ts), replayed and, where
// the emulation could not produce a gesture, shifted in time or combined; each test says which.
//
// Two of these tests pin what the input layer does today where plan T31 asks for more (long
// press, palm rejection). They are change requests to T11, written as tests so the day the
// behaviour changes, this file says so.
import { describe, expect, it } from 'vitest';
import { type InputFrame } from '../../../src/contracts/camera';
import { createGestures, type Gestures, type Tap } from '../../../src/camera/gestures';
import { RECORDED, type RecordedRow } from '../../camera/recorded';

function feed(g: Gestures, rows: readonly RecordedRow[], shiftMs = 0, idShift = 0): void {
  for (const [type, pointerId, pointerType, x, y, button, buttons, shift, time] of rows) {
    g.pointer({ type, pointerId: pointerId + idShift, pointerType, x, y, button, buttons, shift: shift === 1, alt: false, ctrl: false, time: time + shiftMs });
  }
}

function session(): { g: Gestures; taps: Tap[]; take: () => InputFrame } {
  const g = createGestures();
  const taps: Tap[] = [];
  g.onTap((t) => taps.push(t));
  return { g, taps, take: () => g.take(412, 915) };
}

/** The recorded tap moved later in time by `ms`. */
const tapAt = (ms: number): readonly RecordedRow[] => RECORDED.touchTap.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8] + ms] as RecordedRow);

describe('touch gestures, from T31', () => {
  it('a tap is a tap (recorded)', () => {
    const { g, taps } = session();
    feed(g, RECORDED.touchTap);
    expect(taps).toHaveLength(1);
    expect(taps[0]).toMatchObject({ pointerType: 'touch', double: false, x: 200, y: 300 });
  });

  it('two recorded taps 200 ms apart are a double tap, which the shell turns into "go to this body"', () => {
    const { g, taps } = session();
    feed(g, tapAt(0));
    feed(g, tapAt(200), 0, 100);
    expect(taps.map((t) => t.double)).toEqual([false, true]);
  });

  it('two taps 600 ms apart are two single taps', () => {
    const { g, taps } = session();
    feed(g, tapAt(0));
    feed(g, tapAt(600), 0, 100);
    expect(taps.map((t) => t.double)).toEqual([false, false]);
  });

  it('long press (the recorded tap held for 800 ms): today no tap and no drag at all; T31 asks T11 for a long-press event', () => {
    const { g, taps, take } = session();
    const rows = RECORDED.touchTap;
    feed(g, [rows[0]!, [rows[1]![0], rows[1]![1], rows[1]![2], rows[1]![3], rows[1]![4], rows[1]![5], rows[1]![6], rows[1]![7], rows[0]![8] + 800]]);
    expect(taps).toHaveLength(0);
    expect(take()).toMatchObject({ dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0 });
  });

  it('pinch with twist (recorded twist, which also changes the spread a little): zoom and roll in one gesture, no orbit', () => {
    const { g, taps, take } = session();
    feed(g, RECORDED.touchTwist);
    const f = take();
    expect(Math.abs(f.twist)).toBeGreaterThan(0);
    expect(f.dragX).toBe(0);
    expect(f.dragY).toBe(0);
    expect(taps).toHaveLength(0);
  });

  it('a pinch (recorded) moves in or out without turning', () => {
    const { g, take } = session();
    feed(g, RECORDED.touchPinch);
    const f = take();
    expect(f.zoom).not.toBe(1);
    expect(f.dragX).toBe(0);
    expect(f.dragY).toBe(0);
  });

  it('a palm resting while one finger drags (recorded drag plus a still touch): today read as a two-finger gesture, not an orbit; T31 asks T11 to set a still, large contact aside', () => {
    const { g, take } = session();
    const t0 = RECORDED.touchDrag[0]![8];
    g.pointer({ type: 'down', pointerId: 500, pointerType: 'touch', x: 380, y: 880, button: 0, buttons: 1, shift: false, alt: false, ctrl: false, time: t0 - 50 });
    feed(g, RECORDED.touchDrag);
    const f = take();
    expect(f.dragX).toBe(0);
    expect(f.dragY).toBe(0);
    expect(Math.hypot(f.panX, f.panY) + Math.abs(Math.log(f.zoom))).toBeGreaterThan(0);
  });

  it('the on-screen stick held while a finger turns the view: both reach the same frame', () => {
    const { g, take } = session();
    g.setStick([0, 1, 0.5]);
    feed(g, RECORDED.touchDrag);
    const f = take();
    expect(f.stick).toEqual([0, 1, 0.5]);
    expect(Math.hypot(f.dragX, f.dragY)).toBeGreaterThan(0);
    // The stick is a held state, not a delta: it stays until it is set again.
    expect(take().stick).toEqual([0, 1, 0.5]);
    g.setStick([0, 0, 0]);
    expect(take().stick).toEqual([0, 0, 0]);
  });
});
