// The engine's control flow, run against a strict stand-in for the AudioContext: safe in every
// state, bounded in voices, nodes and timers, and repeatable for a seed. What it sounds like is
// measured in a real browser by scripts/audio-check.mjs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AudioEngine, type InkTone } from '../../../src/audio/api';
import { createAudio, inspectAudio } from '../../../src/audio/engine';
import { STRIPS, VOICE_CAP } from '../../../src/audio/logic';
import { createRng } from '../../../src/audio/rng';
import { asContext, FakeContext } from './fake-context';

const INK: InkTone = { index: 0, hue: 0.08, light: 0.55, chroma: 0.8 };
const INKS: InkTone[] = [INK, { index: 1, hue: 0.62, light: 0.2, chroma: 0.6 }, { index: 2, hue: 0.3, light: 0.85, chroma: 0.3 }];

/** Every method of the contract with sensible arguments. */
function everything(engine: AudioEngine): void {
  engine.setFoley(true);
  engine.setScore(true);
  engine.setVolume(0.8);
  engine.setPalette(INKS);
  events(engine);
}

/** Everything that can happen on the bath, once. */
function events(engine: AudioEngine): void {
  engine.drop({ x: 0.5, y: 0.5, r: 0.05, ink: INK });
  engine.sprinkle({ x: 0.5, y: 0.5, count: 200, spread: 0.6, ink: INK });
  engine.strokeStart({ id: 1, x: 0.2, y: 0.2, tines: 12 });
  engine.strokeMove({ id: 1, x: 0.4, y: 0.3, speed: 1 });
  engine.strokeEnd({ id: 1 });
  engine.strokeStart({ id: 2, x: 0.2, y: 0.2, tines: 1 });
  engine.strokeMove({ id: 2, x: 0.3, y: 0.6, speed: 0.5 });
  engine.strokeEnd({ id: 2 });
  engine.swirl({ x: 0.5, y: 0.5, turns: 2, duration: 0.6 });
  engine.paperLay(0.5);
  engine.paperLay(1);
  engine.paperLift(0.5);
  engine.paperLift(1);
  engine.reveal();
  engine.clear();
  engine.ui('pick');
  engine.ui('tap');
  engine.ui('save');
}

/** The same methods with arguments no bench should ever send. */
function nonsense(engine: AudioEngine): void {
  const e = engine as unknown as Record<string, (...args: unknown[]) => void>;
  const calls: [string, unknown[]][] = [
    ['setFoley', [undefined]],
    ['setScore', [null]],
    ['setVolume', [NaN]],
    ['setVolume', ['loud']],
    ['setVolume', [-3]],
    ['setPalette', [null]],
    ['setPalette', [[null, {}, { hue: NaN }]]],
    ['drop', []],
    ['drop', [null]],
    ['drop', [{}]],
    ['drop', [{ x: NaN, y: Infinity, r: -1, ink: null }]],
    ['sprinkle', [{ x: 2, y: -3, count: 1e12, spread: -1, ink: {} }]],
    ['sprinkle', [{ count: 0.5 }]],
    ['sprinkle', [null]],
    ['strokeStart', [{ id: NaN, tines: -5 }]],
    ['strokeStart', [{ id: 'a', x: 'b', tines: 1e9 }]],
    ['strokeMove', [{ id: 'a', speed: Infinity }]],
    ['strokeMove', []],
    ['strokeEnd', []],
    ['strokeEnd', [{ id: 12345 }]],
    ['swirl', [{ turns: 0, duration: 0 }]],
    ['swirl', [{ turns: -1e9, duration: 1e9 }]],
    ['swirl', [undefined]],
    ['paperLay', [NaN]],
    ['paperLay', [-4]],
    ['paperLift', ['x']],
    ['paperLift', [99]],
    ['ui', ['nope']],
    ['ui', []],
  ];
  for (const [name, args] of calls) e[name]!(...args);
}

