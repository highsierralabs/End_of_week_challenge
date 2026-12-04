// The audio host: the main-thread owner of the engine (AudioHostApi in contracts/engine.ts,
// architecture sections 4 and 8). It makes the AudioContext and the worklet node on the first
// gesture, carries messages both ways, keeps the transport position moving between engine frames,
// builds the VizFrame, and hands exports to a worker. Browser quirks live here: autoplay rules,
// a suspended or interrupted context, a hidden tab.
//
// Before changing: everything the browser provides comes in through `HostEnv` (browser.ts makes
// the real one), so tests can drive the host with fakes. Three rules carry the correctness bar:
// 1. Calls made before the worklet is ready are remembered (latest song, parameters, loop, play)
//    and replayed in that order once it is; live notes are dropped, as they would be stale.
// 2. Every message to the engine first flushes the coalesced parameter queue, so the engine sees
//    calls in the order they were made.
// 3. Each engine frame is stamped with the exact audio frame it describes (the worklet adds
//    `currentFrame`), and `positionNow` carries the newest stamped position that is not ahead of
//    what is audible now, so the playhead follows the sound and never steps backwards.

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
  /** Counters for the dev page and browser checks. */
  diagnostics(): { frames: number; lastFrameAt: number; audibleTime: number; contextTime: number };
  /** Disconnect, close the context and stop listening. The host cannot be started again. */
  dispose(): Promise<void>;
}

type FrameMsg = Extract<FromEngine, { type: 'frame' }>;
type HostState = AudioHostApi['state'];

const ANCHORS = 16;
const VIZ_QUEUE = 64;
/** Never carry a position further than this past the newest frame (a stalled or hidden worklet). */
const MAX_CARRY = 0.25;
const FFT_SIZE = 2048;
const DEFAULT_RATE = 48000;

interface Anchor {
  at: number;
  pos: Position;
}

export function createHost(env: HostEnv): AudioHost {
  let state: HostState = 'idle';
  let error = '';
  let ctx: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let analyser: AnalyserNode | null = null;
  let streamDest: MediaStreamAudioDestinationNode | null = null;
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

  // Frames.
  const frameListeners = new Set<(frame: FrameMsg) => void>();
  const endedListeners = new Set<() => void>();
  const stateListeners = new Set<() => void>();
  let lastPos: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
  const anchors: Anchor[] = [];
  let lastNow: Position | null = null;
  let lastAudible = 0;
  let frames = 0;
  let lastFrameAt = 0;

  // Visualizer.
  const viz: VizState = createVizState(env.pageSeconds());
  const vizQueue: { at: number; frame: EngineFrame }[] = [];
  let lastVizMs = env.nowMs();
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
    node?.port.postMessage(msg);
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

  const onFrame = (msg: FrameMsg, at: number): void => {
    frames++;
    lastFrameAt = at;
    const pos: Position = { playing: msg.pos.playing, section: msg.pos.section, tick: msg.pos.tick, songTick: msg.pos.songTick };
    const prev = anchors[anchors.length - 1];
    let jump = !prev || !prev.pos.playing || !pos.playing;
    if (!jump && prev) {
      const predicted = carryTo(prev, at, scratch);
      jump = predicted.section !== pos.section || Math.abs(predicted.tick - pos.tick) > 2;
    }
    if (jump) {
      anchors.length = 0;
      lastNow = null;
    }
    anchors.push({ at, pos });
    if (anchors.length > ANCHORS) anchors.shift();
    lastPos = pos;
    if (vizQueue.length >= VIZ_QUEUE) vizQueue.shift();
    vizQueue.push({ at, frame: msg });
    for (const cb of frameListeners) cb(msg);
  };

  const onMessage = (e: MessageEvent<FromWorklet>): void => {
    const data = e.data;
    if ('fault' in data) {
      error = `The sound engine stopped: ${data.fault}`;
      console.error(error);
      setState('failed');
      return;
    }
    const at = data.at / (ctx?.sampleRate ?? DEFAULT_RATE);
    for (const msg of data.msgs) {
      if (msg.type === 'frame') onFrame(msg, at);
      else if (msg.type === 'ended') for (const cb of endedListeners) cb();
    }
  };

  const positionNow = (): Position => {
    const out: Position = { playing: lastPos.playing, section: lastPos.section, tick: lastPos.tick, songTick: lastPos.songTick };
    if (!ctx || !lastPos.playing || anchors.length === 0) return out;
    const t = audibleTime();
    // The newest anchor not ahead of what is heard; the oldest if all are (just after a play).
    let anchor = anchors[0]!;
    for (let i = anchors.length - 1; i >= 0; i--) {
      if (anchors[i]!.at <= t) {
        anchor = anchors[i]!;
        break;
      }
    }
    carryTo(anchor, t, out);
    const last = lastNow;
    if (last && last.playing && out.playing && out.section === last.section && out.tick < last.tick) {
      // A step back within a section is only real when it is a wrap of a looped section; a few
      // ticks back is clock jitter, and the playhead holds instead.
      const len = timing.lengths[out.section] ?? 0;
      if (last.tick - out.tick < len / 2) {
        out.tick = last.tick;
        out.songTick = last.songTick;
      }
    }
    lastNow = { playing: out.playing, section: out.section, tick: out.tick, songTick: out.songTick };
    return out;
  };

  // ------------------------------------------------------------------ start, resume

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
        if (disposed) return;
        const n = env.createNode(c, PROCESSOR_NAME);
        n.port.onmessage = onMessage;
        n.onprocessorerror = () => {
          error = 'The sound engine stopped with an error.';
          setState('failed');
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
        setState('running');
        replay();
        if (c.state !== 'running') void resume();
      } catch (err) {
        fail(err);
      } finally {
        starting = null;
      }
    })();
    return starting;
  };

  const fail = (err: unknown): void => {
    const why = err instanceof Error ? err.message : String(err);
    error = `Sound could not start: ${why || 'the browser refused.'}`;
    console.error(error);
    const c = ctx;
    ctx = null;
    node = null;
    analyser = null;
    streamDest = null;
    pendingSong = song !== null;
    if (c && c.state !== 'closed') void c.close().catch(() => undefined);
    setState('failed');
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
      anchors.length = 0;
      lastNow = null;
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
      pendingPlay = null;
      params.clear();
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
      const dt = Math.max(0, (nowMs - lastVizMs) / 1000);
      lastVizMs = nowMs;
      const pos = positionNow();
      // Engine frames are applied when what they describe is heard, so a kick flashes with its sound.
      const t = ctx ? audibleTime() : Infinity;
      let used = false;
      while (vizQueue.length > 0 && vizQueue[0]!.at <= t + 0.005) {
        const q = vizQueue.shift()!;
        advanceViz(viz, q.frame, song, used ? 0 : dt, pos);
        used = true;
      }
      if (!used) advanceViz(viz, null, song, dt, pos);
      if (analyser && ctx) {
        analyser.getFloatFrequencyData(freq);
        analyser.getFloatTimeDomainData(wave);
        applyAnalyser(viz, freq, wave, ctx.sampleRate, dt);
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
      const c = ctx;
      node?.disconnect();
      node = null;
      analyser = null;
      streamDest = null;
      ctx = null;
      if (c && c.state !== 'closed') await c.close().catch(() => undefined);
      setState('idle');
      stateListeners.clear();
    },
  };
  return host;
}
