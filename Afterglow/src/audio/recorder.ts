// Video export: the visualizer's canvas and the master output recorded together by one
// MediaRecorder (architecture section 8), saved as MP4 or WebM, whichever the browser offers.
//
// Before changing: a recording must come back whole or say it failed. The error, data and stop
// handlers are installed before the recorder starts, and the file is resolved only from the stop
// event (which follows the last data event), so neither an error during capture nor a final chunk
// can be missed whenever `stop()` is called. Setup failures release the canvas capture before the
// error is thrown. The audio track belongs to the host's MediaStream and is shared, so only the
// canvas track made here is ever stopped. MediaRecorder's WebM files carry no duration in their
// header; players work it out on load, and the dev page's check seeks to the end to read it.

/** In order of preference: MP4 where the browser can write it (Safari, newer Chrome), else WebM. */
export const VIDEO_TYPES = ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] as const;

/** How long `stop()` waits for the recorder's stop event before giving up with an error. */
export const STOP_TIMEOUT_MS = 15_000;

export interface RecordVideoOptions {
  canvas: HTMLCanvasElement;
  audio: MediaStream;
  fps?: number;
  videoBitsPerSecond?: number;
  /** Seconds recorded so far, about four times a second, from when the recorder has started. */
  onProgress?: (seconds: number) => void;
  /**
   * Called once if the recording fails while it runs (the encoder gave up, a track broke), so a
   * caller can say so at once instead of at `stop()`. `stop()` rejects with the same error.
   */
  onError?: (error: Error) => void;
}

export interface VideoRecording {
  /**
   * Stop and resolve with the whole file, including the last chunk; reject if the recording
   * failed at any point. Safe to call more than once: every call returns the same promise.
   */
  stop(): Promise<Blob>;
  /** The container and codecs being written, as given to MediaRecorder. */
  readonly mimeType: string;
}

/** The first type MediaRecorder can write, or null. */
export function pickVideoType(isSupported: (type: string) => boolean): string | null {
  for (const t of VIDEO_TYPES) {
    try {
      if (isSupported(t)) return t;
    } catch {
      // A browser that throws for a type does not support it.
    }
  }
  return null;
}

/** True when this browser can record the canvas and the sound into a video. */
export function canRecordVideo(): boolean {
  return (
    typeof MediaRecorder === 'function' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    pickVideoType((t) => MediaRecorder.isTypeSupported(t)) !== null
  );
}

function asError(err: unknown, fallback: string): Error {
  if (err instanceof Error) return err;
  // A MediaRecorder error event carries a DOMException in `error` (older builds: none at all).
  const inner = (err as { error?: unknown } | null | undefined)?.error;
  if (inner instanceof Error) return new Error(`${fallback} ${inner.message}`.trim());
  return new Error(fallback);
}

/** Start recording now. Throws when the browser cannot record (check canRecordVideo first). */
export function recordVideo(opts: RecordVideoOptions): VideoRecording {
  const mimeType = typeof MediaRecorder === 'function' ? pickVideoType((t) => MediaRecorder.isTypeSupported(t)) : null;
  if (!mimeType) throw new Error('This browser cannot record video.');
  const canvasStream = opts.canvas.captureStream(opts.fps ?? 60);

  let timer: ReturnType<typeof setInterval> | null = null;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let released = false;
  /** Stop the progress timer and the canvas capture (never the shared audio track). Runs once. */
  const release = (): void => {
    if (released) return;
    released = true;
    if (timer !== null) clearInterval(timer);
    if (stopTimer !== null) clearTimeout(stopTimer);
    timer = null;
    stopTimer = null;
    for (const t of canvasStream.getVideoTracks()) t.stop();
  };

  let recorder: MediaRecorder;
  try {
    const stream = new MediaStream([...canvasStream.getVideoTracks(), ...opts.audio.getAudioTracks()]);
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: opts.videoBitsPerSecond ?? 8_000_000,
      audioBitsPerSecond: 192_000,
    });
  } catch (err) {
    release();
    throw err;
  }

  const chunks: Blob[] = [];
  let failure: Error | null = null;
  let settled = false;
  let resolveDone: (blob: Blob) => void = () => undefined;
  let rejectDone: (err: Error) => void = () => undefined;
  const done = new Promise<Blob>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  // A failure may settle the promise before anyone calls stop(); that is not an unhandled error,
  // since stop() hands the same rejected promise to the caller.
  done.catch(() => undefined);

  const settle = (): void => {
    if (settled) return;
    settled = true;
    release();
    if (failure) rejectDone(failure);
    else resolveDone(new Blob(chunks, { type: mimeType }));
  };
  const fail = (err: unknown): void => {
    if (settled) return;
    const first = failure === null;
    failure ??= asError(err, 'The recording failed.');
    if (first) opts.onError?.(failure);
    // A failed file is never wanted, so there is no need to wait for the stop event.
    settle();
  };

  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  recorder.onerror = (e: Event) => fail(e);
  // The stop event comes after the last data event, so the file is complete here. It also comes
  // when the recorder stops by itself (every track ended): what was recorded is the file.
  recorder.onstop = () => settle();

  try {
    // A timeslice, so a long recording reaches us in pieces rather than as one buffer at the end.
    recorder.start(1000);
  } catch (err) {
    settled = true;
    release();
    throw err;
  }

  if (opts.onProgress) {
    const t0 = performance.now();
    const onProgress = opts.onProgress;
    timer = setInterval(() => onProgress((performance.now() - t0) / 1000), 250);
  }

  return {
    mimeType,
    stop() {
      if (!settled && stopTimer === null) {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch (err) {
            fail(err);
          }
        }
        // Wait for the stop event (which brings the final chunk), but not forever: a recorder that
        // never reports back must not leave the caller saving for good.
        if (!settled) stopTimer = setTimeout(() => fail(new Error('The recording did not finish.')), STOP_TIMEOUT_MS);
      }
      return done;
    },
  };
}
