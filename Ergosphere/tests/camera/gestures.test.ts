// The input layer's reading of pointer events: recorded browser sequences (recorded.ts) for a
// one-finger drag, a pinch, a two-finger pan, a twist, a pen and a mouse with its buttons, then
// constructed sequences for what the emulation could not produce.
import { describe, expect, it } from 'vitest';
import { type InputFrame } from '../../src/contracts/camera';
import { type ToolPointer } from '../../src/contracts/ui';
import { createGestures, idleInput, type Gestures, type PointerSample, type Tap } from '../../src/camera/gestures';
import { RECORDED, RECORDED_WHEEL, type RecordedRow } from './recorded';

function play(rows: readonly RecordedRow[], g: Gestures = createGestures()): { frame: InputFrame; taps: Tap[]; g: Gestures } {
  const taps: Tap[] = [];
  g.onTap((t) => taps.push(t));
  for (const [type, pointerId, pointerType, x, y, button, buttons, shift, time] of rows) {
    g.pointer({ type, pointerId, pointerType, x, y, button, buttons, shift: shift === 1, alt: false, ctrl: false, time });
  }
  return { frame: g.take(1000, 700), taps, g };
}

const sample = (type: PointerSample['type'], pointerId: number, x: number, y: number, more: Partial<PointerSample> = {}): PointerSample => ({
  type, pointerId, pointerType: 'touch', x, y, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1, shift: false, alt: false, ctrl: false, time: 0, ...more,
});

describe('recorded pointer sequences', () => {
  it('mouse, main button: a drag of 200 px, less the step that crossed the slop', () => {
    const { frame, taps } = play(RECORDED.mouseDrag);
    expect(frame).toMatchObject({ dragX: 190, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0, width: 1000, height: 700 });
    expect(taps).toEqual([]);
  });

  it('mouse, secondary button: a pan', () => {
    const { frame, taps } = play(RECORDED.mouseRightDrag);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0, panX: 90, panY: 45, zoom: 1, twist: 0 });
    expect(taps).toEqual([]);
  });

  it('mouse, main button with Shift: a pan', () => {
    expect(play(RECORDED.mouseShiftDrag).frame).toMatchObject({ dragX: 0, dragY: 0, panX: -90, panY: -45 });
  });

  it('mouse, middle button: a pan', () => {
    expect(play(RECORDED.mouseMiddleDrag).frame).toMatchObject({ dragX: 0, dragY: 0, panX: 15, panY: 0 });
  });

  it('mouse click: a tap where it was pressed, and nothing for the camera', () => {
    const { frame, taps } = play(RECORDED.mouseClick);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0 });
    expect(taps).toEqual([{ x: 300, y: 300, pointerType: 'mouse', button: 0, double: false, shift: false, alt: false, ctrl: false }]);
  });

  it('one finger: a drag of 120 px, less the step that crossed the slop', () => {
    const { frame, taps } = play(RECORDED.touchDrag);
    expect(frame).toMatchObject({ dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0 });
    expect(frame.dragX).toBeCloseTo(110, 9);
    expect(taps).toEqual([]);
  });

  it('pinch: the zoom is the ratio of the finger spacing, with no pan, twist or drag', () => {
    const { frame, taps } = play(RECORDED.touchPinch);
    expect(frame.zoom).toBeCloseTo(210 / 110, 12);
    expect(frame.panX).toBeCloseTo(0, 9);
    expect(frame.panY).toBeCloseTo(0, 9);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0, twist: 0 });
    expect(taps).toEqual([]);
  });

  it('two fingers moving together: a pan by the distance moved, with no zoom', () => {
    const { frame } = play(RECORDED.touchTwoFingerPan);
    expect(frame.panX).toBeCloseTo(0, 9);
    expect(frame.panY).toBeCloseTo(100, 9);
    expect(frame.zoom).toBeCloseTo(1, 12);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0, twist: 0 });
  });

  it('two fingers turning 60 degrees clockwise: a negative twist, less the dead zone, with no zoom', () => {
    const { frame } = play(RECORDED.touchTwist);
    // Twenty steps of 3 degrees; the dead zone of 0.2 rad swallows the first four. The recording
    // keeps coordinates to a hundredth of a pixel, so the angle is good to about 1e-4 rad.
    expect(frame.twist).toBeCloseTo((-16 * 3 * Math.PI) / 180, 3);
    expect(frame.zoom).toBeCloseTo(1, 3);
    expect(Math.hypot(frame.panX, frame.panY)).toBeLessThan(0.5);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0 });
  });

  it('touch without movement: a tap', () => {
    const { frame, taps } = play(RECORDED.touchTap);
    expect(frame).toMatchObject({ dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1 });
    expect(taps).toMatchObject([{ x: 200, y: 300, pointerType: 'touch', double: false }]);
  });

  it('pen: its tip drags like the main button, its barrel button pans', () => {
    expect(play(RECORDED.penDrag).frame).toMatchObject({ dragX: 90, dragY: 0, panX: 0, panY: 0 });
    expect(play(RECORDED.penBarrelDrag).frame).toMatchObject({ dragX: 0, dragY: 0, panX: 90, panY: 0 });
  });

  it('wheel: three notches away zoom in by exp(0.45)', () => {
    const g = createGestures();
    g.wheel(RECORDED_WHEEL);
    expect(g.take(1000, 700).zoom).toBeCloseTo(Math.exp(0.45), 12);
  });

  it('deltas add up over a late frame and are handed over once', () => {
    const g = createGestures();
    play(RECORDED.mouseDrag, g);
    const again = play(RECORDED.mouseRightDrag, g);
    // `play` took the first; the second holds only the pan.
    expect(again.frame).toMatchObject({ dragX: 0, panX: 90, panY: 45 });
    expect(g.take(1000, 700)).toMatchObject({ dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0 });
    expect(g.activePointers()).toBe(0);
  });
});

