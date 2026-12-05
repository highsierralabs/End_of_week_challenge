// The frame loop (plan T14, architecture.md section 4): each animation frame it asks the worker
// to advance, takes the newest snapshot, moves the camera and draws. `createLoop` is the order
// of those steps with everything it touches passed in, so the Node tests run it with fakes;
// `runLoop` is the part that knows about animation frames and a hidden tab.
//
// The one thing to know before changing anything: the loop sends an `advance` only when every
// answer it is waiting for has arrived, so the worker never holds two. A `load` is answered by
// a snapshot too, so whoever loads a scene calls `expectAnswer()`; without that the snapshot of
// the load would be taken for the answer to an advance still on its way. Answers are counted as
// the client receives them (`answered()`, Rev 3), not once per frame: two can arrive between two
// frames (an advance and a load), and counting one left the loop waiting STALL_S for a phantom.
// Work that belongs to a
// snapshot (its events, the time bar's read-outs) is done once when the snapshot arrives, while
// the picture is drawn every frame from the newest one, because the camera moves between them.
import { type CameraState } from '../contracts/render';
import { type SimCommand, type SimSnapshot } from '../contracts/sim';

export interface LoopDeps {
  /** The simulation time to ask for this frame (the store's `targetTime`). Called once per frame. */
  targetTime(frameDt: number): number;
  send(command: SimCommand): void;
  /** The newest snapshot, or null before the first. */
  snapshot(): SimSnapshot | null;
  /** Wall milliseconds the worker may spend on one advance. */
  budgetMs(): number;
  updateCamera(dt: number, snapshot: SimSnapshot): CameraState;
  render(snapshot: SimSnapshot, camera: CameraState, dt: number): void;
  /** Called once for each snapshot, before the first frame drawn from it. */
  onSnapshot?(snapshot: SimSnapshot): void;
  /** Called after each drawn frame. */
  afterFrame?(snapshot: SimSnapshot, camera: CameraState, dt: number): void;
  /**
   * True when the caller tells the loop of every answer as it arrives, with `answered()` (Rev 3).
   * Left out, the loop counts a new newest snapshot at a frame as one answer, which undercounts
   * when two answers arrive between two frames.
   */
  answersCounted?: boolean;
}

export interface LoopStats {
  /** Frames drawn. */
  frames: number;
  /** Snapshots seen. */
  snapshots: number;
  /** `advance` commands sent. */
  advances: number;
  /** Wall seconds of the last frame, and a running mean of it. */
  dt: number;
  meanDt: number;
}

export interface Loop {
  /** Run one frame. `dt` is the wall time since the previous frame, seconds. */
  frame(dt: number): void;
  /** A command that is answered by a snapshot was just sent by someone else (a `load`). */
  expectAnswer(): void;
  /** One answer (a snapshot) has just been received. Used when `answersCounted` is set. */
  answered(): void;
  /** Answers the loop is still waiting for. */
  readonly awaiting: number;
  readonly stats: Readonly<LoopStats>;
  /** Resolves after `count` more frames have been drawn. */
  afterFrames(count: number): Promise<void>;
  /** Resolves when a snapshot newer than every command sent so far has been drawn. */
  afterAnswer(): Promise<void>;
}

/** A frame longer than this is counted as this long: a tab that was asleep does not leap ahead. */
export const MAX_FRAME_S = 0.25;
/** After this many wall seconds without an answer the loop stops waiting and asks again. */
export const STALL_S = 3;
/** Weight of the newest frame in the running mean of the frame time. */
const MEAN_WEIGHT = 0.05;

interface Waiter {
  frames: number;
  /** Snapshots that must arrive first. */
  answers: number;
  readonly resolve: () => void;
}

