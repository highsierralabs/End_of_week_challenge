// Pointer input on the canvas. The last pointer position steers the falcon; after `idleMs` without a
// move (or with no pointer at all) there is no target and the falcon flies by itself.

export interface PointerInput {
  /** Writes the pointer position (0..1 from the left and from the top of the canvas) and returns true,
   *  or returns false when the pointer has been idle too long or was never seen. */
  read(now: number, out: { x: number; y: number }): boolean;
}

export function createInput(canvas: HTMLCanvasElement, idleMs: number, onActivity: () => void): PointerInput {
  let x = 0.5;
  let y = 0.5;
  let lastMove = -Infinity;

  const record = (event: PointerEvent): void => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    x = (event.clientX - rect.left) / rect.width;
    y = (event.clientY - rect.top) / rect.height;
    lastMove = performance.now();
    onActivity();
  };

  canvas.addEventListener('pointermove', record);
  canvas.addEventListener('pointerdown', (event) => {
    // A finger that drags off the canvas keeps steering until it lifts.
    if (event.pointerType !== 'mouse') {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // The pointer is already gone; nothing to capture.
      }
    }
    record(event);
  });

  return {
    read(now, out) {
      if (now - lastMove > idleMs) return false;
      out.x = x;
      out.y = y;
      return true;
    },
  };
}
