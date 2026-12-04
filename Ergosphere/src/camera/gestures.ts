// Pointer, wheel and key events turned into one `InputFrame` per animation frame. No DOM in
// here: input.ts feeds it browser events, the tests feed it recorded ones.
//
// The one thing to know before changing anything: this is the only place that decides what a
// finger or a button means, for the free camera, the ship and every pointer tool alike
// (contracts/camera.ts). A tool is offered each pointer event first; once it takes one, that
// pointer is the tool's until it lifts and the camera never sees it. Everything else becomes
// deltas that add up until `take` reads them, so a frame that arrives late loses nothing.
import { type InputFrame } from '../contracts/camera';
import { type Vec3, ZERO3 } from '../contracts/math';
import { type ToolPointer } from '../contracts/ui';

/** A pointer event with the two things a `ToolPointer` leaves out. */
export interface PointerSample extends ToolPointer {
  /** The button that changed, as `PointerEvent.button`: 0 main, 1 middle, 2 secondary, -1 for none. */
  readonly button: number;
  /** Milliseconds, any origin. */
  readonly time: number;
}

/** A press and release with no drag between: what a click or a tap is. */
export interface Tap {
  readonly x: number;
  readonly y: number;
  readonly pointerType: 'mouse' | 'touch' | 'pen';
  readonly button: number;
  /** True for the second of two taps close together in time and place. */
  readonly double: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly ctrl: boolean;
}

/** The part of a pointer tool the input layer talks to. */
export interface PointerTaker {
  pointer(event: ToolPointer): boolean;
  cancel(): void;
}

export interface WheelSample {
  readonly deltaX: number;
  readonly deltaY: number;
  /** `WheelEvent.deltaMode`: 0 pixels, 1 lines, 2 pages. */
  readonly deltaMode: number;
  /** True for a touchpad pinch, which browsers report as a wheel with Ctrl held. */
  readonly ctrl: boolean;
}

export interface Gestures {
  pointer(sample: PointerSample): void;
  wheel(sample: WheelSample): void;
  keyDown(code: string): void;
  keyUp(code: string): void;
  /** Forget every pointer and key: the window lost focus. */
  reset(): void;
  setStick(stick: Vec3): void;
  setTool(tool: PointerTaker | null): void;
  onTap(fn: (tap: Tap) => void): () => void;
  /** Everything since the last call, for a canvas of this size in CSS pixels. */
  take(width: number, height: number): InputFrame;
  /** Pointers down now that the camera is reading (not a tool's). */
  activePointers(): number;
}

/** Movement below this many CSS pixels is a tap, not a drag. A finger is less steady than a mouse. */
const SLOP = { mouse: 3, pen: 5, touch: 8 } as const;
const TAP_MS = 500;
const DOUBLE_MS = 350;
const DOUBLE_PX = 30;
/** A two-finger turn below this many radians is taken for an unsteady pinch and not for a twist. */
const TWIST_DEAD = 0.2;
/** Zoom per pixel of wheel: one notch of a mouse wheel (100 pixels) is 16 percent. */
const WHEEL_RATE = 0.0015;
const PINCH_WHEEL_RATE = 0.01;
const LINE_PX = 33;
const SECONDARY = 2 | 4 | 32;

interface Tracked {
  readonly id: number;
  readonly kind: 'mouse' | 'touch' | 'pen';
  x: number;
  y: number;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  readonly button: number;
  /** Past the slop: a drag. */
  dragging: boolean;
  /** No other pointer was down while this one was. */
  alone: boolean;
  /** Taken by a tool. */
  claimed: boolean;
}