/** Let time pass: the context's clock and the timers together. */
function pass(ctx: FakeContext, seconds: number): void {
  const steps = Math.max(1, Math.round(seconds / 0.05));
  for (let i = 0; i < steps; i++) {
    ctx.advance(seconds / steps);
    vi.advanceTimersByTime((seconds / steps) * 1000);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('an engine with nothing to play on', () => {
  it('does nothing and never throws when there is no AudioContext at all', async () => {
    const engine = createAudio({ seed: 1 });
    expect(engine.running).toBe(false);
    expect(() => everything(engine)).not.toThrow();
    expect(() => nonsense(engine)).not.toThrow();
    await expect(engine.resume()).rejects.toThrow(/no Web Audio/);
    expect(engine.running).toBe(false);
    expect(() => everything(engine)).not.toThrow();
    engine.suspend();
    engine.dispose();
    engine.dispose();
    expect(() => everything(engine)).not.toThrow();
    await expect(engine.resume()).rejects.toThrow(/disposed/);
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(inspectAudio(engine)).toMatchObject({ nodes: 0, created: 0, timers: 0, errors: 0, voices: 0, voiceCap: VOICE_CAP });
  });

  it('builds nothing before resume()', () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    everything(engine);
    nonsense(engine);
    expect(ctx.nodes.length).toBe(0);
    expect(ctx.calls).toBe(0);
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    engine.dispose();
    expect(ctx.nodes.length).toBe(0);
  });

  it('inspectAudio knows only engines made here', () => {
    expect(inspectAudio({} as AudioEngine)).toBeNull();
  });
});

describe('a running engine', () => {
  it('resumes the context, runs one timer, and makes sound only while running', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await engine.resume();
    expect(ctx.resumes).toBe(1);
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    const fixed = ctx.nodes.length;
    // The fixed graph: 24 strips, two reverbs, one compressor, one shaper, wired to the output.
    expect(ctx.created('panner').length).toBeGreaterThanOrEqual(VOICE_CAP);
    expect(ctx.created('convolver').length).toBe(2);
    expect(ctx.created('compressor').length).toBe(1);
    expect(ctx.created('shaper').length).toBe(1);
    expect(ctx.destination.inputs.size).toBe(1);
    engine.setScore(false);
    pass(ctx, 0.2);
    const quiet = ctx.nodes.length;
    engine.drop({ x: 0.5, y: 0.5, r: 0.05, ink: INK });
    expect(ctx.nodes.length).toBeGreaterThan(quiet);
    expect(inspectAudio(engine)!.fixedNodes).toBeGreaterThan(40);
    expect(inspectAudio(engine)!.fixedNodes).toBeLessThanOrEqual(fixed);
    engine.dispose();
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(ctx.connected).toBe(0);
    expect(ctx.closes).toBe(0);
    expect(inspectAudio(engine)).toMatchObject({ nodes: 0, timers: 0, errors: 0 });
  });

  it('stops following the context when the browser suspends it', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await engine.resume();
    engine.setScore(false);
    pass(ctx, 0.5);
    ctx.state = 'suspended';
    expect(engine.running).toBe(false);
    const before = ctx.nodes.length;
    events(engine);
    expect(ctx.nodes.length).toBe(before);
    ctx.state = 'running';
    expect(engine.running).toBe(true);
    engine.ui('tap');
    expect(ctx.nodes.length).toBeGreaterThan(before);
    engine.dispose();
  });

  it('does nothing while suspended and comes back on resume', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await engine.resume();
    pass(ctx, 1);
    engine.suspend();
    expect(engine.running).toBe(false);
    pass(ctx, 0.5);
    expect(vi.getTimerCount()).toBe(0);
    // A context that was handed in is not the engine's to suspend.
    expect(ctx.suspends).toBe(0);
    const before = ctx.nodes.length;
    events(engine);
    nonsense(engine);
    pass(ctx, 0.5);
    expect(ctx.nodes.length).toBe(before);
    // The nonsense switched both layers off (null is not on); switch them back.
    engine.setFoley(true);
    engine.setScore(true);
    expect(ctx.nodes.length).toBe(before);
    await engine.resume();
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    pass(ctx, 0.5);
    expect(ctx.nodes.length).toBeGreaterThan(before);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('owns the context it creates: suspends it after the fade, closes it on dispose', async () => {
    const made: FakeContext[] = [];
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        constructor() {
          super();
          made.push(this);
        }
      },
    );
    const engine = createAudio({ seed: 1 });
    expect(made.length).toBe(0);
    await engine.resume();
    expect(made.length).toBe(1);
    const ctx = made[0]!;
    expect(engine.running).toBe(true);
    await engine.resume();
    expect(made.length).toBe(1);
    engine.suspend();
    expect(engine.running).toBe(false);
    expect(ctx.suspends).toBe(0);
    expect(inspectAudio(engine)!.timers).toBe(1);
    pass(ctx, 0.2);
    expect(ctx.suspends).toBe(1);
    expect(ctx.state).toBe('suspended');
    expect(vi.getTimerCount()).toBe(0);
    // Suspend and straight back: the pending suspension is called off.
    await engine.resume();
    engine.suspend();
    await engine.resume();
    pass(ctx, 0.3);
    expect(ctx.suspends).toBe(1);
    expect(engine.running).toBe(true);
    engine.dispose();
    expect(ctx.closes).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    await expect(engine.resume()).rejects.toThrow(/disposed/);
    expect(made.length).toBe(1);
    expect(engine.running).toBe(false);
  });

  it('survives nonsense without throwing and without sending it on to the context', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await engine.resume();
    for (let i = 0; i < 5; i++) {
      expect(() => nonsense(engine)).not.toThrow();
      pass(ctx, 0.3);
    }
    expect(() => everything(engine)).not.toThrow();
    pass(ctx, 3);
    engine.dispose();
    expect(ctx.connected).toBe(0);
  });

  it('with both layers off, events build nothing', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    engine.setFoley(false);
    engine.setScore(false);
    await engine.resume();
    pass(ctx, 1);
    const before = ctx.nodes.length;
    for (let i = 0; i < 20; i++) {
      everything(engine);
      engine.setFoley(false);
      engine.setScore(false);
      pass(ctx, 0.2);
    }
    // everything() switches both on for an instant: only that is allowed to have built voices.
    engine.drop({ x: 0.5, y: 0.5, r: 0.05, ink: INK });
    engine.sprinkle({ x: 0.5, y: 0.5, count: 200, spread: 0.6, ink: INK });
    engine.reveal();
    const quiet = ctx.nodes.length;
    pass(ctx, 5);
    engine.drop({ x: 0.5, y: 0.5, r: 0.05, ink: INK });
    engine.ui('tap');
    engine.clear();
    expect(ctx.nodes.length).toBe(quiet);
    expect(quiet).toBeGreaterThanOrEqual(before);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
  });
});

