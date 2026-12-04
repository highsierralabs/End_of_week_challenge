// The door of src/sim/core for the main thread: the client that owns the simulation worker, the
// core class for headless use, and the trail store (plan T08).
//
// The one thing to know before changing anything: importing this file must not start anything.
// The worker is created by `createSimClient()`; `SimCore` is here for Node tests, scripts and
// headless scenario checks. The app needs only `createSimClient` (client.ts loads the core by
// itself if it ever has to run it on the main thread), and nothing here may import the DOM or
// the interface's libraries: eslint holds src/sim to that.
export { SimCore, ESCAPE_EXTENTS, ESCAPE_MIN_M, FROZEN_STEPS, type SimCoreOptions } from './core';
export { EXTRA_DISABLED, MERGER_SYSTEM_ID } from './ids';
export {
  createSimClient, connectLocal, connectWorker, MAIN_THREAD_BUDGET_MS,
  type Cell, type Connect, type CorePort, type MakeCell, type SimClient, type SimClientOptions, type SimMode,
} from './client';
export { createShell, type FromCore, type Post, type WireSnapshot } from './shell';
export {
  createTrailStore, EXTRA_TRAILS, TRAIL_ANGLE, TRAIL_POINTS, TRAIL_STRIDE,
  type Trail, type TrailStore, type TrailsExtra,
} from './trails';
export { WORLD_CAPACITY, createWorld, readBody, type SimWorld } from './world';