describe('constructed sequences', () => {
  it('lifting one finger of two carries on as a drag at once, with no jump', () => {
    const g = createGestures();
    g.pointer(sample('down', 1, 100, 100));
    g.pointer(sample('down', 2, 200, 100));
    g.pointer(sample('move', 2, 220, 100));
    g.take(100, 100);
    g.pointer(sample('up', 2, 220, 100));
    expect(g.take(100, 100)).toMatchObject({ dragX: 0, panX: 0, zoom: 1 });
    g.pointer(sample('move', 1, 103, 100));
    expect(g.take(100, 100)).toMatchObject({ dragX: 3, dragY: 0, panX: 0, zoom: 1 });
    // And neither finger was a tap.
    let taps = 0;
    g.onTap(() => taps++);
    g.pointer(sample('up', 1, 103, 100));
    expect(taps).toBe(0);
  });

  it('a third finger changes nothing; a new second finger starts a fresh pinch', () => {
    const g = createGestures();
    g.pointer(sample('down', 1, 100, 100));
    g.pointer(sample('down', 2, 200, 100));
    g.pointer(sample('down', 3, 150, 300));
    g.pointer(sample('move', 3, 150, 400));
    expect(g.take(100, 100)).toMatchObject({ dragX: 0, panX: 0, panY: 0, zoom: 1, twist: 0 });
    g.pointer(sample('up', 2, 200, 100));
    // Fingers 1 and 3 are now the pair: 206 px apart, opened to 306 px.
    g.pointer(sample('move', 3, 150, 500));
    const frame = g.take(100, 100);
    expect(frame.zoom).toBeCloseTo(Math.hypot(50, 400) / Math.hypot(50, 300), 12);
    expect(frame.panY).toBeCloseTo(50, 12);
  });

  it('a second button pressed during a drag turns it into a pan (the browser sends a move, not a down)', () => {
    const g = createGestures();
    const mouse = (type: PointerSample['type'], x: number, buttons: number, button = -1): PointerSample => sample(type, 1, x, 0, { pointerType: 'mouse', buttons, button });
    g.pointer(mouse('down', 0, 1, 0));
    g.pointer(mouse('move', 10, 1));
    g.pointer(mouse('move', 20, 1));
    g.pointer(mouse('move', 20, 3, 2));
    g.pointer(mouse('move', 30, 3));
    g.pointer(mouse('move', 30, 1, 2));
    g.pointer(mouse('move', 45, 1));
    expect(g.take(100, 100)).toMatchObject({ dragX: 25, panX: 10 });
  });

  it('a pen eraser pans; an unknown pointer that moves without a press is ignored', () => {
    const g = createGestures();
    g.pointer(sample('move', 9, 5, 5, { pointerType: 'pen', buttons: 0 }));
    g.pointer(sample('down', 9, 0, 0, { pointerType: 'pen', buttons: 32, button: 5 }));
    g.pointer(sample('move', 9, 20, 0, { pointerType: 'pen', buttons: 32 }));
    g.pointer(sample('move', 9, 50, 0, { pointerType: 'pen', buttons: 32 }));
    expect(g.take(100, 100)).toMatchObject({ dragX: 0, panX: 30 });
  });

  it('two taps close in time and place are a double tap; far apart they are two taps', () => {
    const g = createGestures();
    const taps: Tap[] = [];
    g.onTap((t) => taps.push(t));
    const tap = (x: number, time: number): void => {
      g.pointer(sample('down', 1, x, 50, { time }));
      g.pointer(sample('up', 1, x + 2, 51, { time: time + 60 }));
    };
    tap(100, 0);
    tap(104, 200);
    tap(100, 2000);
    tap(300, 2100);
    tap(300, 3000);
    expect(taps.map((t) => t.double)).toEqual([false, true, false, false, false]);
    // A press held for longer than half a second is not a tap, and nor is one that was cancelled.
    g.pointer(sample('down', 1, 10, 10, { time: 5000 }));
    g.pointer(sample('up', 1, 10, 10, { time: 5600 }));
    g.pointer(sample('down', 1, 10, 10, { time: 6000 }));
    g.pointer(sample('cancel', 1, 10, 10, { time: 6010 }));
    expect(taps.length).toBe(5);
    const stop = g.onTap(() => { throw new Error('should have stopped listening'); });
    stop();
    tap(500, 9000);
    expect(taps.length).toBe(6);
  });

  it('a tool is offered every event first, and a pointer it takes is never the camera\'s', () => {
    const g = createGestures();
    const seen: ToolPointer[] = [];
    let cancelled = 0;
    let take = true;
    g.setTool({ pointer: (ev) => { seen.push(ev); return take; }, cancel: () => { cancelled++; } });
    g.pointer(sample('move', 1, 5, 5, { pointerType: 'mouse', buttons: 0 }));
    g.pointer(sample('down', 1, 10, 10, { pointerType: 'mouse' }));
    g.pointer(sample('move', 1, 60, 10, { pointerType: 'mouse' }));
    expect(g.activePointers()).toBe(0);
    // A second finger the tool does not want is the camera's, alone.
    take = false;
    g.pointer(sample('down', 2, 0, 0));
    g.pointer(sample('move', 2, 30, 0));
    g.pointer(sample('move', 2, 50, 0));
    expect(g.activePointers()).toBe(1);
    // The claimed pointer stays the tool's whatever it now answers.
    g.pointer(sample('move', 1, 90, 10, { pointerType: 'mouse' }));
    g.pointer(sample('up', 1, 90, 10, { pointerType: 'mouse' }));
    expect(g.take(100, 100)).toMatchObject({ dragX: 20, panX: 0, zoom: 1 });
    expect(seen.map((e) => `${e.type}${e.pointerId}`)).toEqual(['move1', 'down1', 'move1', 'down2', 'move2', 'move2', 'move1', 'up1']);
    // A tool may take a pointer part way through: the camera stops reading it.
    take = true;
    g.pointer(sample('move', 2, 80, 0));
    expect(g.take(100, 100)).toMatchObject({ dragX: 0 });
    expect(g.activePointers()).toBe(0);
    // Changing tool while it holds a pointer cancels its gesture.
    g.setTool(null);
    expect(cancelled).toBe(1);
    g.pointer(sample('move', 2, 200, 0));
    expect(g.take(100, 100)).toMatchObject({ dragX: 0 });
  });

  it('a touchpad pinch (a wheel with Ctrl) is more sensitive; line and page wheels are scaled to pixels', () => {
    const g = createGestures();
    g.wheel({ deltaX: 0, deltaY: -10, deltaMode: 0, ctrl: true });
    expect(g.take(1, 1).zoom).toBeCloseTo(Math.exp(0.1), 12);
    g.wheel({ deltaX: 0, deltaY: 3, deltaMode: 1, ctrl: false });
    expect(g.take(1, 1).zoom).toBeCloseTo(Math.exp(-99 * 0.0015), 12);
    // Shift turns a wheel sideways on some systems; a huge delta is capped; NaN is dropped.
    g.wheel({ deltaX: -100, deltaY: 0, deltaMode: 0, ctrl: false });
    expect(g.take(1, 1).zoom).toBeCloseTo(Math.exp(0.15), 12);
    g.wheel({ deltaX: 0, deltaY: 1e9, deltaMode: 0, ctrl: false });
    g.wheel({ deltaX: 0, deltaY: Number.NaN, deltaMode: 0, ctrl: false });
    expect(g.take(1, 1).zoom).toBeCloseTo(Math.exp(-0.6), 12);
  });

  it('keys are held until released, and a key tapped between two frames is seen for exactly one', () => {
    const g = createGestures();
    g.keyDown('KeyW');
    expect([...g.take(1, 1).keys]).toEqual(['KeyW']);
    expect([...g.take(1, 1).keys]).toEqual(['KeyW']);
    g.keyUp('KeyW');
    expect([...g.take(1, 1).keys]).toEqual([]);
    g.keyDown('KeyV');
    g.keyUp('KeyV');
    expect([...g.take(1, 1).keys]).toEqual(['KeyV']);
    expect([...g.take(1, 1).keys]).toEqual([]);
    // Tapped, seen, and pressed again before the next frame: it stays.
    g.keyDown('KeyI');
    g.keyUp('KeyI');
    g.take(1, 1);
    g.keyDown('KeyI');
    expect([...g.take(1, 1).keys]).toEqual(['KeyI']);
    expect([...g.take(1, 1).keys]).toEqual(['KeyI']);
  });

  it('reset lets go of everything; the stick is clamped', () => {
    const g = createGestures();
    g.keyDown('KeyW');
    g.pointer(sample('down', 1, 0, 0));
    g.reset();
    g.pointer(sample('move', 1, 50, 0));
    const frame = g.take(1, 1);
    expect(frame.keys.size).toBe(0);
    expect(frame.dragX).toBe(0);
    expect(g.activePointers()).toBe(0);
    g.setStick([2, -3, Number.NaN]);
    expect(g.take(1, 1).stick).toEqual([1, -1, 0]);
  });

  it('idleInput is a frame in which nothing happened', () => {
    expect(idleInput(3, 4)).toMatchObject({ dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0, stick: [0, 0, 0], width: 3, height: 4 });
  });
});
