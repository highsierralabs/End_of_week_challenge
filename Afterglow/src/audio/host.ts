// The audio host: the main-thread owner of the engine (AudioHostApi in contracts/engine.ts,
// architecture sections 4 and 8). It makes the AudioContext and the worklet node on the first
// gesture, carries messages both ways, keeps the transport position moving between engine frames,
// builds the VizFrame, and hands exports to a worker. Browser quirks live here: autoplay rules,
// a suspended or interrupted context, a hidden tab.
//
// Before changing: everything the browser provides comes in through `HostEnv` (browser.ts makes
// the real one), so tests can drive the host with fakes. Four rules carry the correctness bar:
// 1. Calls made before the worklet is ready are remembered (latest song, parameters, loop, play)
//    and replayed in that order once it is, before anyone hears that the host is running; live
//    notes are dropped, as they would be stale.
// 2. Every message to the engine first flushes the coalesced parameter queue, so the engine sees
//    calls in the order they were made.
// 3. Each engine frame is stamped with the exact audio frame it describes (the worklet adds
//    `currentFrame`), and with the song it was produced under. The playhead (`positionNow`) and the
//    picture (`vizFrame`) take a frame into account only when its sound is heard, playing or
//    stopped, and read its track indices against its own song.
// 4. A fault in the worklet tears everything down as a failed start does: the context is closed,
//    the transport shows stopped, and the next `start()` builds afresh and replays the song. The
//    visitor reads `ENGINE_STOPPED` in `error`, never the exception; the detail goes to the console.

import { type AudioHostApi, type FromEngine, type Position, type Song, type ToEngine, type VizFrame } from '../contracts';
import { type Timing, carryPosition, songTiming } from './position';
import { PROCESSOR_NAME, type FromWorklet } from './protocol';
import { type RenderWavOptions, renderWavIn } from './render';
import { type EngineFrame, type VizState, advanceViz, applyAnalyser, createVizState } from './vizFrame';

/** Everything the host takes from the browser. */
export interface HostEnv {
  /** Make the AudioContext. Called synchronously inside `start`, so inside the user's gesture. */
  createContext(): AudioContext;
  /** URL of the bundled worklet module. */
  workletUrl: string;
  createNode(ctx: AudioContext, name: string): AudioWorkletNode;
  createRenderWorker(): Worker;
  /** Run `cb` before the next paint (requestAnimationFrame, or a timer when the tab is hidden). */
  requestFrame(cb: () => void): void;
  /** Milliseconds on the clock AudioContext.getOutputTimestamp reports in (performance.now). */
  nowMs(): number;
  /** Seconds since the page loaded, for VizFrame.time. */
  pageSeconds(): number;
  /** Subscribe to the page's gestures and its becoming visible again. Returns the unsubscribe. */
  onWake?(cb: () => void): () => void;
}

