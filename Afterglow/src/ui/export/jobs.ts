// The export dialog's long-running work, kept outside its components so it survives the dialog
// closing: rendering a WAV in the export worker, and recording a video of the scene with the
// music. Each job publishes its state in a signal the cards draw from.
//
// Before changing: a video recording owns the transport while it runs (it stops whatever was
// playing, plays the song from the top once, and restores the loop setting after), and owns the
// one animating stage (an arbiter claim of rank "record"). Every path out of a recording, done,
// failed or cancelled, must run its cleanup list, or a stage, a canvas or a listener is left
// behind; cancelling and a failure (the recorder's onError, or the host leaving 'running') run it
// at once, from the warm-up on, so the next recording starts with nothing of this one left. Video frames are composed on a 2D canvas: each animation frame the stage draws the scene
// on its own WebGL canvas, the frame is copied in the same task (the WebGL buffer is only
// readable there), and the title card is drawn on top; the recorder captures the 2D canvas.

import { signal } from '@preact/signals';
import { canRecordVideo, fileNameFor, pickVideoType, recordVideo, saveBlob, type VideoRecording } from '../../audio';
import { type Song } from '../../contracts';
import { createStage } from '../../viz';
import { toast } from '../kit';
import { type AppLike } from '../scene/app';
import { stageArbiter } from '../scene/arbiter';
import { restoreStudioLoop } from '../scene/transport';
import { registerStage } from '../scene/useStage';
import { type ExportRange, formatBytes, rangeSeconds } from './format';
import { IDLE, type RecordState, isBusy, recordStep } from './recording';
import { createTitleCard } from './titleCard';
import { VIDEO_FPS, VIDEO_TAIL_SECONDS, type VideoSize, videoExtension } from './video';
import { withWebmDuration } from './webm';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** A message as a sentence: trimmed, with a full stop if it has no end mark of its own. */
function asSentence(message: string): string {
  const m = message.trim();
  return /[.!?]$/.test(m) ? m : `${m}.`;
}

function rangeTitle(song: Song, range: ExportRange): string {
  if (range.kind === 'song') return song.title;
  const name = song.sections[range.section]?.name ?? 'section';
  return `${song.title} ${name}`;
}

// ------------------------------------------------------------------------------------- WAV

export interface WavState {
  phase: 'idle' | 'rendering' | 'done' | 'failed' | 'cancelled';
  /** 0..1, or null before the first progress report. */
  fraction: number | null;
  /** Seconds since the render began. */
  elapsed: number;
  fileName: string;
  bytes: number;
  message: string;
}

const WAV_IDLE: WavState = { phase: 'idle', fraction: null, elapsed: 0, fileName: '', bytes: 0, message: '' };

export function createWavJob(app: AppLike) {
  const state = signal<WavState>(WAV_IDLE);
  let abort: AbortController | null = null;
  let last: { blob: Blob; fileName: string } | null = null;

  async function start(range: ExportRange): Promise<void> {
    if (state.peek().phase === 'rendering') return;
    const song = app.store.song.peek();
    const controller = new AbortController();
    abort = controller;
    const t0 = performance.now();
    let fraction: number | null = null;
    state.value = { ...WAV_IDLE, phase: 'rendering' };
    // Publish progress four times a second, not on every report, so screen readers do not chatter.
    const timer = setInterval(() => {
      if (state.peek().phase === 'rendering') state.value = { ...state.peek(), fraction, elapsed: (performance.now() - t0) / 1000 };
    }, 250);
    try {
      const opts = range.kind === 'section'
        ? { section: range.section, loops: range.loops, onProgress: (f: number) => { fraction = f; }, signal: controller.signal }
        : { onProgress: (f: number) => { fraction = f; }, signal: controller.signal };
      const blob = await app.host.renderWav(song, opts);
      const fileName = fileNameFor(rangeTitle(song, range), 'wav');
      last = { blob, fileName };
      saveBlob(blob, fileName);
      state.value = { ...WAV_IDLE, phase: 'done', fraction: 1, elapsed: (performance.now() - t0) / 1000, fileName, bytes: blob.size };
      toast(`Saved ${fileName} (${formatBytes(blob.size)}).`, { tone: 'ok' });
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') state.value = { ...WAV_IDLE, phase: 'cancelled' };
      else {
        const message = errorText(e);
        state.value = { ...WAV_IDLE, phase: 'failed', message };
        // The dialog may have been closed while it rendered: say so where it can be seen, as a
        // finished file is.
        toast(`The WAV could not be made: ${message}`, { tone: 'danger' });
      }
    } finally {
      clearInterval(timer);
      if (abort === controller) abort = null;
    }
  }

  return {
    state,
    start,
    cancel(): void {
      abort?.abort();
    },
    /** Offer the last file again (a download the browser blocked or the visitor lost). */
    saveAgain(): void {
      if (last) saveBlob(last.blob, last.fileName);
    },
    get lastBlob(): Blob | null {
      return last?.blob ?? null;
    },
    reset(): void {
      if (state.peek().phase !== 'rendering') state.value = WAV_IDLE;
    },
  };
}