export function createLoop(deps: LoopDeps): Loop {
  let awaiting = 0;
  let waited = 0;
  let seen: SimSnapshot | null = null;
  const stats: LoopStats = { frames: 0, snapshots: 0, advances: 0, dt: 0, meanDt: 0 };
  const waiters: Waiter[] = [];

  const settle = (): void => {
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i]!;
      if (w.answers > 0) continue;
      w.frames--;
      if (w.frames <= 0) {
        waiters.splice(i, 1);
        w.resolve();
      }
    }
  };

  const countAnswer = (): void => {
    if (awaiting > 0) awaiting--;
    waited = 0;
    for (const w of waiters) if (w.answers > 0) w.answers--;
  };

  return {
    answered() {
      if (deps.answersCounted === true) countAnswer();
    },
    frame(rawDt) {
      const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, MAX_FRAME_S) : 0;
      stats.dt = dt;
      stats.meanDt = stats.meanDt === 0 ? dt : stats.meanDt + (dt - stats.meanDt) * MEAN_WEIGHT;

      // The newest snapshot first: an answer that came since the last frame frees the next advance.
      const snapshot = deps.snapshot();
      if (snapshot !== null && snapshot !== seen) {
        seen = snapshot;
        stats.snapshots++;
        if (deps.answersCounted !== true) countAnswer();
        deps.onSnapshot?.(snapshot);
      }

      // The clock counts every frame, sent or not, so a slow worker is asked for where time is now.
      const until = deps.targetTime(dt);
      if (awaiting > 0) {
        waited += dt;
        if (waited > STALL_S) {
          awaiting = 0;
          waited = 0;
        }
      }
      if (awaiting === 0) {
        awaiting = 1;
        waited = 0;
        stats.advances++;
        deps.send({ type: 'advance', until, budgetMs: deps.budgetMs() });
      }

      if (snapshot === null) return;
      const camera = deps.updateCamera(dt, snapshot);
      deps.render(snapshot, camera, dt);
      stats.frames++;
      deps.afterFrame?.(snapshot, camera, dt);
      if (waiters.length > 0) settle();
    },
    expectAnswer() {
      awaiting++;
      waited = 0;
    },
    get awaiting() {
      return awaiting;
    },
    stats,
    afterFrames(count) {
      return new Promise((resolve) => waiters.push({ frames: Math.max(1, count), answers: 0, resolve }));
    },
    afterAnswer() {
      // Every answer still on its way, and one more: the advance the next frame sends, which is
      // the first that is certain to come after everything sent before this call.
      return new Promise((resolve) => waiters.push({ frames: 1, answers: awaiting + 1, resolve }));
    },
  };
}

/** What `runLoop` needs of the page, so a test can stand in for it. */
export interface LoopHost {
  requestFrame(fn: (timeMs: number) => void): number;
  cancelFrame(handle: number): void;
  /** True while the tab is not shown. */
  hidden(): boolean;
  /** Hear the tab being hidden or shown. Returns the function that stops listening. */
  onVisibility(fn: () => void): () => void;
}

export interface LoopRunner {
  /** True while frames are being asked for. */
  readonly running: boolean;
  start(): void;
  stop(): void;
  dispose(): void;
}

/** Frames in a row that may throw before the loop gives up and reports. */
export const MAX_FAILURES = 3;

/**
 * Drive a loop from animation frames. While the tab is hidden no frame is asked for, and the
 * first frame after it is shown again counts no time. A frame that throws is reported; after
 * `MAX_FAILURES` in a row the loop stops, and `start()` tries again.
 */
export function runLoop(loop: Pick<Loop, 'frame'>, host: LoopHost, onError: (error: unknown, fatal: boolean) => void, onHidden?: () => void): LoopRunner {
  let handle: number | null = null;
  let wanted = false;
  let last: number | null = null;
  let failures = 0;

  const tick = (timeMs: number): void => {
    handle = null;
    if (!wanted) return;
    const dt = last === null ? 0 : (timeMs - last) / 1000;
    last = timeMs;
    try {
      loop.frame(dt);
      failures = 0;
    } catch (error) {
      failures++;
      const fatal = failures >= MAX_FAILURES;
      onError(error, fatal);
      if (fatal) {
        wanted = false;
        return;
      }
    }
    if (wanted && !host.hidden()) handle = host.requestFrame(tick);
  };

  const ask = (): void => {
    if (handle === null && wanted && !host.hidden()) handle = host.requestFrame(tick);
  };

  const stopListening = host.onVisibility(() => {
    if (host.hidden()) {
      if (handle !== null) host.cancelFrame(handle);
      handle = null;
      last = null;
      onHidden?.();
    } else {
      ask();
    }
  });

  return {
    get running() {
      return wanted;
    },
    start() {
      wanted = true;
      failures = 0;
      last = null;
      ask();
    },
    stop() {
      wanted = false;
      if (handle !== null) host.cancelFrame(handle);
      handle = null;
    },
    dispose() {
      this.stop();
      stopListening();
    },
  };
}