describe('resume() and the contract: it resolves once audio can play, and otherwise rejects', () => {
  /** An engine that makes its own context, and the contexts it made. */
  function owning(prepare: (ctx: FakeContext) => void = () => {}): { engine: AudioEngine; made: FakeContext[] } {
    const made: FakeContext[] = [];
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        constructor() {
          super();
          prepare(this);
          made.push(this);
        }
      },
    );
    return { engine: createAudio({ seed: 1 }), made };
  }
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };

  it('resolves with running true when the context starts', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await expect(engine.resume()).resolves.toBeUndefined();
    expect(engine.running).toBe(true);
    // Again while running: asked again, still resolves.
    await expect(engine.resume()).resolves.toBeUndefined();
    expect(ctx.resumes).toBe(2);
    expect(vi.getTimerCount()).toBe(1);
    engine.dispose();
  });

  it('rejects, with running false, when the browser refuses to start the context', async () => {
    const ctx = new FakeContext();
    ctx.refuseResume = true;
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await expect(engine.resume()).rejects.toThrow(/will not start audio/);
    expect(engine.running).toBe(false);
    expect(ctx.state).toBe('suspended');
    expect(vi.getTimerCount()).toBe(0);
    const built = ctx.nodes.length;
    events(engine);
    pass(ctx, 1);
    expect(ctx.nodes.length).toBe(built);
    // The visitor makes a gesture, the browser relents: the next resume() works.
    ctx.refuseResume = false;
    await expect(engine.resume()).resolves.toBeUndefined();
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
  });

  it('rejects, with running false, when the context stays suspended', async () => {
    const ctx = new FakeContext();
    ctx.stuck = true;
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    await expect(engine.resume()).rejects.toThrow(/suspended/);
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    // Even if the context then starts by itself, the engine is not running until resume() has
    // succeeded: its output gate is still closed and nothing is ticking.
    ctx.state = 'running';
    expect(engine.running).toBe(false);
    const built = ctx.nodes.length;
    events(engine);
    expect(ctx.nodes.length).toBe(built);
    ctx.stuck = false;
    await expect(engine.resume()).resolves.toBeUndefined();
    expect(engine.running).toBe(true);
    engine.dispose();
  });

  it('rejects when suspend() or dispose() comes before the context has started', async () => {
    const ctx = new FakeContext();
    ctx.lateResume = true;
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    const first = engine.resume();
    engine.suspend();
    ctx.finishResume();
    await expect(first).rejects.toThrow(/suspended again/);
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const second = engine.resume();
    engine.dispose();
    ctx.finishResume();
    await expect(second).rejects.toThrow(/disposed/);
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(ctx.connected).toBe(0);
  });

  it('two resume() calls at once both resolve, and start the engine once', async () => {
    const ctx = new FakeContext();
    ctx.lateResume = true;
    const engine = createAudio({ context: asContext(ctx), seed: 1 });
    const both = Promise.all([engine.resume(), engine.resume()]);
    ctx.finishResume();
    await expect(both).resolves.toEqual([undefined, undefined]);
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    pass(ctx, 1);
    // One pad chord, not two.
    expect(ctx.created('oscillator').length).toBe(6);
    engine.dispose();
  });

  it('a suspension that lands late does not leave the sound off after resume()', async () => {
    const { engine, made } = owning((c) => {
      c.lateSuspend = true;
    });
    await engine.resume();
    const ctx = made[0]!;
    pass(ctx, 1);
    // The tab is hidden: the engine fades, then asks the context to stop. It has not yet.
    engine.suspend();
    pass(ctx, 0.2);
    expect(ctx.suspends).toBe(1);
    expect(ctx.state).toBe('running');
    expect(engine.running).toBe(false);
    // The tab comes straight back. The context says "running", and is asked all the same.
    const resumesBefore = ctx.resumes;
    await engine.resume();
    expect(ctx.resumes).toBe(resumesBefore + 1);
    expect(engine.running).toBe(true);
    // Now the old suspension lands. The engine starts the context again.
    ctx.finishSuspend();
    await settle();
    expect(ctx.resumes).toBe(resumesBefore + 2);
    expect(ctx.state).toBe('running');
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    const before = ctx.nodes.length;
    engine.ui('tap');
    expect(ctx.nodes.length).toBeGreaterThan(before);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
  });

  it('a suspension still waiting on its timer is called off by resume()', async () => {
    const { engine, made } = owning();
    await engine.resume();
    const ctx = made[0]!;
    for (let i = 0; i < 20; i++) {
      engine.suspend();
      pass(ctx, 0.03);
      await engine.resume();
      pass(ctx, 0.03);
    }
    pass(ctx, 1);
    expect(ctx.suspends).toBe(0);
    expect(engine.running).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    engine.dispose();
  });

  it('a late suspension is left alone when sound is still not wanted', async () => {
    const { engine, made } = owning((c) => {
      c.lateSuspend = true;
    });
    await engine.resume();
    const ctx = made[0]!;
    engine.suspend();
    pass(ctx, 0.2);
    const resumes = ctx.resumes;
    ctx.finishSuspend();
    await settle();
    expect(ctx.resumes).toBe(resumes);
    expect(ctx.state).toBe('suspended');
    expect(engine.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    engine.dispose();
  });
});