export type WavJob = ReturnType<typeof createWavJob>;

// ----------------------------------------------------------------------------------- video

export interface VideoOptions {
  scene: string;
  size: VideoSize;
  range: ExportRange;
}

export interface VideoResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  /** Seconds between the recorder starting and stopping. */
  seconds: number;
}

/** The container this browser would record into, as a visitor reads it: "WebM", "MP4" or "". */
export function videoFormatName(): string {
  if (typeof MediaRecorder !== 'function') return '';
  const t = pickVideoType((type) => MediaRecorder.isTypeSupported(type));
  return t ? videoExtension(t).toUpperCase() : '';
}

/**
 * The sound to record with the picture: the host's master output held back by its measured output
 * lag (`alignedOutputStream`, plan T07 revision 2), since the picture shows what is heard, which
 * trails what is rendered. One stream, owned and reused by the host: the recorder never stops its
 * track. A host without it (a test double) gives its undelayed output.
 */
function recordedSound(app: AppLike): MediaStream {
  const { host } = app;
  return typeof host.alignedOutputStream === 'function' ? host.alignedOutputStream() : host.outputStream();
}

/**
 * Resolves after `n` animation frames, or at once when the recording is cleaned up first (the
 * cleanup it adds to `cleanup` cancels the wait), so a cancelled warm-up needs no more frames.
 */
