// The audio engine behind src/audio/api.ts: one AudioContext made on the first resume(), a
// foley layer and a generative score on separate gains, and a master chain that cannot clip.
// Every method is safe at any time: before resume(), while suspended, after dispose(), with
// either layer off, or with nonsense for arguments, it does nothing and never throws. The one
// method that reports failure is resume(), through its promise: see below.

import { type AudioEngine, type AudioOptions, type InkTone } from './api';
import { createClock, isOffline, type Clock } from './clock';
import { Foley, type UiKind } from './foley';
import { buildMixer, fade, type Mixer } from './graph';
import { clamp, clamp01, cleanInk, num, VOICE_CAP } from './logic';
import { createRng, splitSeed } from './rng';
import { Score, type ScoreState } from './score';
import { preferPlayback } from './session';
import { newCounters, VoicePool, type Counters } from './voices';

/** A look inside a running engine, for the lab page and scripts/audio-check.mjs. */
export interface AudioStats extends Counters {
  /** Voices sounding at this instant, and the cap they are held under. */
  readonly voices: number;
  readonly voiceCap: number;
  /** Nodes in the fixed graph (buses, reverbs, master chain). */
  readonly fixedNodes: number;
  /** JavaScript timers the engine holds. */
  readonly timers: number;
  readonly offline: boolean;
  readonly sampleRate: number;
  readonly score: ScoreState | null;
}

const inspectors = new WeakMap<AudioEngine, () => AudioStats>();

/** Statistics of an engine made by createAudio(), or null for anything else. */
export function inspectAudio(engine: AudioEngine): AudioStats | null {
  return inspectors.get(engine)?.() ?? null;
}

interface Core {
  readonly ctx: BaseAudioContext;
  readonly mix: Mixer;
  readonly pool: VoicePool;
  readonly foley: Foley;
  readonly score: Score;
  readonly clock: Clock;
}

const UI_KINDS: readonly string[] = ['pick', 'tap', 'save'];
/** Gains open and close over this many seconds: quick, but not a click. */
const SWITCH = 0.03;
/** A context the engine owns is suspended this long after the output has faded. */
const SUSPEND_AFTER_MS = 90;

