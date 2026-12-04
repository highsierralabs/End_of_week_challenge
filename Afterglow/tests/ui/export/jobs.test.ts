// Tests for the export dialog's jobs (src/ui/export/jobs.ts) with controlled animation frames,
// timers, host and recorder: who owns the transport and the stage while a video records, what
// cancelling releases and when, and what a visitor is told when a job fails.
//
// Most cases are the demonstrations from the 2026-12-03 view reviews
// (docs/reviews/ui-review-a-20261203.md and ui-review-b-20261203.md), moved in as regression
// tests with their assertions as the reviewers wrote them; each names its finding. Two rigs are
// kept as the reviewers built them: `setupA` (real timers, a recorder the test controls) and
// `rig` (fake timers, a host whose loop setting is recorded at each play).

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecordVideoOptions } from '../../../src/audio/recorder';
import { addSection, createStorage, createStore, emptySong } from '../../../src/state';
import { createVideoJob, createWavJob } from '../../../src/ui/export/jobs';
import { VIDEO_SIZES, videoSize } from '../../../src/ui/export/video';
import { toast } from '../../../src/ui/kit';
import { type AppLike } from '../../../src/ui/scene/app';
import { stageArbiter } from '../../../src/ui/scene/arbiter';

const { recorder, dispose, save } = vi.hoisted(() => ({
  recorder: vi.fn(), dispose: vi.fn(), save: vi.fn(),
}));
vi.mock('../../../src/audio', () => ({
  canRecordVideo: () => true,
  pickVideoType: () => 'video/mp4',
  recordVideo: recorder,
  fileNameFor: (title: string, extension: string) => title + '.' + extension,
  saveBlob: save,
}));
vi.mock('../../../src/viz', () => ({
  createStage: () => ({ width: VIDEO_SIZES[0]!.width, height: VIDEO_SIZES[0]!.height, resize() {}, renderOnce() {}, dispose }),
}));
vi.mock('../../../src/ui/export/titleCard', () => ({ createTitleCard: () => ({ draw() {} }) }));
vi.mock('../../../src/ui/scene/useStage', () => ({ registerStage: () => () => undefined }));
vi.mock('../../../src/ui/kit', () => ({ toast: vi.fn() }));

const cleanup: (() => void)[] = [];
beforeEach(() => {
  recorder.mockImplementation(() => ({ mimeType: 'video/mp4', stop: async () => new Blob(['test frames']) }));
});
afterEach(() => {
  for (const fn of cleanup.splice(0).reverse()) fn();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function stubPage() {
  const frames = new Map<number, () => void>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { frames.set(++id, fn); return id; });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  const doc = Object.assign(new EventTarget(), {
    hidden: false, body: { appendChild() {} },
    createElement: () => ({ style: {}, remove() {}, setAttribute() {}, getContext: () => ({ drawImage() {} }) }),
  });
  vi.stubGlobal('document', doc);
  return { frames, doc };
}

/** Review A's rig: real timers, a running host with no audio clock. */
function setupA() {
  const store = createStore({ storage: createStorage(), initial: emptySong() });
  const { frames } = stubPage();
  const host = {
    state: 'running', resume: async () => {}, stop() {}, panic() {}, play() {}, setLoop() {},
    outputStream: () => ({}), onEnded: () => () => {},
  };
  const job = createVideoJob({ store, host } as unknown as AppLike);
  const start = () => job.start({ scene: 'horizon', size: VIDEO_SIZES[0]!, range: { kind: 'song' } });
  async function framesThroughStart() {
    await Promise.resolve();
    for (let n = 0; n < 3; n++) {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const fn of callbacks) fn();
      await Promise.resolve();
    }
  }
  return { store, start, job, framesThroughStart };
}

/** Review B's rig: fake timers, a host that records the loop in force at each play. */
function rig() {
  vi.useFakeTimers();
  const { frames, doc } = stubPage();
  const store = createStore({ initial: addSection(emptySong()), storage: createStorage() });
  let loop: number | null = null;
  const atPlay: (number | null)[] = [];
  const states = new Set<() => void>();
  const host = {
    state: 'running', error: '', context: { currentTime: 10 } as { currentTime: number } | null, node: null,
    resume: async () => {}, stop: vi.fn(), panic() {}, outputStream: () => ({}),
    play() { atPlay.push(loop); }, setLoop(index: number | null) { loop = index; },
    onEnded: () => () => {}, onState(fn: () => void) { states.add(fn); return () => states.delete(fn); },
  };
  const job = createVideoJob({ store, host } as unknown as AppLike);
  const opts = { size: videoSize('720p'), scene: 'horizon', range: { kind: 'song' } as const };
  cleanup.push(() => { job.cancel(); store.dispose(); });
  function threeFrames() {
    for (let n = 0; n < 3; n++) {
      const work = Array.from(frames.values());
      frames.clear();
      for (const cb of work) cb();
    }
  }
  return { host, job, doc, states, opts, atPlay, threeFrames, store, loop: () => loop };
}