describe('bursts within one tick', () => {
  /** A running engine that has played for a while, and its node count at rest. */
  async function settled(): Promise<{ ctx: FakeContext; engine: AudioEngine; rest: number }> {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 2 });
    engine.setPalette(INKS);
    await engine.resume();
    pass(ctx, 5);
    return { ctx, engine, rest: inspectAudio(engine)!.nodes };
  }

  /** Pad chords wired up right now: what feeds the two inputs of the pad's filter. */
  const padChords = (ctx: FakeContext): number => [...ctx.created('filter')[0]!.inputs].reduce((n, input) => n + input.inputs.size, 0);

  it('500 switches of the score off and on leave one pad chord fading and one up', async () => {
    const { ctx, engine, rest } = await settled();
    expect(padChords(ctx)).toBe(1);
    let most = 0;
    let mostNodes = 0;
    for (let i = 0; i < 500; i++) {
      engine.setScore(false);
      most = Math.max(most, padChords(ctx));
      engine.setScore(true);
      most = Math.max(most, padChords(ctx));
      mostNodes = Math.max(mostNodes, inspectAudio(engine)!.nodes);
    }
    // The chord that was up is fading, and one new chord is up: never more, and no more nodes
    // than those two chords need.
    expect(most).toBe(2);
    expect(padChords(ctx)).toBe(2);
    expect(mostNodes).toBeLessThanOrEqual(rest + 30);
    expect(ctx.connected).toBeLessThanOrEqual(inspectAudio(engine)!.fixedNodes + rest + 30);
    pass(ctx, 3);
    expect(padChords(ctx)).toBe(1);
    expect(inspectAudio(engine)!.errors).toBe(0);
    // The same with a little time between the switches, so that chords are heard and then cut:
    // one up, one fading, one closing.
    for (const gap of [0.002, 0.011, 0.03, 0.2]) {
      let mostSpaced = 0;
      for (let i = 0; i < 300; i++) {
        engine.setScore(i % 2 === 1);
        mostSpaced = Math.max(mostSpaced, padChords(ctx));
        pass(ctx, gap);
      }
      expect(mostSpaced, `${gap} s apart`).toBeLessThanOrEqual(3);
      engine.setScore(true);
      pass(ctx, 3);
      expect(padChords(ctx), `${gap} s apart`).toBe(1);
    }
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
    expect(ctx.connected).toBe(0);
  });

  it('chords that change faster than they fade never pile up either', async () => {
    const { ctx, engine } = await settled();
    let most = 0;
    for (let i = 0; i < 400; i++) {
      if (i % 3 === 0) engine.clear();
      else if (i % 3 === 1) engine.reveal();
      else engine.suspend();
      await engine.resume();
      most = Math.max(most, padChords(ctx));
      pass(ctx, [0, 0.004, 0.02, 0.3][i % 4]!);
      most = Math.max(most, padChords(ctx));
    }
    expect(most).toBeLessThanOrEqual(3);
    expect(inspectAudio(engine)!.errors).toBe(0);
    pass(ctx, 20);
    expect(padChords(ctx)).toBeLessThanOrEqual(2);
    engine.dispose();
  });

  it('500 of anything in one tick stay bounded', async () => {
    const bursts: [string, (engine: AudioEngine, i: number) => void][] = [
      ['clear', (e) => e.clear()],
      ['reveal', (e) => e.reveal()],
      ['clear and reveal', (e) => (e.clear(), e.reveal())],
      ['drop', (e, i) => e.drop({ x: (i % 10) / 10, y: 0.5, r: 0.05, ink: INKS[i % 3]! })],
      ['sprinkle', (e, i) => e.sprinkle({ x: 0.5, y: 0.5, count: 1 + i, spread: 0.2 + (i % 7) / 10, ink: INKS[i % 3]! })],
      ['swirl', (e) => e.swirl({ x: 0.5, y: 0.5, turns: 2, duration: 0.6 })],
      ['strokes', (e, i) => (e.strokeStart({ id: i, x: 0.2, y: 0.5, tines: 1 + (i % 40) }), e.strokeMove({ id: i, x: 0.3, y: 0.4, speed: 1 }))],
      ['paper', (e, i) => (i % 2 ? e.paperLay(i % 4 === 1 ? 0.2 : 1) : e.paperLift(i % 4 === 0 ? 0.2 : 1))],
      ['ui', (e, i) => e.ui((['pick', 'tap', 'save'] as const)[i % 3]!)],
      ['volume', (e, i) => e.setVolume((i % 10) / 10)],
      ['palette', (e, i) => e.setPalette(INKS.slice(0, 1 + (i % 3)))],
      ['foley off and on', (e) => (e.setFoley(false), e.setFoley(true))],
      ['suspend and resume', (e) => (e.suspend(), void e.resume().catch(() => {}))],
    ];
    for (const [name, burst] of bursts) {
      const { ctx, engine, rest } = await settled();
      let most = 0;
      for (let i = 0; i < 500; i++) {
        burst(engine, i);
        most = Math.max(most, inspectAudio(engine)!.nodes);
      }
      for (let i = 0; i < 8; i++) await Promise.resolve();
      // Voices fill the strips and what is booked ahead on them, and no further.
      expect(most, name).toBeLessThan(400);
      expect(ctx.longestTimeline, name).toBeLessThan(40);
      expect(inspectAudio(engine)!.errors, name).toBe(0);
      engine.setVolume(1);
      pass(ctx, 12);
      expect(inspectAudio(engine)!.nodes, name).toBeLessThanOrEqual(2 * rest + 60);
      expect(engine.running, name).toBe(true);
      engine.dispose();
      expect(ctx.connected, name).toBe(0);
      expect(vi.getTimerCount(), name).toBe(0);
    }
  });
});