/** The contract plus what the studio and the dev page use beyond it. */
export interface AudioHost extends AudioHostApi {
  /** Why the host failed, readable by a visitor; empty otherwise. */
  readonly error: string;
  /** The AudioContext's own state ('suspended' after a tab was hidden on some phones), or 'none'. */
  readonly contextState: string;
  /** Resume a suspended context. Call from a gesture; the host also calls it on gestures and when the tab is shown again. */
  resume(): Promise<void>;
  /** Called whenever `state`, `contextState` or `error` changes. Returns the unsubscribe function. */
  onState(cb: () => void): () => void;
  /** The context, the worklet node and the analyser, once running (for the recorder and checks). */
  readonly context: AudioContext | null;
  readonly node: AudioWorkletNode | null;
  readonly analyser: AnalyserNode | null;
  renderWav(song: Song, opts?: RenderWavOptions): Promise<Blob>;
  /**
   * The master output as a MediaStream, held back by the measured output latency (`outputDelay`,
   * the time between the sample rendered and the sample heard) to follow the picture, which shows
   * what is heard. Record this one with a canvas drawn from `vizFrame()`. `outputStream()` is the
   * same sound undelayed, as rendered, so it runs ahead of the picture by about the output latency.
   * One stream, reused; throws before start like `outputStream()`. Each call measures the latency
   * again and moves the delay if it changed by more than 5 ms, so call it once just before a
   * recording starts, not during one.
   *
   * Measured in recorded WebM files (headless Chromium, timestamps read with ffmpeg, plan T07
   * revision 2): at the default latency (about 45 to 54 ms) the picture came 22 to 39 ms before
   * this stream's sound, and 18 to 23 ms after `outputStream()`'s; with about 0.2 to 0.3 s of
   * output latency it came 0 to 127 ms before this stream's sound and 223 to 228 ms after
   * `outputStream()`'s. Neither is exact; this one keeps the error small when the latency is large
   * and puts it on the side where the sound trails the picture.
   */
  alignedOutputStream(): MediaStream;
  /** Seconds `alignedOutputStream()` is held back behind `outputStream()`, as last measured; 0 before. */
  readonly outputDelay: number;
  /** Counters for the dev page and browser checks. */
  diagnostics(): { frames: number; lastFrameAt: number; audibleTime: number; contextTime: number };
  /** Disconnect, close the context and stop listening. The host cannot be started again. */
  dispose(): Promise<void>;
}

type FrameMsg = Extract<FromEngine, { type: 'frame' }>;
type HostState = AudioHostApi['state'];

/** Frames of position history kept (about 0.7 s at 1024-sample frames): more than any output latency. */
const ANCHORS = 32;
const VIZ_QUEUE = 64;
/** Songs sent to the engine whose frames may still be on their way. */
const SENT_SONGS = 8;
/** Never carry a position further than this past the newest frame (a stalled or hidden worklet). */
const MAX_CARRY = 0.25;
const FFT_SIZE = 2048;
const DEFAULT_RATE = 48000;

/**
 * What `error` says after the engine faulted while running. Plain words, no exception text. It is
 * true of the studio as built: its play control starts the host again when it is not running
 * (a new context, the song replayed; a play is never replayed, so play is pressed afresh).
 */
export const ENGINE_STOPPED = 'The sound engine stopped. Press play to start it again.';
/** The aligned stream's delay line: its longest delay, and the least change worth a jump in it. */
const MAX_ALIGN = 0.5;
const ALIGN_STEP = 0.005;

interface Anchor {
  /** Context time (seconds) of the audio this position describes. */
  at: number;
  pos: Position;
  /** True when this frame does not follow on from the one before (play, seek, stop to play). */
  jump: boolean;
}

