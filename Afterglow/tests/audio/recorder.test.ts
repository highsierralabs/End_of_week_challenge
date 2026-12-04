// The video recorder's life cycle with a fake MediaRecorder and fake timers: a failure during
// capture rejects the file, the final chunk is kept whenever stop() is called, a recorder that
// fails to start releases the canvas capture and the progress timer, stop() is idempotent and never
// touches the host's shared audio track, and a recorder that never reports back does not hang.
// The first three are the review's demonstrations (docs/reviews/engine-review-20261203.md,
// findings 1 and 21) with their assertions unchanged.
import { afterEach, expect, it, vi } from 'vitest';
import { STOP_TIMEOUT_MS, recordVideo } from '../../src/audio/recorder';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function video(throwOnStart = false) {
  vi.useFakeTimers();
  const videoTrack = { stop: vi.fn() };
  const audioTrack = { stop: vi.fn() };
  const made: Recorder[] = [];
  class Recorder {
    static isTypeSupported() {
      return true;
    }
    state = 'inactive';
    onerror?: (e?: unknown) => void;
    onstop?: () => void;
    ondataavailable?: (e: { data: Blob }) => void;
    stops = 0;
    constructor() {
      made.push(this);
    }
    start() {
      if (throwOnStart) throw new Error('encoder unavailable');
      this.state = 'recording';
    }
    stop() {
      this.stops++;
      this.state = 'inactive';
    }
  }
  vi.stubGlobal('MediaRecorder', Recorder);
  vi.stubGlobal('MediaStream', class {});
  const onProgress = vi.fn();
  const onError = vi.fn();
  function start(withError = false) {
    return recordVideo({
      canvas: { captureStream: () => ({ getVideoTracks: () => [videoTrack] }) } as unknown as HTMLCanvasElement,
      audio: { getAudioTracks: () => [audioTrack] } as unknown as MediaStream,
      onProgress,
      ...(withError ? { onError } : {}),
    });
  }
  return { start, videoTrack, audioTrack, onProgress, onError, recorder: () => made[made.length - 1]! };
}

it('review 1: a recorder failure during capture rejects the file', async () => {
  const t = video();
  const recording = t.start();
  const r = t.recorder();
  r.ondataavailable!({ data: new Blob(['partial']) });
  r.state = 'inactive';
  r.onerror?.();
  r.onstop?.();
  const outcome = await recording.stop().then(
    (b) => 'saved ' + b.size + ' bytes',
    () => 'rejected',
  );
  expect(outcome).toBe('rejected');
});

it('review 1: stop waits for the final chunk of an already inactive recorder', async () => {
  const t = video();
  const recording = t.start();
  const r = t.recorder();
  r.state = 'inactive';
  const p = recording.stop();
  r.ondataavailable!({ data: new Blob(['final']) });
  r.onstop?.();
  expect((await p).size).toBe(5);
});

it('review 21: a recorder start exception releases capture and progress', () => {
  const t = video(true);
  expect(t.start).toThrow('encoder unavailable');
  vi.advanceTimersByTime(1000);
  expect({ canvasStops: t.videoTrack.stop.mock.calls.length, audioStops: t.audioTrack.stop.mock.calls.length, progress: t.onProgress.mock.calls.length }).toEqual({
    canvasStops: 1,
    audioStops: 0,
    progress: 0,
  });
});

it('explicit video stop is idempotent and preserves host audio', async () => {
  const t = video();
  const recording = t.start();
  const p = recording.stop();
  expect(recording.stop()).toBe(p);
  t.recorder().ondataavailable!({ data: new Blob(['final']) });
  t.recorder().onstop!();
  expect((await p).size).toBe(5);
  expect(recording.stop()).toBe(p);
  expect(t.recorder().stops).toBe(1);
  expect([t.videoTrack.stop.mock.calls.length, t.audioTrack.stop.mock.calls.length]).toEqual([1, 0]);
});

it('a failure is reported once at once, releases capture, and stop() then rejects with it', async () => {
  const t = video();
  const recording = t.start(true);
  vi.advanceTimersByTime(600);
  const ticks = t.onProgress.mock.calls.length;
  expect(ticks).toBe(2);
  t.recorder().onerror!({ error: new Error('encoder lost') });
  t.recorder().onerror!({ error: new Error('again') });
  expect(t.onError).toHaveBeenCalledTimes(1);
  expect(String(t.onError.mock.calls[0]![0])).toContain('encoder lost');
  expect(t.videoTrack.stop).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1000);
  expect(t.onProgress.mock.calls.length).toBe(ticks);
  await expect(recording.stop()).rejects.toThrow('encoder lost');
  expect(t.audioTrack.stop).not.toHaveBeenCalled();
});

it('a recorder that stops by itself gives what it recorded', async () => {
  const t = video();
  const recording = t.start();
  const r = t.recorder();
  r.ondataavailable!({ data: new Blob(['abc']) });
  r.state = 'inactive';
  r.ondataavailable!({ data: new Blob(['de']) });
  r.onstop!();
  const blob = await recording.stop();
  expect(blob.size).toBe(5);
  expect(r.stops).toBe(0);
});

it('a recorder that never reports its stop rejects after the timeout instead of hanging', async () => {
  const t = video();
  const recording = t.start();
  const p = recording.stop();
  let outcome = 'pending';
  p.then(
    () => (outcome = 'resolved'),
    (e: Error) => (outcome = e.message),
  );
  vi.advanceTimersByTime(STOP_TIMEOUT_MS - 1);
  await Promise.resolve();
  expect(outcome).toBe('pending');
  vi.advanceTimersByTime(1);
  await Promise.resolve();
  await Promise.resolve();
  expect(outcome).toBe('The recording did not finish.');
  expect(t.videoTrack.stop).toHaveBeenCalledTimes(1);
});
