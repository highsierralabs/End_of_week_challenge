// Recording the picture to a WebM clip (plan T32, backlog E7): `MediaRecorder` on a stream of the
// picture, at a chosen size and length, with the sound track when there is one.
//
// The one thing to know before changing anything: the pipeline alone writes the picture canvas's
// size (plan T06), so a clip of another size is a copy. A 2D canvas of the clip's size is filled
// from the picture every animation frame (cover-fitted: the middle of the picture, cut to the
// clip's shape) and that canvas is recorded. A clip of the picture's own size records the picture
// canvas itself. Everything that does not need the page (the codec choice, the fit) is pure and
// tested in Node.

/** WebM types in order of preference, with and without sound. VP9 is sharper for the same size; VP8 plays everywhere WebM does. */
export const CLIP_TYPES_WITH_SOUND = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] as const;
export const CLIP_TYPES_SILENT = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'] as const;

/** The first type the browser can record, or null when it can record no WebM at all (Safari before 18.4). */
export function pickClipType(withSound: boolean, supported: (type: string) => boolean): string | null {
  for (const t of withSound ? CLIP_TYPES_WITH_SOUND : CLIP_TYPES_SILENT) {
    try {
      if (supported(t)) return t;
    } catch {
      // A browser that throws for a type it does not know has not got it.
    }
  }
  return null;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The part of a `sw` x `sh` source that fills a `dw` x `dh` frame without stretching: all of one side, the middle of the other. */
export function coverRect(sw: number, sh: number, dw: number, dh: number): Rect {
  const s = Math.max(1, sw);
  const t = Math.max(1, sh);
  const want = Math.max(1, dw) / Math.max(1, dh);
  if (s / t > want) {
    const width = t * want;
    return { x: (s - width) / 2, y: 0, width, height: t };
  }
  const height = s / want;
  return { x: 0, y: (t - height) / 2, width: s, height };
}

/** Bits per second for a clip: about 0.1 bit per pixel per frame, within 4 and 40 megabits. */
export function clipBitrate(width: number, height: number, fps: number): number {
  return Math.round(Math.min(40e6, Math.max(4e6, width * height * fps * 0.1)));
}

export interface ClipRequest {
  readonly source: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  readonly seconds: number;
  readonly fps: number;
  /** The sound to record with the picture, or null for a silent clip. */
  readonly audio: MediaStream | null;
  /** Called about ten times a second with the share of the clip recorded, 0 to 1. */
  readonly onProgress?: (share: number) => void;
  readonly signal?: AbortSignal;
}

export interface ClipResult {
  readonly blob: Blob;
  readonly type: string;
  /** Seconds actually recorded. */
  readonly seconds: number;
  /** True when the clip is larger than the picture it was copied from, so softer. */
  readonly upscaled: boolean;
}

/** Record a clip. Rejects when the browser cannot record WebM, or when aborted. */
export function recordClip(req: ClipRequest): Promise<ClipResult> {
  const withSound = req.audio !== null && req.audio.getAudioTracks().length > 0;
  const type = typeof MediaRecorder === 'undefined' ? null : pickClipType(withSound, (t) => MediaRecorder.isTypeSupported(t));
  if (type === null) return Promise.reject(new Error('This browser cannot record video to a file.'));

  const own = req.source.width === req.width && req.source.height === req.height;
  const upscaled = !own && (req.width > req.source.width || req.height > req.source.height);
  let copy: HTMLCanvasElement | null = null;
  let draw: CanvasRenderingContext2D | null = null;
  if (!own) {
    copy = document.createElement('canvas');
    copy.width = req.width;
    copy.height = req.height;
    draw = copy.getContext('2d', { alpha: false });
    if (!draw) return Promise.reject(new Error('This browser could not make a canvas for the clip.'));
    draw.imageSmoothingQuality = 'high';
  }
  // Everything from here on acquires something (the picture's own track, the copy loop's frame),
  // so a failure to make or start the recorder must give it all back before rejecting (T32 Rev 3).
  // Only the picture's own tracks are stopped: the sound's track is borrowed from the sound graph.
  let picture: MediaStream | null = null;
  const releaseOwn = (): void => {
    if (picture) for (const t of picture.getTracks()) t.stop();
    picture = null;
    if (copy) {
      copy.width = 0;
      copy.height = 0;
    }
  };
  let recorder: MediaRecorder;
  try {
    const own = (copy ?? req.source).captureStream(req.fps);
    picture = own;
    const tracks = [...own.getVideoTracks(), ...(withSound ? req.audio!.getAudioTracks() : [])];
    const stream = new MediaStream(tracks);
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: clipBitrate(req.width, req.height, req.fps) });
  } catch (e) {
    releaseOwn();
    return Promise.reject(e instanceof Error ? e : new Error('The browser could not start the recording.'));
  }
  const chunks: Blob[] = [];

  return new Promise<ClipResult>((resolve, reject) => {
    let frame = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    let started = 0;
    let aborted = false;
    let cleaned = false;
    const copyFrame = (): void => {
      if (draw && copy) {
        const r = coverRect(req.source.width, req.source.height, copy.width, copy.height);
        draw.drawImage(req.source, r.x, r.y, r.width, r.height, 0, 0, copy.width, copy.height);
      }
      frame = requestAnimationFrame(copyFrame);
    };
    const cleanUp = (): void => {
      if (cleaned) return;
      cleaned = true;
      if (frame !== 0) cancelAnimationFrame(frame);
      if (timer !== null) clearInterval(timer);
      releaseOwn();
      req.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      aborted = true;
      if (recorder.state !== 'inactive') recorder.stop();
    };
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onerror = () => {
      cleanUp();
      reject(new Error('The browser stopped the recording.'));
    };
    recorder.onstop = () => {
      cleanUp();
      if (aborted) {
        reject(new DOMException('The recording was stopped.', 'AbortError'));
        return;
      }
      const seconds = (performance.now() - started) / 1000;
      resolve({ blob: new Blob(chunks, { type: type.split(';')[0] }), type, seconds, upscaled });
    };
    req.signal?.addEventListener('abort', onAbort);
    if (req.signal?.aborted) {
      onAbort();
      cleanUp();
      reject(new DOMException('The recording was stopped.', 'AbortError'));
      return;
    }
    try {
      if (draw) copyFrame();
      started = performance.now();
      recorder.start(1000);
    } catch (e) {
      cleanUp();
      reject(e instanceof Error ? e : new Error('The browser could not start the recording.'));
      return;
    }
    timer = setInterval(() => {
      const share = (performance.now() - started) / 1000 / Math.max(0.1, req.seconds);
      req.onProgress?.(Math.min(1, share));
      if (share >= 1 && recorder.state === 'recording') recorder.stop();
    }, 100);
  });
}

/** Offer a file to the visitor to save. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  // Long enough for the browser to have started the download; the URL is then let go.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