/** A long random session of sensible events; returns the engine still running. */
async function randomSession(
  seed: number,
  events: number,
  scriptSeed = 77,
): Promise<{ ctx: FakeContext; engine: AudioEngine; mostVoices: number; mostNodes: number; calls: number; digest: number }> {
  // A fresh fake clock, so that the timer falls the same way against the events every time: a
  // live engine is repeatable only as far as its timer is.
  vi.useRealTimers();
  vi.useFakeTimers();
  const ctx = new FakeContext();
  const engine = createAudio({ context: asContext(ctx), seed });
  const rng = createRng(scriptSeed);
  const ink = (): InkTone => ({ index: Math.floor(rng() * 16), hue: rng(), light: rng(), chroma: rng() });
  engine.setPalette([ink(), ink(), ink()]);
  await engine.resume();
  const strokes = new Map<number, { x: number; y: number }>();
  let nextStroke = 1;
  let mostVoices = 0;
  let mostNodes = 0;
  let sheet = 0;
  for (let i = 0; i < events; i++) {
    const roll = rng();
    if (roll < 0.3) engine.drop({ x: rng(), y: rng(), r: 0.005 + 0.195 * rng() ** 2, ink: ink() });
    else if (roll < 0.36) engine.sprinkle({ x: rng(), y: rng(), count: 1 + Math.floor(rng() * 300), spread: 0.1 + rng(), ink: ink() });
    else if (roll < 0.4 && strokes.size < 6) {
      const at = { x: rng(), y: rng() };
      strokes.set(nextStroke, at);
      engine.strokeStart({ id: nextStroke++, ...at, tines: [1, 1, 4, 12, 48][Math.floor(rng() * 5)]! });
    } else if (roll < 0.8 && strokes.size > 0) {
      const ids = [...strokes.keys()];
      const id = ids[Math.floor(rng() * ids.length)]!;
      const at = strokes.get(id)!;
      const speed = rng() < 0.15 ? 0 : rng() * 2;
      at.x = Math.min(1, Math.max(0, at.x + (rng() - 0.5) * 0.1));
      at.y = Math.min(1, Math.max(0, at.y + (rng() - 0.5) * 0.1));
      engine.strokeMove({ id, ...at, speed });
      if (rng() < 0.06) {
        engine.strokeEnd({ id });
        strokes.delete(id);
      }
    } else if (roll < 0.83) engine.swirl({ x: rng(), y: rng(), turns: 0.5 + rng() * 4, duration: 0.2 + rng() });
    else if (roll < 0.9) {
      sheet = Math.min(1, sheet + rng() * 0.2);
      if (rng() < 0.5) engine.paperLay(sheet);
      else engine.paperLift(sheet);
      if (sheet >= 1) sheet = 0;
    } else if (roll < 0.92) engine.reveal();
    else if (roll < 0.935) engine.clear();
    else if (roll < 0.95) engine.setPalette([ink(), ink()]);
    else if (roll < 0.99) engine.ui((['pick', 'tap', 'save'] as const)[Math.floor(rng() * 3)]!);
    else if (roll < 0.995) {
      engine.setFoley(rng() < 0.5);
      engine.setScore(rng() < 0.5);
    } else {
      engine.setFoley(true);
      engine.setScore(true);
      engine.setVolume(rng());
    }
    pass(ctx, rng() < 0.2 ? 0 : rng() * 0.08);
    const stats = inspectAudio(engine)!;
    mostVoices = Math.max(mostVoices, stats.voices);
    mostNodes = Math.max(mostNodes, stats.nodes);
  }
  return { ctx, engine, mostVoices, mostNodes, calls: ctx.calls, digest: ctx.digest };
}

