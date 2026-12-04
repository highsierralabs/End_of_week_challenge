// The video recording's state machine, pure so it can be tested without a browser. The video
// card drives it with events and draws whatever state it is in; nothing else decides what a
// visitor sees during a recording.
//
//   idle -> preparing -> recording -> tail -> saving -> done
//                \            \          \        \-> failed
//                 \------------\----------\-> cancelled (the visitor gave up; nothing is saved)
//   recording or tail -> saving on "stop and save" (a shorter file of what was recorded)
//
// Before changing: an event that does not apply to the current state returns the same object,
// so a late timer or a duplicate "ended" can never move a finished recording backwards.

export type RecordState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'preparing' }
  | { readonly phase: 'recording'; readonly elapsed: number; readonly expected: number }
  | { readonly phase: 'tail'; readonly elapsed: number; readonly expected: number }
  | { readonly phase: 'saving'; readonly elapsed: number }
  | { readonly phase: 'done'; readonly fileName: string; readonly bytes: number; readonly seconds: number }
  | { readonly phase: 'failed'; readonly message: string }
  | { readonly phase: 'cancelled' };

export type RecordEvent =
  | { type: 'start' }
  /** The recorder runs and the song plays; `expected` is the whole length with the tail. */
  | { type: 'began'; expected: number }
  /** Seconds recorded so far. */
  | { type: 'tick'; elapsed: number }
  /** The song reached its end; the tail is being recorded. */
  | { type: 'ended' }
  /** The tail is over, or the visitor pressed "stop and save". */
  | { type: 'stop' }
  | { type: 'saved'; fileName: string; bytes: number; seconds: number }
  | { type: 'fail'; message: string }
  | { type: 'cancel' }
  | { type: 'reset' };

export const IDLE: RecordState = Object.freeze({ phase: 'idle' });

export function recordStep(state: RecordState, event: RecordEvent): RecordState {
  switch (event.type) {
    case 'start':
      return state.phase === 'idle' || state.phase === 'done' || state.phase === 'failed' || state.phase === 'cancelled' ? { phase: 'preparing' } : state;
    case 'began':
      return state.phase === 'preparing' ? { phase: 'recording', elapsed: 0, expected: Math.max(0, event.expected) } : state;
    case 'tick':
      if ((state.phase === 'recording' || state.phase === 'tail') && Number.isFinite(event.elapsed) && event.elapsed >= state.elapsed) {
        return { ...state, elapsed: event.elapsed };
      }
      return state;
    case 'ended':
      return state.phase === 'recording' ? { phase: 'tail', elapsed: state.elapsed, expected: state.expected } : state;
    case 'stop':
      return state.phase === 'recording' || state.phase === 'tail' ? { phase: 'saving', elapsed: state.elapsed } : state;
    case 'saved':
      return state.phase === 'saving' ? { phase: 'done', fileName: event.fileName, bytes: event.bytes, seconds: event.seconds } : state;
    case 'fail':
      return isBusy(state) ? { phase: 'failed', message: event.message } : state;
    case 'cancel':
      return state.phase === 'preparing' || state.phase === 'recording' || state.phase === 'tail' ? { phase: 'cancelled' } : state;
    case 'reset':
      return isBusy(state) ? state : IDLE;
  }
}

/** True while a recording is being prepared, made or saved: the song is not the visitor's to play. */
export function isBusy(state: RecordState): boolean {
  return state.phase === 'preparing' || state.phase === 'recording' || state.phase === 'tail' || state.phase === 'saving';
}

/** 0..1 through the recording, for the progress bar; null while the amount is unknown. */
export function recordFraction(state: RecordState): number | null {
  if (state.phase === 'recording' || state.phase === 'tail') return state.expected > 0 ? Math.min(1, state.elapsed / state.expected) : null;
  if (state.phase === 'saving' || state.phase === 'done') return 1;
  return null;
}
