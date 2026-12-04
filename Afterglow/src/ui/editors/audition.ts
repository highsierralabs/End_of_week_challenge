// Auditioning from the editors: a note played through the store when a step is placed, a note is
// added or moved, or a row label or key is pressed. A short blip releases itself; a held key is
// released by the caller. Everything still sounding is released when the editor unmounts.
//
// Before changing it: the host takes velocity as 0..1, notes hold 1..127. Without a host the
// store ignores these calls, so the editors work the same with no audio.

import { useEffect, useMemo, useRef } from 'preact/hooks';
import { type Store } from '../../state';

export interface Audition {
  /** Play and release after `ms`. */
  blip(pitch: number, velocity: number, ms?: number): void;
  hold(pitch: number, velocity: number): void;
  release(pitch: number): void;
  releaseAll(): void;
}

export function useAudition(store: Store, trackId: string): Audition {
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout> | null>());
  const track = useRef(trackId);
  const api = useMemo<Audition>(() => {
    const stop = (pitch: number) => {
      const t = timers.current.get(pitch);
      if (t) clearTimeout(t);
      timers.current.delete(pitch);
      store.release(track.current, pitch);
    };
    const start = (pitch: number, velocity: number) => {
      if (timers.current.has(pitch)) stop(pitch);
      store.audition(track.current, pitch, Math.max(0.05, Math.min(1, velocity / 127)));
    };
    return {
      blip(pitch, velocity, ms = 180) {
        start(pitch, velocity);
        timers.current.set(pitch, setTimeout(() => stop(pitch), ms));
      },
      hold(pitch, velocity) {
        start(pitch, velocity);
        timers.current.set(pitch, null);
      },
      release: stop,
      releaseAll() {
        for (const p of [...timers.current.keys()]) stop(p);
      },
    };
  }, [store]);
  // A different track: let the old one's notes go first.
  useEffect(() => {
    if (track.current !== trackId) api.releaseAll();
    track.current = trackId;
  }, [trackId, api]);
  useEffect(() => () => api.releaseAll(), [api]);
  return api;
}