export function createHost(env: HostEnv): AudioHost {
  let state: HostState = 'idle';
  let error = '';
  let ctx: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let analyser: AnalyserNode | null = null;
  let streamDest: MediaStreamAudioDestinationNode | null = null;
  let alignDelay: DelayNode | null = null;
  let alignDest: MediaStreamAudioDestinationNode | null = null;
  let outputDelay = 0;
  let starting: Promise<void> | null = null;
  let disposed = false;
  let unwake: (() => void) | null = null;

  // What the studio has asked for, kept for replay before the worklet is ready.
  let song: Song | null = null;
  let timing: Timing = songTiming(null);
  let loop: number | null = null;
  let loopSet = false;
  let pendingSong = false;
  let pendingPlay: { section?: number; tick?: number; once?: boolean } | null = null;
  let playedOnce = false;
  const params = new Map<string, { target: string; id: string; value: number }>();
  let paramsScheduled = false;
  /** Songs posted to the current node, numbered as the worklet counts them (protocol.ts). */
  let songsSent = 0;
  const sentSongs: { n: number; song: Song }[] = [];

  // Frames.
  const frameListeners = new Set<(frame: FrameMsg) => void>();
  const endedListeners = new Set<() => void>();
  const stateListeners = new Set<() => void>();
  let lastPos: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
  const anchors: Anchor[] = [];
  let lastNow: Position | null = null;
  let lastAnchor: Anchor | null = null;
  let lastAudible = 0;
  let frames = 0;
  let lastFrameAt = 0;

  // Visualizer.
  const viz: VizState = createVizState(env.pageSeconds());
  const vizQueue: { at: number; frame: EngineFrame; song: Song | null }[] = [];
  let lastVizMs = env.nowMs();
  /** The audible context time the picture has been advanced to, or null before the first draw. */
  let vizClock: number | null = null;
  let freq: Float32Array<ArrayBuffer> = new Float32Array(FFT_SIZE / 2);
  let wave: Float32Array<ArrayBuffer> = new Float32Array(FFT_SIZE);

  const notify = (): void => {
    for (const cb of stateListeners) cb();
  };
  const setState = (next: HostState): void => {
    if (state === next) return;
    state = next;
    notify();
  };

  const post = (msg: ToEngine): void => {
    if (!node) return;
    node.port.postMessage(msg);
    if (msg.type === 'song') {
      songsSent++;
      sentSongs.push({ n: songsSent, song: msg.song });
      if (sentSongs.length > SENT_SONGS) sentSongs.shift();
    }
  };

  const flushParams = (): void => {
    paramsScheduled = false;
    if (!node || params.size === 0) return;
    for (const p of params.values()) post({ type: 'param', target: p.target, id: p.id, value: p.value });
    params.clear();
  };

  /** Send now (flushing parameters first), or remember for replay when not running. */
  const send = (msg: ToEngine): boolean => {
    if (!node || state !== 'running') return false;
    flushParams();
    post(msg);
    return true;
  };

  /** The song the engine had when it produced a batch stamped `songs` (see WorkletBatch.songs). */
  const songFor = (n: number | undefined): Song | null => {
    if (n === undefined) return sentSongs.length > 0 ? sentSongs[sentSongs.length - 1]!.song : song;
    if (n === 0) return null;
    for (let i = sentSongs.length - 1; i >= 0; i--) if (sentSongs[i]!.n === n) return sentSongs[i]!.song;
    return song;
  };

  // ------------------------------------------------------------------ position

  /** The context time of the sample being heard now, on a clock that never goes back. */
  const audibleTime = (): number => {
    if (!ctx) return 0;
    let t = ctx.currentTime;
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
    if (ts && typeof ts.contextTime === 'number' && typeof ts.performanceTime === 'number' && ts.performanceTime > 0 && ts.contextTime > 0) {
      const est = ts.contextTime + (env.nowMs() - ts.performanceTime) / 1000;
      if (est < t) t = est;
    } else {
      const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
      t -= latency;
    }
    if (t < lastAudible) t = lastAudible;
    lastAudible = t;
    return t;
  };

  const carryTo = (anchor: Anchor, t: number, out: Position): Position => {
    let dt = t - anchor.at;
    if (dt > MAX_CARRY) dt = MAX_CARRY;
    return carryPosition(anchor.pos, dt, timing, loop, playedOnce, out);
  };

  const scratch: Position = { playing: false, section: 0, tick: 0, songTick: 0 };

  const onFrame = (msg: FrameMsg, at: number, frameSong: Song | null): void => {
    frames++;
    lastFrameAt = at;
    const pos: Position = { playing: msg.pos.playing, section: msg.pos.section, tick: msg.pos.tick, songTick: msg.pos.songTick };
    const prev = anchors[anchors.length - 1];
    let jump = true;
    if (prev && prev.pos.playing && pos.playing) {
      const predicted = carryTo(prev, at, scratch);
      jump = predicted.section !== pos.section || Math.abs(predicted.tick - pos.tick) > 2;
    } else if (prev && !prev.pos.playing && !pos.playing) {
      jump = false;
    }
    // The history is kept across jumps and stops: an older frame still describes what is heard
    // until the audible clock reaches the newer one.
    anchors.push({ at, pos, jump });
    if (anchors.length > ANCHORS) anchors.shift();
    lastPos = pos;
    if (vizQueue.length >= VIZ_QUEUE) vizQueue.shift();
    vizQueue.push({ at, frame: msg, song: frameSong });
    for (const cb of frameListeners) cb(msg);
  };

  const onMessage = (e: MessageEvent<FromWorklet>): void => {
    const data = e.data;
    if ('fault' in data) {
      fault(data.fault);
      return;
    }
    const at = data.at / (ctx?.sampleRate ?? DEFAULT_RATE);
    const frameSong = songFor(data.songs);
    for (const msg of data.msgs) {
      if (msg.type === 'frame') onFrame(msg, at, frameSong);
      else if (msg.type === 'ended') for (const cb of endedListeners) cb();
    }
  };

  const positionNow = (): Position => {
    const out: Position = { playing: lastPos.playing, section: lastPos.section, tick: lastPos.tick, songTick: lastPos.songTick };
    if (!ctx || anchors.length === 0) return out;
    const t = audibleTime();
    // The newest frame not ahead of what is heard; the oldest if all are (just after a play).
    let anchor = anchors[0]!;
    for (let i = anchors.length - 1; i >= 0; i--) {
      if (anchors[i]!.at <= t) {
        anchor = anchors[i]!;
        break;
      }
    }
    const fresh = anchor !== lastAnchor && anchor.jump;
    lastAnchor = anchor;
    if (!anchor.pos.playing) {
      // A stop is shown when it is heard, at the place the engine stopped.
      out.playing = false;
      out.section = anchor.pos.section;
      out.tick = anchor.pos.tick;
      out.songTick = anchor.pos.songTick;
      lastNow = null;
      return out;
    }
    carryTo(anchor, t, out);
    const last = lastNow;
    if (!fresh && last && last.playing && out.playing && out.section === last.section && out.tick < last.tick) {
      // A step back within a section is only real when it is a wrap of a looped section or a
      // jump the engine made; a few ticks back is clock jitter, and the playhead holds instead.
      const len = timing.lengths[out.section] ?? 0;
      if (last.tick - out.tick < len / 2) {
        out.tick = last.tick;
        out.songTick = last.songTick;
      }
    }
    lastNow = { playing: out.playing, section: out.section, tick: out.tick, songTick: out.songTick };
    return out;
  };

  // ------------------------------------------------------------------ start, resume, teardown

  const resume = async (): Promise<void> => {
    const c = ctx;
    if (!c || c.state === 'running' || c.state === 'closed') return;
    try {
      await c.resume();
    } catch {
      // Without a gesture some browsers refuse; the next gesture tries again.
    }
  };

  const replay = (): void => {
    if (pendingSong && song) post({ type: 'song', song });
    pendingSong = false;
    flushParams();
    if (loopSet) post({ type: 'loop', section: loop });
    if (pendingPlay) post({ type: 'play', ...pendingPlay });
    pendingPlay = null;
  };

  /**
   * Let go of the context, the node and everything learned from them, so a later `start()` builds
   * afresh: the song is queued for replay, the transport shows stopped where it was, and the clock,
   * the position history and the queued pictures start over. Queued parameters and the loop stay.
   */
  const teardown = (): AudioContext | null => {
    const c = ctx;
    const n = node;
    if (n) {
      n.port.onmessage = null;
      n.onprocessorerror = null;
      try {
        n.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    ctx = null;
    node = null;
    analyser = null;
    streamDest = null;
    alignDelay = null;
    alignDest = null;
    outputDelay = 0;
    pendingSong = song !== null;
    songsSent = 0;
    sentSongs.length = 0;
    paramsScheduled = false;
    lastPos = { playing: false, section: lastPos.section, tick: lastPos.tick, songTick: lastPos.songTick };
    viz.pos.playing = false;
    anchors.length = 0;
    lastNow = null;
    lastAnchor = null;
    lastAudible = 0;
    vizQueue.length = 0;
    vizClock = null;
    return c;
  };

  const closeContext = (c: AudioContext | null): void => {
    if (c && c.state !== 'closed') void c.close().catch(() => undefined);
  };

  /**
   * The worklet stopped while running: say so in plain words, keep `detail` (the exception or
   * event) for the console, and make the next start a clean one.
   */
  const fault = (detail: string): void => {
    error = ENGINE_STOPPED;
    console.error(`Afterglow: the sound engine stopped: ${detail}`);
    closeContext(teardown());
    setState('failed');
  };

  const fail = (err: unknown): void => {
    const why = err instanceof Error ? err.message : String(err);
    error = `Sound could not start: ${why || 'the browser refused.'}`;
    console.error(error);
    closeContext(teardown());
    setState('failed');
  };

  const start = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (state === 'running') return resume();
    if (starting) return starting;
    error = '';
    setState('starting');
    let c: AudioContext;
    try {
      // Made and resumed synchronously, inside the gesture, as autoplay rules require.
      c = env.createContext();
      ctx = c;
      void c.resume().catch(() => undefined);
    } catch (err) {
      return Promise.resolve(fail(err));
    }
    c.onstatechange = notify;
    starting = (async () => {
      try {
        await c.audioWorklet.addModule(env.workletUrl);
        if (disposed || ctx !== c) return;
        const n = env.createNode(c, PROCESSOR_NAME);
        // Handlers check that their node is still the host's, so a node let go after a fault
        // cannot report into its successor.
        n.port.onmessage = (e: MessageEvent<FromWorklet>) => {
          if (node === n) onMessage(e);
        };
        n.onprocessorerror = () => {
          if (node === n) fault('the processor reported an error (processorerror)');
        };
        const a = c.createAnalyser();
        a.fftSize = FFT_SIZE;
        a.smoothingTimeConstant = 0;
        n.connect(a);
        n.connect(c.destination);
        node = n;
        analyser = a;
        freq = new Float32Array(a.frequencyBinCount);
        wave = new Float32Array(a.fftSize);
        if (!unwake && env.onWake) unwake = env.onWake(() => void resume());
        // The queue goes out before anyone hears 'running', so a listener that plays at once
        // plays the song it was given (review finding 15).
        replay();
        setState('running');
        if (c.state !== 'running') void resume();
      } catch (err) {
        fail(err);
      } finally {
        starting = null;
      }
    })();
    return starting;
  };

  /** Seconds between the sample rendered now and the sample heard now, 0..MAX_ALIGN. */
  const measureLag = (): number => {
    if (!ctx) return 0;
    const lag = ctx.currentTime - audibleTime();
    return Number.isFinite(lag) ? Math.min(MAX_ALIGN, Math.max(0, lag)) : 0;
  };

  // ------------------------------------------------------------------ the host object

  const host: AudioHost = {
    get state() {
      return state;
    },
    get sampleRate() {
      return ctx?.sampleRate ?? DEFAULT_RATE;
    },
    get error() {
      return error;
    },
    get contextState() {
      return ctx ? ctx.state : 'none';
    },
    get context() {
      return ctx;
    },
    get node() {
      return node;
    },
    get analyser() {
      return analyser;
    },
    get outputDelay() {
      return outputDelay;
    },
    start,
    resume,

    setSong(next: Song) {
      song = next;
      timing = songTiming(next);
      // The song carries every parameter: queued drag values are older than it.
      params.clear();
      if (!send({ type: 'song', song: next })) pendingSong = true;
    },

    setParam(target: string, id: string, value: number) {
      if (!Number.isFinite(value)) return;
      params.set(`${target}\u0000${id}`, { target, id, value });
      if (node && state === 'running' && !paramsScheduled) {
        paramsScheduled = true;
        env.requestFrame(flushParams);
      }
    },

    play(section?: number, tick?: number, once?: boolean) {
      const msg: { section?: number; tick?: number; once?: boolean } = {};
      if (section !== undefined) msg.section = section;
      if (tick !== undefined) msg.tick = tick;
      if (once !== undefined) msg.once = once;
      playedOnce = once === true;
      // The position history stays: what is heard until the play's first frame is still the old
      // sound, and that frame marks itself as a jump.
      if (!send({ type: 'play', ...msg })) pendingPlay = msg;
    },

    stop() {
      pendingPlay = null;
      send({ type: 'stop' });
    },

    setLoop(section: number | null) {
      loop = section;
      loopSet = true;
      send({ type: 'loop', section });
    },

    noteOn(trackId: string, pitch: number, velocity: number) {
      send({ type: 'noteOn', trackId, pitch, velocity });
    },

    noteOff(trackId: string, pitch: number) {
      send({ type: 'noteOff', trackId, pitch });
    },

    panic() {
      // Panic silences sound, not settings: a knob value queued before it still goes first
      // (review finding 16), by the ordinary send path, or with the replay before start.
      pendingPlay = null;
      send({ type: 'panic' });
    },

    onFrame(cb) {
      frameListeners.add(cb);
      return () => frameListeners.delete(cb);
    },
    onEnded(cb) {
      endedListeners.add(cb);
      return () => endedListeners.delete(cb);
    },
    onState(cb) {
      stateListeners.add(cb);
      return () => stateListeners.delete(cb);
    },

    position() {
      return { playing: lastPos.playing, section: lastPos.section, tick: lastPos.tick, songTick: lastPos.songTick };
    },
    positionNow,

    vizFrame(): VizFrame {
      const nowMs = env.nowMs();
      const wall = Math.max(0, (nowMs - lastVizMs) / 1000);
      lastVizMs = nowMs;
      const pos = positionNow();
      let left = wall;
      if (ctx) {
        // Engine frames are applied when what they describe is heard, so a kick flashes with its
        // sound, and in their own time: each one after the audio time between it and the one
        // before (no more in all than the time since the last draw), so a frame heard a while ago
        // shows as long decayed (review finding 19). Each is read against its own song's tracks.
        const t = audibleTime();
        let clock = vizClock ?? t - wall;
        while (vizQueue.length > 0 && vizQueue[0]!.at <= t + 0.005) {
          const q = vizQueue.shift()!;
          let dt = q.at - clock;
          if (dt > left) dt = left;
          if (!(dt > 0)) dt = 0;
          advanceViz(viz, q.frame, q.song, dt, pos);
          left -= dt;
          if (q.at > clock) clock = q.at;
        }
        vizClock = clock > t ? clock : t;
      }
      advanceViz(viz, null, song, left, pos);
      if (analyser && ctx) {
        analyser.getFloatFrequencyData(freq);
        analyser.getFloatTimeDomainData(wave);
        applyAnalyser(viz, freq, wave, ctx.sampleRate, wall);
      }
      return viz.frame;
    },

    outputStream(): MediaStream {
      if (!ctx || !node) throw new Error('Sound has not started yet: press Start first.');
      if (!streamDest) {
        streamDest = ctx.createMediaStreamDestination();
        node.connect(streamDest);
      }
      return streamDest.stream;
    },

    alignedOutputStream(): MediaStream {
      if (!ctx || !node) throw new Error('Sound has not started yet: press Start first.');
      const lag = measureLag();
      if (!alignDelay || !alignDest) {
        alignDelay = ctx.createDelay(1);
        alignDest = ctx.createMediaStreamDestination();
        node.connect(alignDelay);
        alignDelay.connect(alignDest);
        alignDelay.delayTime.value = lag;
        outputDelay = lag;
      } else if (Math.abs(lag - outputDelay) > ALIGN_STEP) {
        alignDelay.delayTime.value = lag;
        outputDelay = lag;
      }
      return alignDest.stream;
    },

    renderWav(s: Song, opts?: RenderWavOptions) {
      return renderWavIn(() => env.createRenderWorker(), s, opts);
    },

    diagnostics() {
      return { frames, lastFrameAt, audibleTime: ctx ? audibleTime() : 0, contextTime: ctx ? ctx.currentTime : 0 };
    },

    async dispose() {
      disposed = true;
      unwake?.();
      unwake = null;
      frameListeners.clear();
      endedListeners.clear();
      const c = teardown();
      if (c && c.state !== 'closed') await c.close().catch(() => undefined);
      setState('idle');
      stateListeners.clear();
    },
  };
  return host;
}
