// The browser side of the input layer: listens on the canvas and the window and feeds
// gestures.ts. Pointer events only, never mouse or touch events.
//
// The one thing to know before changing anything: a key reaches the camera only when nothing
// that takes typing or arrow keys has the focus, and never with Ctrl or the command key held.
// Without the first rule the arrow keys would orbit the camera while a visitor nudges a slider;
// without the second, W would fly forward on the way to closing the tab. Pointers are captured
// on the canvas, so a drag that leaves the canvas keeps going and one that started on a panel
// never arrives here at all.
import { type Gestures, type PointerSample } from './gestures';

const kindOf = (type: string): 'mouse' | 'touch' | 'pen' => (type === 'touch' || type === 'pen' ? type : 'mouse');

/** True when a key event belongs to whatever has the focus, not to the camera. */
function belongsToControl(target: EventTarget | null, canvas: HTMLElement): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target === canvas || target === document.body || target === document.documentElement) return false;
  if (target.isContentEditable) return true;
  // Anything focusable takes keys of its own: a field its text, a slider its arrows, a button its space.
  return target.matches('input, textarea, select, button, a[href], summary, [tabindex], [role="slider"], [role="tab"], [role="menuitem"], [role="option"]');
}

/**
 * Wire a canvas to a gesture reader. Returns the function that removes every listener.
 * The canvas is made focusable if it is not, so the camera can be reached and driven by
 * keyboard alone, and is told not to scroll or zoom the page under a finger.
 */
export function attachInput(canvas: HTMLElement, gestures: Gestures): () => void {
  const stop = new AbortController();
  const opts = { signal: stop.signal } as const;
  canvas.style.touchAction = 'none';
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;

  const sample = (ev: PointerEvent, type: PointerSample['type']): PointerSample => {
    const box = canvas.getBoundingClientRect();
    return {
      type, x: ev.clientX - box.left, y: ev.clientY - box.top, pointerId: ev.pointerId, pointerType: kindOf(ev.pointerType),
      button: ev.button, buttons: ev.buttons, shift: ev.shiftKey, alt: ev.altKey, ctrl: ev.ctrlKey || ev.metaKey, time: ev.timeStamp,
    };
  };

  canvas.addEventListener('pointerdown', (ev) => {
    // Take the focus from whatever panel control had it, so the keys fly the camera again.
    if (document.activeElement !== canvas) canvas.focus({ preventScroll: true });
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured; its events still arrive while it is over the canvas.
    }
    gestures.pointer(sample(ev, 'down'));
    // Keep a middle press from starting the browser's own scroll mode, and a touch from selecting text.
    if (ev.pointerType !== 'mouse' || ev.button === 1) ev.preventDefault();
  }, opts);
  canvas.addEventListener('pointermove', (ev) => gestures.pointer(sample(ev, 'move')), opts);
  canvas.addEventListener('pointerup', (ev) => gestures.pointer(sample(ev, 'up')), opts);
  canvas.addEventListener('pointercancel', (ev) => gestures.pointer(sample(ev, 'cancel')), opts);
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault(), opts);
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    gestures.wheel({ deltaX: ev.deltaX, deltaY: ev.deltaY, deltaMode: ev.deltaMode, ctrl: ev.ctrlKey });
  }, { signal: stop.signal, passive: false });

  window.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || belongsToControl(ev.target, canvas)) return;
    gestures.keyDown(ev.code);
    // The arrow keys would scroll the page, and Alt alone would open the browser's menu.
    if (ev.code.startsWith('Arrow') || ev.code === 'AltLeft' || ev.code === 'AltRight') ev.preventDefault();
  }, opts);
  // A release always counts, wherever the focus went meanwhile: a key must never stay down.
  window.addEventListener('keyup', (ev) => {
    gestures.keyUp(ev.code);
    if (ev.code === 'AltLeft' || ev.code === 'AltRight') ev.preventDefault();
  }, opts);
  window.addEventListener('blur', () => gestures.reset(), opts);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) gestures.reset();
  }, opts);

  return () => {
    stop.abort();
    gestures.reset();
  };
}
