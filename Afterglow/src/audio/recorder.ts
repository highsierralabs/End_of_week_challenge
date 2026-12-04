// Video export: the visualizer's canvas and the master output recorded together by one
// MediaRecorder (architecture section 8), saved as MP4 or WebM, whichever the browser offers.
//
// Before changing: the audio track belongs to the host's MediaStream and is shared, so only the
// canvas track made here is stopped when the recording ends. MediaRecorder's WebM files carry no
// duration in their header; players work it out on load, and the dev page's check seeks to the end
// to read it.

/** In order of preference: MP4 where the browser can write it (Safari, newer Chrome), else WebM. */
export const VIDEO_TYPES = ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] as const;

export interface RecordVideoOptions {
  canvas: HTMLCanvasElement;
  audio: MediaStream;
  fps?: number;
  videoBitsPerSecond?: number;
  /** Seconds recorded so far, about four times a second. */
  onProgress?: (seconds: number) => void;
}

export interface VideoRecording {
  /** Stop and resolve with the whole file. Safe to call more than once. */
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

/** Start recording now. Throws when the browser cannot record (check canRecordVideo first). */
export function recordVideo(opts: RecordVideoOptions): VideoRecording {
  const mimeType = typeof MediaRecorder === 'function' ? pickVideoType((t) => MediaRecorder.isTypeSupported(t)) : null;
  if (!mimeType) throw new Error('This browser cannot record video.');
  const canvasStream = opts.canvas.captureStream(opts.fps ?? 60);
  const stream = new MediaStream([...canvasStream.getVideoTracks(), ...opts.audio.getAudioTracks()]);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: opts.videoBitsPerSecond ?? 8_000_000,
    audioBitsPerSecond: 192_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const t0 = performance.now();
  const timer = opts.onProgress ? setInterval(() => opts.onProgress?.((performance.now() - t0) / 1000), 250) : null;
  // A timeslice, so a long recording reaches us in pieces rather than as one buffer at the end.
  recorder.start(1000);

  let done: Promise<Blob> | null = null;
  const release = (): void => {
    if (timer !== null) clearInterval(timer);
    for (const t of canvasStream.getVideoTracks()) t.stop();
  };
  return {
    mimeType,
    stop() {
      if (done) return done;
      done = new Promise<Blob>((resolve, reject) => {
        const finish = (): void => {
          release();
          resolve(new Blob(chunks, { type: mimeType }));
        };
        if (recorder.state === 'inactive') {
          finish();
          return;
        }
        recorder.onstop = finish;
        recorder.onerror = () => {
          release();
          reject(new Error('The recording failed.'));
        };
        recorder.stop();
      });
      return done;
    },
  };
}