// Review finding A25 (ui-review-a), the same defect as B10: the cleanup was registered with the
// cancel action only after the warm-up, so a cancel during it left the stage claimed.
test('cancel during preparation releases the recording stage without another frame (review A25)', async () => {
  const { store, start, job, framesThroughStart } = setupA();
  const pending = start();
  await Promise.resolve();
  expect(stageArbiter.list().filter(c => c.kind === 'record')).toHaveLength(1);
  try {
    job.cancel();
    expect(job.state.peek().phase).toBe('cancelled');
    expect(stageArbiter.list().filter(c => c.kind === 'record').length).toBe(0);
  } finally {
    await framesThroughStart();
    await pending;
    store.dispose();
  }
});

// Review finding B10 (ui-review-b): the cancelled job's late cleanup restored the studio loop
// over the retry's section loop.
test('a cancelled preparation cannot reset the next recording loop (review B10)', async () => {
  const r = rig();
  const first = r.job.start(r.opts);
  await Promise.resolve();
  r.job.cancel();
  const second = r.job.start({ ...r.opts, range: { kind: 'section', section: 1, loops: 2 } });
  await Promise.resolve();
  r.threeFrames();
  await Promise.all([first, second]);
  expect(r.atPlay).toEqual([1]);
});

test('a cancelled warm-up ends without waiting for frames, and gives the studio its loop back at once', async () => {
  const r = rig();
  r.store.select({ sectionId: r.store.song.peek().sections[1]!.id });
  r.store.loopSection.value = true;
  const first = r.job.start({ ...r.opts, range: { kind: 'section', section: 0, loops: 1 } });
  await Promise.resolve();
  expect(r.loop()).toBe(0);
  r.job.cancel();
  // The studio loops its own selected section again, before any further frame or timer.
  expect(r.loop()).toBe(1);
  // The start promise settles with no frame run.
  await first;
  expect(r.atPlay).toEqual([]);
});