export function createGestures(): Gestures {
  const pointers = new Map<number, Tracked>();
  const keys = new Set<string>();
  // A key pressed and released between two frames would never be seen as held. Such a key is
  // kept in `keys` for exactly one frame: `fresh` are the keys pressed since the last `take`,
  // `tapped` those of them already released, `expiring` the ones the last frame was shown.
  const fresh = new Set<string>();
  const tapped = new Set<string>();
  const expiring = new Set<string>();
  const tapListeners = new Set<(tap: Tap) => void>();
  let tool: PointerTaker | null = null;
  let stick: Vec3 = ZERO3;
  let dragX = 0, dragY = 0, panX = 0, panY = 0, zoom = 1, twist = 0;
  let twistHeld = 0;
  let twistOpen = false;
  let lastTap: { x: number; y: number; time: number; kind: string } | null = null;

  const touches = (): Tracked[] => {
    const out: Tracked[] = [];
    for (const p of pointers.values()) if (p.kind === 'touch' && !p.claimed) out.push(p);
    return out;
  };
  const camera = (): number => {
    let n = 0;
    for (const p of pointers.values()) if (!p.claimed) n++;
    return n;
  };
  /** The number of fingers changed: whatever comes next is measured from here. */
  const regroup = (): void => {
    twistHeld = 0;
    twistOpen = false;
    const n = camera();
    for (const p of pointers.values()) {
      if (p.claimed) continue;
      if (n > 1) p.alone = false;
      // A finger left alone after a pinch carries on as a drag at once.
      if (!p.alone) p.dragging = true;
    }
  };

  const move = (p: Tracked, s: PointerSample): void => {
    const dx = s.x - p.x;
    const dy = s.y - p.y;
    if (p.kind === 'touch') {
      const fingers = touches();
      if (fingers.length >= 2) {
        const [a, b] = fingers as [Tracked, Tracked];
        if (p === a || p === b) {
          const other = p === a ? b : a;
          const d0 = Math.hypot(p.x - other.x, p.y - other.y);
          const d1 = Math.hypot(s.x - other.x, s.y - other.y);
          panX += dx / 2;
          panY += dy / 2;
          if (d0 > 4 && d1 > 4) {
            zoom *= d1 / d0;
            // Screen y points down, so a positive change of atan2 is clockwise; a twist is
            // counted anticlockwise as the visitor sees it.
            let turn = Math.atan2(s.y - other.y, s.x - other.x) - Math.atan2(p.y - other.y, p.x - other.x);
            if (turn > Math.PI) turn -= 2 * Math.PI;
            if (turn < -Math.PI) turn += 2 * Math.PI;
            if (twistOpen) twist -= turn;
            else {
              twistHeld -= turn;
              if (Math.abs(twistHeld) > TWIST_DEAD) twistOpen = true;
            }
          }
        }
        p.x = s.x;
        p.y = s.y;
        return;
      }
    }
    p.x = s.x;
    p.y = s.y;
    if (!p.dragging) {
      // The few pixels inside the slop are dropped, so a click does not nudge the camera.
      if (Math.hypot(s.x - p.startX, s.y - p.startY) > SLOP[p.kind]) p.dragging = true;
      return;
    }
    // One finger, or the main button alone, turns; the other buttons, a pen's barrel button or
    // eraser, or Shift with the main button, slide.
    const main = p.kind === 'touch' || (s.buttons & 1) !== 0;
    const secondary = p.kind !== 'touch' && (s.buttons & SECONDARY) !== 0;
    if (main && !secondary && !s.shift) {
      dragX += dx;
      dragY += dy;
    } else if (main || secondary) {
      panX += dx;
      panY += dy;
    }
  };

  const lift = (p: Tracked, s: PointerSample): void => {
    pointers.delete(p.id);
    regroup();
    if (s.type !== 'up' || !p.alone || p.dragging || s.time - p.startTime > TAP_MS) return;
    const double = lastTap !== null && lastTap.kind === p.kind && s.time - lastTap.time < DOUBLE_MS && Math.hypot(s.x - lastTap.x, s.y - lastTap.y) < DOUBLE_PX;
    lastTap = double ? null : { x: s.x, y: s.y, time: s.time, kind: p.kind };
    const tap: Tap = { x: s.x, y: s.y, pointerType: p.kind, button: p.button, double, shift: s.shift, alt: s.alt, ctrl: s.ctrl };
    for (const fn of [...tapListeners]) fn(tap);
  };

  return {
    pointer(s: PointerSample): void {
      const known = pointers.get(s.pointerId);
      if (s.type === 'down') {
        if (known) pointers.delete(s.pointerId);
        const claimed = tool !== null && tool.pointer(s);
        pointers.set(s.pointerId, {
          id: s.pointerId, kind: s.pointerType, x: s.x, y: s.y, startX: s.x, startY: s.y, startTime: s.time, button: s.button,
          dragging: false, alone: true, claimed,
        });
        if (!claimed) regroup();
        return;
      }
      if (!known) {
        // A pointer that is not pressed: a tool may still want to follow it (a preview under the cursor).
        if (s.type === 'move' && tool !== null) tool.pointer(s);
        return;
      }
      const taken = tool !== null && tool.pointer(s);
      if (known.claimed || taken) {
        const was = known.claimed;
        known.claimed = true;
        if (s.type === 'up' || s.type === 'cancel') pointers.delete(s.pointerId);
        if (!was) regroup();
        return;
      }
      if (s.type === 'move') move(known, s);
      else lift(known, s);
    },

    wheel(s: WheelSample): void {
      // Shift with a wheel arrives as a sideways scroll on some systems.
      let d = s.deltaY !== 0 ? s.deltaY : s.deltaX;
      if (!Number.isFinite(d)) return;
      if (s.deltaMode === 1) d *= LINE_PX;
      else if (s.deltaMode === 2) d *= 800;
      d = Math.max(-400, Math.min(400, d));
      zoom *= Math.exp(-d * (s.ctrl ? PINCH_WHEEL_RATE : WHEEL_RATE));
    },

    keyDown(code: string): void {
      keys.add(code);
      fresh.add(code);
      tapped.delete(code);
      expiring.delete(code);
    },
    keyUp(code: string): void {
      if (fresh.has(code)) tapped.add(code);
      else keys.delete(code);
    },

    reset(): void {
      let claimed = false;
      for (const p of pointers.values()) claimed = claimed || p.claimed;
      if (claimed && tool) tool.cancel();
      pointers.clear();
      keys.clear();
      fresh.clear();
      tapped.clear();
      expiring.clear();
      twistHeld = 0;
      twistOpen = false;
    },

    setStick(next: Vec3): void {
      const c = (x: number): number => (Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0);
      stick = [c(next[0]), c(next[1]), c(next[2])];
    },

    setTool(next: PointerTaker | null): void {
      if (next === tool) return;
      let claimed = false;
      for (const p of [...pointers.values()]) {
        if (!p.claimed) continue;
        claimed = true;
        pointers.delete(p.id);
      }
      if (claimed && tool) tool.cancel();
      tool = next;
    },

    onTap(fn: (tap: Tap) => void): () => void {
      tapListeners.add(fn);
      return () => tapListeners.delete(fn);
    },

    take(width: number, height: number): InputFrame {
      for (const code of expiring) keys.delete(code);
      expiring.clear();
      for (const code of tapped) expiring.add(code);
      tapped.clear();
      fresh.clear();
      const frame: InputFrame = { dragX, dragY, panX, panY, zoom, twist, keys, stick, width, height };
      dragX = dragY = panX = panY = twist = 0;
      zoom = 1;
      return frame;
    },

    activePointers: camera,
  };
}

/** A frame in which nothing happened, for rigs driven without a visitor (tests, a still capture). */
export function idleInput(width = 1280, height = 720): InputFrame {
  return { dragX: 0, dragY: 0, panX: 0, panY: 0, zoom: 1, twist: 0, keys: new Set<string>(), stick: ZERO3, width, height };
}
