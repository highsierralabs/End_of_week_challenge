// The wire between the host (main thread) and the code it runs elsewhere: the AudioWorklet
// processor and the export worker. Both sides import these types and names, so they cannot drift.
//
// Before changing: the worklet bundles this file, so it may hold only types and constants. A
// change to a message shape must be made on both sides in the same edit.

import { type FromEngine, type Song } from '../contracts';

/** The name the worklet registers its processor under. */
export const PROCESSOR_NAME = 'afterglow-engine';

/**
 * What the worklet posts: everything the engine's `drain()` returned after one process call,
 * at most one post per call. `at` is the AudioContext frame at the end of that call, so the host
 * knows the exact audio time each frame's position belongs to.
 */
export interface WorkletBatch {
  at: number;
  msgs: FromEngine[];
}

/** What the worklet posts once if the engine ever throws: the processor keeps running silent. */
export interface WorkletFault {
  fault: string;
}

export type FromWorklet = WorkletBatch | WorkletFault;

/** The export worker's one job. */
export interface RenderJob {
  song: Song;
  sampleRate: number;
  section?: number;
  loops?: number;
  tail?: number;
}

/** What the export worker posts back. `wav` is a transferred 16-bit stereo WAV file. */
export type FromRenderWorker =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; wav: ArrayBuffer; frames: number; ms: number }
  | { type: 'error'; message: string };