test('starting a recording twice uses one recorder and cancellation releases it', async () => {
  const stop = vi.fn(async () => new Blob());
  recorder.mockReturnValue({ stop, mimeType: 'video/mp4' });
  const { store, start, job, framesThroughStart } = setupA();
  try {
    const a = start();
    const b = start();
    await framesThroughStart();
    await Promise.all([a, b]);
    expect(recorder).toHaveBeenCalledTimes(1);
    job.cancel();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(stageArbiter.list()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  } finally { job.cancel(); store.dispose(); }
});

test('cancelling a running video relinquishes its stage and ends the job', async () => {
  const r = rig();
  const start = r.job.start(r.opts);
  await Promise.resolve();
  r.threeFrames();
  await start;
  expect(stageArbiter.list().some(c => c.kind === 'record' && c.active)).toBe(true);
  r.job.cancel();
  expect(stageArbiter.list()).toEqual([]);
  expect(r.job.preview.peek()).toBeNull();
  expect(r.job.state.peek().phase).toBe('cancelled');
});

// Review finding B20 (ui-review-b): the cleanup cleared the hidden-tab warning before the
// finished card could show it.
test('a saved recording keeps the warning that its picture froze (review B20)', async () => {
  const r = rig();
  const start = r.job.start(r.opts);
  await Promise.resolve();
  r.threeFrames();
  await start;
  r.doc.hidden = true;
  r.doc.dispatchEvent(new Event('visibilitychange'));
  expect(r.job.hiddenWarning.peek()).toBe(true);
  r.doc.hidden = false;
  r.doc.dispatchEvent(new Event('visibilitychange'));
  r.job.stop();
  await vi.advanceTimersByTimeAsync(0);
  expect(r.job.state.peek().phase).toBe('done');
  expect(r.job.hiddenWarning.peek()).toBe(true);
  // The next recording starts without it.
  const again = r.job.start(r.opts);
  expect(r.job.hiddenWarning.peek()).toBe(false);
  await Promise.resolve();
  r.threeFrames();
  await again;
});

// Review finding A20 (ui-review-a): the recorder reported its failure at once (onError), but
// the job learned of it only at Stop, and the card went on saying "Recording".
test('encoder failure reaches the recording card immediately (review A20)', async () => {
  let fail: (() => void) | undefined;
  recorder.mockImplementation((opts: RecordVideoOptions) => {
    const error = new Error('Encoder stopped');
    fail = () => opts.onError?.(error);
    return { stop: () => Promise.reject(error), mimeType: 'video/mp4' };
  });
  const { store, start, job, framesThroughStart } = setupA();
  try {
    const pending = start();
    await framesThroughStart();
    await pending;
    expect(job.state.peek().phase).toBe('recording');
    fail!();
    await Promise.resolve();
    expect(job.state.peek().phase).toBe('failed');
    // Everything is released and the visitor reads why.
    expect(stageArbiter.list().filter(c => c.kind === 'record')).toHaveLength(0);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(job.preview.peek()).toBeNull();
    expect(job.state.peek()).toEqual({ phase: 'failed', message: 'Encoder stopped. Nothing was saved.' });
    expect(save).not.toHaveBeenCalled();
  } finally { job.cancel(); store.dispose(); }
});

// Review finding B13 (ui-review-b): with the audio host gone, neither the ended event nor the
// audio clock could end the recording, and it said "Recording" for good.
test('an audio host fault ends the recording with an error (review B13)', async () => {
  const r = rig();
  const start = r.job.start(r.opts);
  await Promise.resolve();
  r.threeFrames();
  await start;
  r.host.context = null;
  r.host.state = 'failed';
  r.host.error = 'Sound engine stopped';
  for (const cb of r.states) cb();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(r.job.state.peek().phase).toBe('failed');
  // Said plainly, the listener let go, and nothing saved.
  expect(r.job.state.peek()).toEqual({ phase: 'failed', message: 'Sound engine stopped. Nothing was saved.' });
  expect(r.states.size).toBe(0);
  expect(stageArbiter.list()).toEqual([]);
  expect(save).not.toHaveBeenCalled();
});

test('a host that fails during the warm-up ends the job before it records', async () => {
  const r = rig();
  const start = r.job.start(r.opts);
  await Promise.resolve();
  r.host.state = 'failed';
  r.host.error = 'The sound engine stopped with an error.';
  for (const cb of r.states) cb();
  expect(r.job.state.peek().phase).toBe('failed');
  await start;
  expect(recorder).not.toHaveBeenCalled();
  expect(r.atPlay).toEqual([]);
  expect(stageArbiter.list()).toEqual([]);
});

test('a context suspended while recording (a state notice with the host still running) does not end it', async () => {
  const r = rig();
  const start = r.job.start(r.opts);
  await Promise.resolve();
  r.threeFrames();
  await start;
  for (const cb of r.states) cb();
  expect(r.job.state.peek().phase).toBe('recording');
});

// Review finding B16 (ui-review-b): a render that failed after the dialog closed said so only
// in the hidden card.
test('a failed background WAV announces the error outside the card (review B16)', async () => {
  const store = createStore({ initial: emptySong(), storage: createStorage() });
  cleanup.push(() => store.dispose());
  let reject: (e: Error) => void = () => undefined;
  const pending = new Promise<Blob>((_, r) => { reject = r; });
  const renderWav = vi.fn(() => pending);
  const job = createWavJob({ store, host: { renderWav } } as unknown as AppLike);
  const work = job.start({ kind: 'song' });
  await job.start({ kind: 'song' });
  expect(renderWav).toHaveBeenCalledTimes(1);
  reject(new Error('Render worker stopped'));
  await work;
  expect(job.state.peek().message).toBe('Render worker stopped');
  expect(toast).toHaveBeenCalled();
  expect(vi.mocked(toast).mock.calls.at(-1)![0]).toBe('The WAV could not be made: Render worker stopped');
});

test('a cancelled WAV is not announced as a failure', async () => {
  const store = createStore({ initial: emptySong(), storage: createStorage() });
  cleanup.push(() => store.dispose());
  const renderWav = vi.fn((_song: unknown, opts: { signal: AbortSignal }) => new Promise<Blob>((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('Cancelled'), { name: 'AbortError' })));
  }));
  const job = createWavJob({ store, host: { renderWav } } as unknown as AppLike);
  const work = job.start({ kind: 'song' });
  job.cancel();
  await work;
  expect(job.state.peek().phase).toBe('cancelled');
  expect(toast).not.toHaveBeenCalled();
});