export function createAudio(options: AudioOptions = {}): AudioEngine {
  const seed = num(options.seed, NaN);
  const baseSeed = Number.isFinite(seed) ? seed : Math.floor(Math.random() * 0x100000000);
  const counters = newCounters();
  const owned = !options.context;
  let ctx: BaseAudioContext | null = options.context ?? null;
  let core: Core | null = null;
  /** The caller's last word was resume(), not suspend(). */
  let wanted = false;
  /** A resume() has succeeded since the last suspend(): the gate is open and the clock runs. */
  let awake = false;
  let disposed = false;
  let foleyOn = true;
  let scoreOn = true;
  let volume = 1;
  let gateOpen = false;
  let palette: readonly InkTone[] = [];
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;

  const offline = (): boolean => ctx !== null && isOffline(ctx);
  /** True when sound can be made right now. An offline context counts as running once started. */
  const live = (): boolean => core !== null && wanted && awake && !disposed && (offline() || core.ctx.state === 'running');

  const cancelSuspend = (): void => {
    if (suspendTimer !== null) clearTimeout(suspendTimer);
    suspendTimer = null;
  };

  const tick = (): void => {
    if (!core || !live()) return;
    try {
      const now = core.ctx.currentTime;
      core.score.pump(now);
      core.foley.tick(now);
      core.pool.sweep(now);
    } catch {
      counters.errors++;
    }
  };

  const build = (context: BaseAudioContext): Core => {
    const mix = buildMixer(context, createRng(splitSeed(baseSeed, 0)));
    const pool = new VoicePool(context, mix.desks, counters);
    const foley = new Foley(mix, pool, createRng(splitSeed(baseSeed, 1)));
    const score = new Score(mix, pool, createRng(splitSeed(baseSeed, 2)));
    score.setPalette(palette);
    score.setEnabled(context.currentTime, scoreOn);
    mix.foleyGate.gain.value = foleyOn ? 1 : 0;
    mix.scoreGate.gain.value = scoreOn ? 1 : 0;
    mix.volume.gain.value = volume;
    mix.gate.gain.value = 0;
    return { ctx: context, mix, pool, foley, score, clock: createClock(context, tick) };
  };

  /** Wrap a method of the contract: it runs only while sound can be made, and never throws. */
  const act = <A extends unknown[]>(fn: (c: Core, now: number, ...args: A) => void) => (...args: A): void => {
    if (!core || !live()) return;
    try {
      fn(core, core.ctx.currentTime, ...args);
    } catch {
      counters.errors++;
    }
  };

  /**
   * resume() keeps to the letter of the contract: its promise resolves once audio can play,
   * and then `running` is true. In every other case the promise rejects and `running` is
   * false: there is no Web Audio here; the browser refused to start the context, or left it
   * suspended; suspend() or dispose() came before it could start; the engine was already
   * disposed. (A browser still waiting for a user gesture leaves its own promise pending, and
   * this one waits with it.) It may always be called again.
   */
  const resume = async (): Promise<void> => {
    if (disposed) throw new Error('Endpaper audio: the engine has been disposed');
    wanted = true;
    cancelSuspend();
    if (!ctx) {
      const Ctor = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
      if (typeof Ctor !== 'function') throw new Error('Endpaper audio: there is no Web Audio here');
      // Before the context exists, so it starts in that session. The page has asked already, in
      // the click; this covers any other caller.
      preferPlayback((globalThis as { navigator?: unknown }).navigator);
      ctx = new Ctor({ latencyHint: 'interactive' });
    }
    const context = ctx;
    core ??= build(context);
    if (!isOffline(context)) {
      // Always ask, whatever the state says. A suspension begun by an earlier suspend() may
      // still be on its way, and a context that reports "running" now would be stopped by it.
      const wake = (context as Partial<AudioContext>).resume;
      let refusal: unknown = null;
      if (typeof wake === 'function') {
        try {
          await wake.call(context);
        } catch (error) {
          refusal = error;
        }
      }
      if (disposed) throw new Error('Endpaper audio: the engine has been disposed');
      if (!wanted) throw new Error('Endpaper audio: suspended again before it could start');
      if (context.state !== 'running') throw refusal instanceof Error ? refusal : new Error(`Endpaper audio: the context is ${context.state}`);
    }
    const c = core;
    if (!c) throw new Error('Endpaper audio: the engine has been disposed');
    try {
      const now = c.ctx.currentTime;
      if (!gateOpen) {
        gateOpen = true;
        fade(c.mix.gate.gain, 0, 1, now, SWITCH);
      }
      c.score.wake(now);
      c.clock.start();
      awake = true;
      tick();
    } catch (error) {
      awake = false;
      counters.errors++;
      throw error;
    }
  };

  const suspend = (): void => {
    if (disposed) return;
    wanted = false;
    awake = false;
    cancelSuspend();
    const c = core;
    if (!c) return;
    try {
      const now = c.ctx.currentTime;
      c.clock.stop();
      c.foley.releaseAll(now);
      c.score.sleep(now);
      if (gateOpen) {
        gateOpen = false;
        fade(c.mix.gate.gain, 1, 0, now, SWITCH);
      }
      if (owned && !isOffline(c.ctx)) {
        suspendTimer = setTimeout(() => {
          suspendTimer = null;
          const sleep = (c.ctx as Partial<AudioContext>).suspend;
          if (wanted || disposed || typeof sleep !== 'function') return;
          // The context stops some time after it is asked to. If sound is wanted again by
          // then (the tab came straight back), a resume() may have run while the context
          // still said "running": start it again, so that this suspension is not the last word.
          const after = (): void => {
            if (wanted && !disposed) resume().catch(() => undefined);
          };
          sleep.call(c.ctx).then(after, after);
        }, SUSPEND_AFTER_MS);
      }
    } catch {
      counters.errors++;
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    wanted = false;
    awake = false;
    cancelSuspend();
    const c = core;
    core = null;
    if (!c) return;
    try {
      c.clock.dispose();
      c.pool.clear();
      c.mix.dispose();
      const close = (c.ctx as Partial<AudioContext>).close;
      if (owned && !isOffline(c.ctx) && typeof close === 'function') close.call(c.ctx).catch(() => undefined);
    } catch {
      counters.errors++;
    }
  };

  const engine: AudioEngine = {
    resume,
    suspend,
    get running(): boolean {
      return live();
    },

    setFoley(on: boolean): void {
      const next = Boolean(on);
      if (next === foleyOn) return;
      foleyOn = next;
      if (!core || disposed) return;
      try {
        const now = core.ctx.currentTime;
        fade(core.mix.foleyGate.gain, next ? 0 : 1, next ? 1 : 0, now, SWITCH);
        if (!next) core.foley.releaseAll(now);
      } catch {
        counters.errors++;
      }
    },

    setScore(on: boolean): void {
      const next = Boolean(on);
      if (next === scoreOn) return;
      scoreOn = next;
      if (!core || disposed) return;
      try {
        const now = core.ctx.currentTime;
        fade(core.mix.scoreGate.gain, next ? 0 : 1, next ? 1 : 0, now, SWITCH);
        core.score.setEnabled(now, next);
      } catch {
        counters.errors++;
      }
    },

    setVolume(v: number): void {
      volume = clamp01(num(v, volume));
      if (!core || disposed) return;
      try {
        // A slider sends many values between two render quanta: only the last should stand.
        const now = core.ctx.currentTime;
        core.mix.volume.gain.cancelScheduledValues(now);
        core.mix.volume.gain.setTargetAtTime(volume, now, 0.02);
      } catch {
        counters.errors++;
      }
    },

    setPalette(inks: readonly InkTone[]): void {
      try {
        palette = Array.isArray(inks) ? inks.map((ink) => cleanInk(ink)) : [];
        core?.score.setPalette(palette);
      } catch {
        counters.errors++;
      }
    },

    drop: act((c, now, e: { x: number; y: number; r: number; ink: InkTone }) => {
      const x = clamp01(num(e.x, 0.5));
      const r = clamp(num(e.r, 0.03), 0.001, 0.5);
      if (foleyOn) c.foley.drop(now, x, r);
      c.score.drop(now, x, r, cleanInk(e.ink));
    }),

    sprinkle: act((c, now, e: { x: number; y: number; count: number; spread: number; ink: InkTone }) => {
      const x = clamp01(num(e.x, 0.5));
      const count = clamp(Math.floor(num(e.count, 0)), 0, 100000);
      const spread = clamp(num(e.spread, 0.3), 0, 4);
      if (count < 1) return;
      if (foleyOn) c.foley.sprinkle(now, x, count, spread);
      c.score.sprinkle(now, x, count, spread, cleanInk(e.ink));
    }),

    strokeStart: act((c, now, e: { id: number; x: number; y: number; tines: number }) => {
      const id = num(e.id, 0);
      const x = clamp01(num(e.x, 0.5));
      const y = clamp01(num(e.y, 0.5));
      const tines = clamp(Math.round(num(e.tines, 1)), 1, 256);
      if (foleyOn) c.foley.strokeStart(now, id, x, tines);
      c.score.strokeStart(now, id, x, y, tines);
    }),

    strokeMove: act((c, now, e: { id: number; x: number; y: number; speed: number }) => {
      const id = num(e.id, 0);
      const x = clamp01(num(e.x, 0.5));
      const y = clamp01(num(e.y, 0.5));
      const speed = clamp(num(e.speed, 0), 0, 20);
      if (foleyOn) c.foley.strokeMove(now, id, x, speed);
      c.score.strokeMove(now, id, x, y, speed);
    }),

    strokeEnd: act((c, now, e: { id: number }) => {
      const id = num(e.id, 0);
      c.foley.strokeEnd(now, id);
      c.score.strokeEnd(now, id);
    }),

    swirl: act((c, now, e: { x: number; y: number; turns: number; duration: number }) => {
      const x = clamp01(num(e.x, 0.5));
      const y = clamp01(num(e.y, 0.5));
      if (foleyOn) c.foley.swirl(now, x, Math.abs(num(e.turns, 1)), num(e.duration, 0.6));
      c.score.swirl(now, x, y);
    }),

    paperLay: act((c, now, progress: number) => {
      if (foleyOn) c.foley.paperLay(now, clamp01(num(progress, 0)));
      c.score.paper(now);
    }),

    paperLift: act((c, now, progress: number) => {
      if (foleyOn) c.foley.paperLift(now, clamp01(num(progress, 0)));
      c.score.paper(now);
    }),

    reveal: act((c, now) => {
      c.score.reveal(now);
    }),

    clear: act((c, now) => {
      if (foleyOn) c.foley.clear(now);
      c.score.clear(now);
    }),

    ui: act((c, now, kind: 'pick' | 'tap' | 'save') => {
      if (foleyOn && UI_KINDS.includes(kind)) c.foley.ui(now, kind as UiKind);
    }),

    dispose,
  };

  inspectors.set(engine, () => ({
    ...counters,
    voices: core ? core.pool.sounding(core.ctx.currentTime) : 0,
    voiceCap: VOICE_CAP,
    fixedNodes: core ? core.mix.size : 0,
    timers: (core ? core.clock.timers : 0) + (suspendTimer === null ? 0 : 1),
    offline: offline(),
    sampleRate: ctx ? ctx.sampleRate : 0,
    score: core ? core.score.state : null,
  }));

  return engine;
}