describe('a long random session', () => {
  it('raises no errors, keeps to the voice cap, bounds its nodes, and leaves nothing behind', async () => {
    const { ctx, engine, mostVoices, mostNodes } = await randomSession(1, 6000);
    const stats = inspectAudio(engine)!;
    expect(stats.errors).toBe(0);
    expect(stats.voiceCap).toBe(VOICE_CAP);
    expect(stats.voicesPeak).toBeLessThanOrEqual(VOICE_CAP);
    expect(mostVoices).toBeLessThanOrEqual(VOICE_CAP + STRIPS.foley + STRIPS.score);
    expect(stats.voicesPeak).toBeGreaterThan(8);
    expect(stats.created).toBeGreaterThan(5000);
    expect(stats.nodesPeak).toBeLessThan(900);
    expect(mostNodes).toBeLessThanOrEqual(stats.nodesPeak);
    expect(stats.timers).toBe(1);
    // Nothing was scheduled in the past, and no parameter's timeline grew without end.
    expect(ctx.lateStarts).toBe(0);
    expect(ctx.longestTimeline).toBeLessThan(400);
    // Left alone, everything but the pad and the fixed graph goes away.
    engine.setFoley(true);
    engine.setScore(true);
    pass(ctx, 30);
    const idle = inspectAudio(engine)!;
    expect(idle.errors).toBe(0);
    expect(idle.nodes).toBeLessThan(120);
    expect(ctx.connected).toBeLessThan(idle.fixedNodes + 120);
    engine.dispose();
    expect(ctx.connected).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(inspectAudio(engine)).toMatchObject({ nodes: 0, timers: 0, voices: 0 });
  });

  it('never feeds one input from more than two connections, except the strips and the pad inputs', async () => {
    const { ctx, engine } = await randomSession(3, 3000);
    const crowded = ctx.nodes.filter((n) => n.peakInputs > 2);
    const strips = crowded.filter((n) => n.kind === 'panner');
    const others = crowded.filter((n) => n.kind !== 'panner');
    // Strips are the first panners made; nothing a voice makes for itself may be crowded.
    const firstPanners = new Set(ctx.created('panner').slice(0, VOICE_CAP));
    for (const n of strips) expect(firstPanners.has(n)).toBe(true);
    expect(strips.length).toBeGreaterThan(0);
    expect(others.length).toBeLessThanOrEqual(2);
    for (const n of others) expect(n.kind).toBe('gain');
    expect(ctx.destination.peakInputs).toBe(1);
    engine.dispose();
  });

  it('is the same, call for call, for the same seed, and different for another', async () => {
    const a = await randomSession(5, 1500);
    const scoreA = inspectAudio(a.engine)!.score;
    a.engine.dispose();
    const b = await randomSession(5, 1500);
    const scoreB = inspectAudio(b.engine)!.score;
    b.engine.dispose();
    const c = await randomSession(6, 1500);
    c.engine.dispose();
    expect(a.calls).toBeGreaterThan(20000);
    expect(b.calls).toBe(a.calls);
    expect(b.digest).toBe(a.digest);
    expect(c.digest).not.toBe(a.digest);
    expect(scoreB).toEqual(scoreA);
  });

  it('with no seed given, two engines differ', async () => {
    const digests = new Set<number>();
    for (let i = 0; i < 3; i++) {
      const ctx = new FakeContext();
      const engine = createAudio({ context: asContext(ctx) });
      await engine.resume();
      pass(ctx, 20);
      digests.add(ctx.digest);
      engine.dispose();
    }
    expect(digests.size).toBe(3);
  });
});

