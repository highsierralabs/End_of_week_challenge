// The studio's one animation loop. Everything that follows the playhead at screen rate (the
// position readout, the song grid's playhead line, the beat pulse) subscribes here and writes
// the DOM directly, so nothing drawn at 60 fps goes through a signal or a Preact render.
//
// Before changing it: subscribers get the same Position object every frame for that frame; they
// must not keep it or change it. The loop runs only while it has subscribers.

import { type Position } from '../contracts';

export interface Ticker {
  /** Call `cb` once per animation frame with the playhead now. Returns the unsubscribe function. */
  add(cb: (pos: Position) => void): () => void;
}

export function createTicker(positionNow: () => Position, raf: (cb: () => void) => number = (cb) => requestAnimationFrame(cb)): Ticker {
  const subs = new Set<(pos: Position) => void>();
  let running = false;
  const frame = () => {
    if (subs.size === 0) {
      running = false;
      return;
    }
    const pos = positionNow();
    for (const cb of subs) cb(pos);
    raf(frame);
  };
  return {
    add(cb) {
      subs.add(cb);
      if (!running) {
        running = true;
        raf(frame);
      }
      return () => {
        subs.delete(cb);
      };
    },
  };
}