function nextFrames(n: number, cleanup: (() => void)[]): Promise<void> {
  return new Promise((resolve) => {
    let left = n;
    let raf = 0;
    const step = (): void => {
      if (--left <= 0) resolve();
      else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    cleanup.push(() => {
      cancelAnimationFrame(raf);
      resolve();
    });
  });
}

export function createVideoJob(app: AppLike) {
  const state = signal<RecordState>(IDLE);
  /** The canvas being recorded, shown as the preview while a recording runs. */
  const preview = signal<HTMLCanvasElement | null>(null);
  /**
   * True once the page was hidden during the latest recording (the picture held still then). It
   * stays with the finished result and is cleared when the next recording starts.
   */
  const hiddenWarning = signal(false);
  let last: VideoResult | null = null;
  let run = 0;
  let current: { stop(): Promise<void>; cancel(): void } | null = null;

  const dispatch = (e: Parameters<typeof recordStep>[1]): void => {
    state.value = recordStep(state.peek(), e);
  };

  async function start(opts: VideoOptions): Promise<void> {
    if (isBusy(state.peek())) return;
    dispatch({ type: 'start' });
    hiddenWarning.value = false;
    const token = ++run;
    const live = (): boolean => token === run;
    const { store, host } = app;
    const song = store.song.peek();
    const cleanup: (() => void)[] = [];
    const clean = (): void => {
      while (cleanup.length > 0) {
        try {
          cleanup.pop()!();
        } catch (e) {
          console.error(e);
        }
      }
    };
    let rec: VideoRecording | null = null;
    // Cancelling works from this moment, warm-up included: it stops the recorder if there is one
    // and runs the cleanup list at once, so the stage claim and the studio's loop are back before
    // a new recording can start. Stop and save is offered only once the recorder runs.
    const handle: { stop(): Promise<void>; cancel(): void } = {
      stop: () => Promise.resolve(),
      cancel: () => {
        if (rec) void rec.stop().catch(() => undefined);
        clean();
      },
    };
    current = handle;
    // A failure while the job runs (the recorder gave up, or the audio host stopped): end the job
    // here and now, release everything, and say what happened. Nothing is saved, since the
    // recorder has no file to give. Late frames, timers and promises of this job then do nothing.
    const abort = (message: string): void => {
      if (!live()) return;
      run++;
      current = null;
      host.stop();
      if (rec) void rec.stop().catch(() => undefined);
      clean();
      preview.value = null;
      dispatch({ type: 'fail', message: `${asSentence(message)} Nothing was saved.` });
    };

    try {
      if (!canRecordVideo()) throw new Error('This browser cannot record video. You can still download the sound as a WAV.');
      if (host.state !== 'running') await host.start();
      if (host.state !== 'running') throw new Error(host.error || 'The sound could not start, so there is nothing to record.');
      await host.resume();
      if (!live()) return;
      // Without a running host there is no sound to record and no clock to end on: a fault, or a
      // host let go, ends the recording at once (the host closes its context on a fault).
      const offState = host.onState?.(() => {
        if (host.state !== 'running') abort(host.error || 'The sound stopped.');
      });
      if (offState) cleanup.push(offState);

      const { width: W, height: H } = opts.size;
      // The scene is drawn at exactly the video's size on a canvas laid out at that size (one
      // CSS pixel per pixel) but never shown; the preview is the 2D canvas the recorder reads.
      const source = document.createElement('canvas');
      source.className = 'ag-rec-source';
      source.setAttribute('aria-hidden', 'true');
      source.style.width = `${W}px`;
      source.style.height = `${H}px`;
      document.body.appendChild(source);
      cleanup.push(() => source.remove());
      const stage = createStage(source, () => host.vizFrame(), {
        scene: opts.scene,
        palette: song.viz.palette,
        pixelRatio: 1,
        maxPixels: W * H,
        onError: (e) => console.error(`Visualizer: ${e.message}`),
      });
      cleanup.push(() => stage.dispose());
      stage.resize();
      if (stage.width !== W || stage.height !== H) throw new Error(`The scene could not be drawn at ${W} by ${H} pixels here.`);

      const out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      out.className = 'ag-rec-preview';
      out.setAttribute('role', 'img');
      out.setAttribute('aria-label', 'Preview of the video being recorded');
      const ctx = out.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('This browser cannot compose the video frames.');
      preview.value = out;

      const claim = stageArbiter.claim('record', () => undefined);
      cleanup.push(() => claim.release());
      let drawing = true;
      cleanup.push(registerStage({ kind: 'record', get running() { return drawing; }, sceneId: stage.sceneId, width: W, height: H, canvas: out }));

      const card = createTitleCard(song.title, W, H);
      let recStart = 0;
      let raf = 0;
      const draw = (): void => {
        raf = requestAnimationFrame(draw);
        stage.renderOnce();
        ctx.drawImage(source, 0, 0, W, H);
        card.draw(ctx, recStart > 0 ? (performance.now() - recStart) / 1000 : 0);
      };
      raf = requestAnimationFrame(draw);
      cleanup.push(() => {
        drawing = false;
        cancelAnimationFrame(raf);
      });
      const onVisibility = (): void => {
        if (document.hidden) hiddenWarning.value = true;
      };
      document.addEventListener('visibilitychange', onVisibility);
      cleanup.push(() => document.removeEventListener('visibilitychange', onVisibility));

      // From silence, from the top: whatever was playing stops and its tails are cut.
      host.stop();
      host.panic();
      const section = opts.range.kind === 'section' ? opts.range.section : 0;
      host.setLoop(opts.range.kind === 'section' ? section : null);
      cleanup.push(() => restoreStudioLoop(app));
      // A few frames first, so the video's first frame is a picture, not an empty canvas.
      await nextFrames(3, cleanup);
      if (!live()) {
        clean();
        return;
      }

      const music = rangeSeconds(song, opts.range);
      const expected = music + VIDEO_TAIL_SECONDS;
      const recording = recordVideo({
        canvas: out,
        audio: recordedSound(app),
        fps: VIDEO_FPS,
        videoBitsPerSecond: opts.size.bitsPerSecond,
        onProgress: (s) => {
          if (live()) dispatch({ type: 'tick', elapsed: s });
        },
        onError: (e) => abort(e.message || 'The recording failed.'),
      });
      rec = recording;
      recStart = performance.now();
      host.play(section, 0, opts.range.kind === 'song');
      const ctxStart = host.context?.currentTime ?? 0;
      dispatch({ type: 'began', expected });

      let ending = false;
      let tailTimer: ReturnType<typeof setTimeout> | null = null;
      const ended = (): void => {
        if (ending || !live()) return;
        ending = true;
        dispatch({ type: 'ended' });
        tailTimer = setTimeout(() => void finish(), VIDEO_TAIL_SECONDS * 1000);
      };
      cleanup.push(() => {
        if (tailTimer !== null) clearTimeout(tailTimer);
      });
      if (opts.range.kind === 'song') cleanup.push(host.onEnded(ended));
      // A section loop has no end of its own: stop the transport when its time is up (on the
      // audio clock). A whole song ends by itself; the same check is its safety net.
      const watch = setInterval(() => {
        const t = (host.context?.currentTime ?? 0) - ctxStart;
        if (opts.range.kind === 'section' ? t >= music : t >= music + 3) {
          host.stop();
          ended();
        }
      }, 50);
      cleanup.push(() => clearInterval(watch));

      let finishing: Promise<void> | null = null;
      const finish = (): Promise<void> => {
        if (finishing) return finishing;
        finishing = (async () => {
          dispatch({ type: 'stop' });
          host.stop();
          try {
            const blob = await recording.stop();
            const seconds = (performance.now() - recStart) / 1000;
            clean();
            if (!live()) return;
            if (blob.size === 0) throw new Error('The recording came out empty.');
            const ext = videoExtension(recording.mimeType);
            const file = ext === 'webm' ? await withWebmDuration(blob, seconds * 1000) : blob;
            const fileName = fileNameFor(rangeTitle(song, opts.range), ext);
            last = { blob: file, fileName, mimeType: recording.mimeType, seconds };
            saveBlob(file, fileName);
            dispatch({ type: 'saved', fileName, bytes: file.size, seconds });
            toast(`Saved ${fileName} (${formatBytes(file.size)}).`, { tone: 'ok' });
          } catch (e) {
            clean();
            if (live()) dispatch({ type: 'fail', message: errorText(e) });
          } finally {
            if (live()) current = null;
          }
        })();
        return finishing;
      };
      handle.stop = finish;
    } catch (e) {
      if (rec) void rec.stop().catch(() => undefined);
      clean();
      if (live()) {
        current = null;
        dispatch({ type: 'fail', message: errorText(e) });
      }
    }
  }

  return {
    state,
    preview,
    hiddenWarning,
    start,
    /** Stop now and save what was recorded. */
    stop(): void {
      void current?.stop();
    },
    /** Give up: stop, save nothing. Safe to call when nothing runs. */
    cancel(): void {
      // Once saving has begun the file is nearly written; let it finish rather than lose it.
      if (!isBusy(state.peek()) || state.peek().phase === 'saving') return;
      run++;
      const c = current;
      current = null;
      c?.cancel();
      app.host.stop();
      dispatch({ type: 'cancel' });
      preview.value = null;
    },
    saveAgain(): void {
      if (last) saveBlob(last.blob, last.fileName);
    },
    get last(): VideoResult | null {
      return last;
    },
    reset(): void {
      if (!isBusy(state.peek())) {
        state.value = IDLE;
        preview.value = null;
        hiddenWarning.value = false;
      }
    },
  };
}

export type VideoJob = ReturnType<typeof createVideoJob>;