describe('the score, seen through the engine', () => {
  it('moves through chords and plays a rare note of its own on a bare bath', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 4 });
    engine.setFoley(false);
    await engine.resume();
    pass(ctx, 120);
    const score = inspectAudio(engine)!.score!;
    expect(score.bpm).toBeGreaterThanOrEqual(60);
    expect(score.bpm).toBeLessThanOrEqual(72);
    expect(score.fill).toBe(0);
    // 8 to 16 beats a chord at 60 to 72 beats a minute: between 7 and 18 changes in two minutes.
    expect(score.played.chords).toBeGreaterThanOrEqual(7);
    expect(score.played.chords).toBeLessThanOrEqual(19);
    expect(score.played.own).toBeGreaterThanOrEqual(1);
    expect(score.played.own).toBeLessThan(30);
    expect(score.played.drop + score.played.scatter + score.played.strum + score.played.reveal + score.played.bass).toBe(0);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
  });

  it('turns each kind of action into its own kind of note', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 4 });
    engine.setFoley(false);
    await engine.resume();
    pass(ctx, 1);
    const played = () => inspectAudio(engine)!.score!.played;
    engine.drop({ x: 0.5, y: 0.5, r: 0.05, ink: INK });
    expect(played().drop).toBe(1);
    pass(ctx, 1);
    engine.sprinkle({ x: 0.5, y: 0.5, count: 200, spread: 0.6, ink: INK });
    expect(played().scatter).toBe(6);
    pass(ctx, 1);
    // A comb: a roll as it bites, then notes as it travels.
    engine.strokeStart({ id: 1, x: 0.05, y: 0.5, tines: 32 });
    for (let i = 1; i <= 30; i++) {
      engine.strokeMove({ id: 1, x: 0.05 + 0.03 * i, y: 0.5, speed: 0.9 });
      pass(ctx, 1 / 30);
    }
    engine.strokeEnd({ id: 1 });
    expect(played().strum).toBeGreaterThanOrEqual(6 + 2);
    expect(played().strum).toBeLessThan(6 + 12);
    expect(played().glass).toBe(0);
    // A stylus: one held tone, however far it travels.
    engine.strokeStart({ id: 2, x: 0.1, y: 0.9, tines: 1 });
    for (let i = 1; i <= 30; i++) {
      engine.strokeMove({ id: 2, x: 0.1, y: 0.9 - 0.025 * i, speed: 0.75 });
      pass(ctx, 1 / 30);
    }
    engine.strokeEnd({ id: 2 });
    expect(played().glass).toBe(1);
    engine.swirl({ x: 0.5, y: 0.5, turns: 2, duration: 0.6 });
    expect(played().turn).toBe(3);
    pass(ctx, 1);
    expect(inspectAudio(engine)!.score!.fill).toBeGreaterThan(0.1);
    engine.paperLay(0.5);
    expect(inspectAudio(engine)!.score!.held).toBe(true);
    engine.paperLay(1);
    engine.paperLift(1);
    expect(inspectAudio(engine)!.score!.held).toBe(true);
    engine.reveal();
    const after = inspectAudio(engine)!.score!;
    expect(after.held).toBe(false);
    expect(after.played.reveal).toBe(8);
    expect(after.chord).toBe(0);
    pass(ctx, 5);
    engine.clear();
    const cleared = inspectAudio(engine)!.score!;
    expect(cleared.fill).toBe(0);
    expect(cleared.energy).toBe(0);
    expect(cleared.chord).toBe(0);
    expect(inspectAudio(engine)!.errors).toBe(0);
    engine.dispose();
  });

  it('lets go of the paper by itself if no reveal ever comes', async () => {
    const ctx = new FakeContext();
    const engine = createAudio({ context: asContext(ctx), seed: 4 });
    await engine.resume();
    engine.paperLay(0.3);
    expect(inspectAudio(engine)!.score!.held).toBe(true);
    pass(ctx, 10);
    expect(inspectAudio(engine)!.score!.held).toBe(true);
    pass(ctx, 15);
    expect(inspectAudio(engine)!.score!.held).toBe(false);
    engine.dispose();
  });

  it('chooses its key from the palette, and again at each clear', async () => {
    const major = ['mixolydian', 'ionian', 'lydian'];
    const minor = ['dorian', 'aeolian'];
    for (let seed = 1; seed <= 12; seed++) {
      const ctx = new FakeContext();
      const engine = createAudio({ context: asContext(ctx), seed });
      engine.setPalette([{ index: 0, hue: 0.05, light: 0.5, chroma: 0.9 }, { index: 1, hue: 0.1, light: 0.6, chroma: 0.8 }]);
      await engine.resume();
      const warm = inspectAudio(engine)!.score!;
      expect(major).toContain(warm.mode);
      engine.setPalette([{ index: 0, hue: 0.6, light: 0.3, chroma: 0.9 }, { index: 1, hue: 0.55, light: 0.2, chroma: 0.8 }]);
      engine.drop({ x: 0.5, y: 0.5, r: 0.2, ink: INK });
      engine.drop({ x: 0.5, y: 0.5, r: 0.2, ink: INK });
      pass(ctx, 30);
      // Mid-piece the key holds; the new palette is taken up at the clear.
      expect(inspectAudio(engine)!.score!.mode).toBe(warm.mode);
      expect(inspectAudio(engine)!.score!.tonic).toBe(warm.tonic);
      engine.clear();
      const cool = inspectAudio(engine)!.score!;
      expect(minor).toContain(cool.mode);
      expect(cool.tonic % 12).not.toBe(warm.tonic % 12);
      expect(cool.tonic).toBeGreaterThanOrEqual(41);
      expect(cool.tonic).toBeLessThanOrEqual(57);
      engine.dispose();
    }
  });
});
