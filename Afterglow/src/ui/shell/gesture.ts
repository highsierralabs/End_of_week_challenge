// Undo keys for one gesture at a time. The store coalesces edits that share a key and arrive
// within a moment of each other; a held stepper button sends many, and they should be one undo
// step. But two separate presses, or two different controls, are two gestures and two steps.
// `useGestureKey` hands out a key that changes whenever a new press or key press begins on the
// control it is bound to.
//
// Before changing it: bind the returned handlers on a wrapper around the control (capture phase,
// so the kit control's own handlers cannot stop them). The wrapper should be `display: contents`
// so it does not change the layout. Ids come from one counter for the whole page, so two controls
// can never share a key, whatever their names.

import { useRef } from 'preact/hooks';

let seq = 0;

/** A fresh gesture id, unique in this page. */
export function nextGesture(): number {
  return ++seq;
}

export interface GestureKey {
  /** The key for an edit made now: the same for the whole of one press or held key. */
  key(): string;
  /** Start a new gesture by hand (a new run of taps, say). */
  begin(): void;
  /** Handlers for the wrapper around the control. */
  bind: {
    onPointerDownCapture: () => void;
    onKeyDownCapture: (e: { repeat: boolean }) => void;
  };
}

export function useGestureKey(name: string): GestureKey {
  const id = useRef(0);
  const begin = () => {
    id.current = nextGesture();
  };
  return {
    key: () => `${name}:${id.current}`,
    begin,
    bind: {
      onPointerDownCapture: begin,
      onKeyDownCapture: (e) => {
        if (!e.repeat) begin();
      },
    },
  };
}
