// The host's logic with a fake browser: start and its states, the replay of calls made before the
// worklet is ready, parameter coalescing and message order, frames and 'ended' to subscribers, the
// position carried between frames (smooth and never backwards), the reused VizFrame, resuming a
// suspended context, and the export worker's cancel path.
import { describe, expect, it, vi } from 'vitest';
import { type FromEngine, type ToEngine } from '../../src/contracts';
import { ENGINE_STOPPED, type HostEnv, createHost } from '../../src/audio/host';
import { type FromWorklet } from '../../src/audio/protocol';
import { renderWavIn } from '../../src/audio/render';
import { pickVideoType } from '../../src/audio/recorder';
import { fileNameFor } from '../../src/audio/download';
import { testSong } from './fixtures';

type Frame = Extract<FromEngine, { type: 'frame' }>;

class FakeNode {
  sent: ToEngine[] = [];
  connections: unknown[] = [];
  port = {
    onmessage: null as ((e: MessageEvent<FromWorklet>) => void) | null,
    postMessage: (m: ToEngine) => {
      this.sent.push(structuredClone(m));
    },
  };
  onprocessorerror: (() => void) | null = null;
  connect(dest: unknown) {
    this.connections.push(dest);
    return dest;
  }
  disconnect() {}
  /** Deliver a batch from the "worklet", stamped with the engine's song count when given. */
  emit(atFrame: number, msgs: FromEngine[], songs?: number) {
    const data: FromWorklet = songs === undefined ? { at: atFrame, msgs } : { at: atFrame, msgs, songs };
    this.port.onmessage?.({ data } as MessageEvent<FromWorklet>);
  }
}

class FakeDelay {
  delayTime = { value: 0 };
  connections: unknown[] = [];
  constructor(readonly max: number) {}
  connect(dest: unknown) {
    this.connections.push(dest);
    return dest;
  }
  disconnect() {}
}

class FakeContext {
  state: AudioContextState = 'suspended';
  sampleRate = 48000;
  currentTime = 0;
  outputLatency = 0;
  baseLatency = 0;
  destination = { kind: 'destination' };
  onstatechange: (() => void) | null = null;
  resumes = 0;
  moduleError: Error | null = null;
  audioWorklet = {
    addModule: async (_url: string) => {
      if (this.moduleError) throw this.moduleError;
    },
  };
  async resume() {
    this.resumes++;
    this.state = 'running';
    this.onstatechange?.();
  }
  closes = 0;
  async close() {
    this.closes++;
    this.state = 'closed';
  }
  createAnalyser() {
    return {
      fftSize: 2048,
      frequencyBinCount: 1024,
      smoothingTimeConstant: 0.8,
      getFloatFrequencyData: (a: Float32Array) => a.fill(-100),
      getFloatTimeDomainData: (a: Float32Array) => a.fill(0),
    };
  }
  createMediaStreamDestination() {
    return { stream: { id: 'stream' } };
  }
  delays: FakeDelay[] = [];
  createDelay(max: number) {
    const d = new FakeDelay(max);
    this.delays.push(d);
    return d;
  }
}

function setup() {
  const ctxs: FakeContext[] = [];
  const nodes: FakeNode[] = [];
  const raf: (() => void)[] = [];
  let wake: (() => void) | null = null;
  let ms = 0;
  let nextModuleError: Error | null = null;
  const env: HostEnv = {
    createContext: () => {
      const c = new FakeContext();
      c.moduleError = nextModuleError;
      ctxs.push(c);
      return c as unknown as AudioContext;
    },
    workletUrl: 'worklet.js',
    createNode: () => {
      const n = new FakeNode();
      nodes.push(n);
      return n as unknown as AudioWorkletNode;
    },
    createRenderWorker: () => {
      throw new Error('no worker in this test');
    },
    requestFrame: (cb) => void raf.push(cb),
    nowMs: () => ms,
    pageSeconds: () => ms / 1000,
    onWake: (cb) => {
      wake = cb;
      return () => (wake = null);
    },
  };
  const host = createHost(env);
  return {
    host,
    ctxs,
    nodes,
    runFrame: () => raf.splice(0).forEach((cb) => cb()),
    wake: () => wake?.(),
    setMs: (v: number) => (ms = v),
    failNextModule: (e: Error | null) => (nextModuleError = e),
  };
}

const frame = (playing: boolean, section: number, tick: number, songTick: number, noteOns: [number, number, number][] = []): Frame => ({
  type: 'frame',
  pos: { playing, section, tick, songTick },
  peaks: [0.5, 0.2, 0.1],
  master: [0.6, 0.6],
  reduction: 0,
  duck: 1,
  noteOns,
});

describe('audio host', () => {
  it('goes idle -> starting -> running, and start is safe to call again', async () => {
    const t = setup();
    const seen: string[] = [];
    t.host.onState(() => seen.push(t.host.state));
    expect(t.host.state).toBe('idle');
    expect(t.host.sampleRate).toBe(48000);
    const p = t.host.start();
    expect(t.host.state).toBe('starting');
    expect(t.host.start()).toBe(p);
    await p;
    expect(t.host.state).toBe('running');
    expect(seen).toContain('starting');
    expect(seen).toContain('running');
    expect(t.ctxs.length).toBe(1);
    expect(t.ctxs[0]!.resumes).toBeGreaterThanOrEqual(1);
    // Node to analyser and to the speakers.
    expect(t.nodes[0]!.connections.length).toBe(2);
    await t.host.start();
    expect(t.ctxs.length).toBe(1);
  });

  it('fails with a readable message and can be started again', async () => {
    const t = setup();
    t.failNextModule(new Error('module did not load'));
    const errors = console.error;
    console.error = () => undefined;
    try {
      await t.host.start();
    } finally {
      console.error = errors;
    }
    expect(t.host.state).toBe('failed');
    expect(t.host.error).toContain('module did not load');
    expect(t.ctxs[0]!.state).toBe('closed');
    t.failNextModule(null);
    await t.host.start();
    expect(t.host.state).toBe('running');
    expect(t.host.error).toBe('');
  });

  it('replays the latest song, parameters, loop and play once running, and drops live notes', async () => {
    const t = setup();
    const a = testSong();
    const b = testSong({ bpm: 100 });
    t.host.setSong(a);
    t.host.setParam('trk-bass', 'mix.gain', -3);
    t.host.setSong(b);
    t.host.setParam('trk-bass', 'mix.gain', -2);
    t.host.setParam('trk-bass', 'mix.gain', -1);
    t.host.setParam('fx', 'duck.depth', 0.5);
    t.host.setLoop(1);
    t.host.noteOn('trk-bass', 40, 1);
    t.host.play(1, 0, true);
    await t.host.start();
    const sent = t.nodes[0]!.sent;
    expect(sent.map((m) => m.type)).toEqual(['song', 'param', 'param', 'loop', 'play']);
    expect((sent[0] as { song: { bpm: number } }).song.bpm).toBe(100);
    expect(sent[1]).toEqual({ type: 'param', target: 'trk-bass', id: 'mix.gain', value: -1 });
    expect(sent[2]).toEqual({ type: 'param', target: 'fx', id: 'duck.depth', value: 0.5 });
    expect(sent[3]).toEqual({ type: 'loop', section: 1 });
    expect(sent[4]).toEqual({ type: 'play', section: 1, tick: 0, once: true });
  });

  it('a stop or panic before start cancels the remembered play', async () => {
    const t = setup();
    t.host.setSong(testSong());
    t.host.play();
    t.host.stop();
    await t.host.start();
    expect(t.nodes[0]!.sent.map((m) => m.type)).toEqual(['song']);
  });

  it('coalesces parameters to one message per animation frame, flushed before anything else', async () => {
    const t = setup();
    await t.host.start();
    const node = t.nodes[0]!;
    for (let v = 0; v < 10; v++) t.host.setParam('trk-arp', 'op1.level', v / 10);
    t.host.setParam('fx', 'reverb.mix', 0.3);
    t.host.setParam('fx', 'reverb.mix', Number.NaN);
    expect(node.sent.length).toBe(0);
    t.runFrame();
    expect(node.sent).toEqual([
      { type: 'param', target: 'trk-arp', id: 'op1.level', value: 0.9 },
      { type: 'param', target: 'fx', id: 'reverb.mix', value: 0.3 },
    ]);
    node.sent.length = 0;
    t.host.setParam('trk-arp', 'op1.level', 0.2);
    t.host.play(0);
    expect(node.sent.map((m) => m.type)).toEqual(['param', 'play']);
    t.runFrame();
    expect(node.sent.length).toBe(2);
    // A new song supersedes queued drag values.
    node.sent.length = 0;
    t.host.setParam('trk-arp', 'op1.level', 0.7);
    t.host.setSong(testSong());
    t.runFrame();
    expect(node.sent.map((m) => m.type)).toEqual(['song']);
    t.host.noteOn('trk-bass', 45, 0.8);
    t.host.noteOff('trk-bass', 45);
    t.host.panic();
    expect(node.sent.slice(1)).toEqual([
      { type: 'noteOn', trackId: 'trk-bass', pitch: 45, velocity: 0.8 },
      { type: 'noteOff', trackId: 'trk-bass', pitch: 45 },
      { type: 'panic' },
    ]);
  });

  it('passes frames and ended to subscribers and keeps the latest position', async () => {
    const t = setup();
    expect(t.host.position()).toEqual({ playing: false, section: 0, tick: 0, songTick: 0 });
    await t.host.start();
    const got: Frame[] = [];
    let ended = 0;
    const off = t.host.onFrame((f) => got.push(f));
    t.host.onEnded(() => ended++);
    t.nodes[0]!.emit(1024, [frame(true, 0, 12, 12)]);
    t.nodes[0]!.emit(2048, [frame(false, 1, 96, 288), { type: 'ended' }]);
    expect(got.length).toBe(2);
    expect(ended).toBe(1);
    expect(t.host.position()).toEqual({ playing: false, section: 1, tick: 96, songTick: 288 });
    off();
    t.nodes[0]!.emit(3072, [frame(false, 1, 96, 288)]);
    expect(got.length).toBe(2);
    expect(t.host.diagnostics().frames).toBe(3);
  });

  it('carries the position between frames by the audio clock, smoothly and never backwards', async () => {
    const t = setup();
    const song = testSong();
    t.host.setSong(song);
    await t.host.start();
    const ctx = t.ctxs[0]!;
    const node = t.nodes[0]!;
    // 120 bpm: 48 ticks a second; a frame every 1024 samples (21.33 ms) carries 1.024 ticks.
    const tps = 48;
    let at = 0;
    let songTick = 0;
    let last = -1;
    const positions: number[] = [];
    for (let k = 0; k < 400; k++) {
      at += 1024;
      songTick = (at / 48000) * tps;
      const wrapped = songTick % 288;
      node.emit(at, [frame(true, wrapped < 192 ? 0 : 1, wrapped < 192 ? wrapped : wrapped - 192, wrapped)]);
      // Three draws between frames; the audible clock trails the rendered one by 10 ms.
      for (let d = 0; d < 3; d++) {
        ctx.currentTime = at / 48000 + d * 0.007;
        ctx.outputLatency = 0.01;
        const p = t.host.positionNow();
        expect(p.playing).toBe(true);
        positions.push(p.songTick);
        const expected = ((ctx.currentTime - 0.01) * tps) % 288;
        expect(Math.abs(p.songTick - expected)).toBeLessThan(0.02);
        if (last >= 0 && p.songTick < last) expect(last - p.songTick).toBeGreaterThan(200); // only the wrap
        last = p.songTick;
      }
    }
    expect(positions.length).toBe(1200);
    // A stop frame stops the playhead where the engine stopped, once the stop is heard (review
    // finding 18): until the audible clock reaches its stamp the playhead still moves.
    node.emit(at + 1024, [frame(false, 0, 5, 5)]);
    expect(t.host.positionNow().playing).toBe(true);
    ctx.currentTime = (at + 1024) / 48000 + 0.011;
    expect(t.host.positionNow()).toEqual({ playing: false, section: 0, tick: 5, songTick: 5 });
  });

  it('holds the playhead rather than step back when a frame arrives late in the clock', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    const node = t.nodes[0]!;
    node.emit(48000, [frame(true, 0, 48, 48)]);
    ctx.currentTime = 1.02;
    const a = t.host.positionNow();
    expect(a.songTick).toBeCloseTo(48.96, 6);
    // The engine's next frame says slightly less than was predicted (a clock wobble).
    node.emit(49024, [frame(true, 0, 48.9, 48.9)]);
    const b = t.host.positionNow();
    expect(b.songTick).toBeGreaterThanOrEqual(a.songTick);
  });

  it('returns one reused VizFrame built from frames and the analyser', async () => {
    const t = setup();
    const song = testSong();
    t.host.setSong(song);
    const before = t.host.vizFrame();
    expect(before.sectionCount).toBe(2);
    await t.host.start();
    t.nodes[0]!.emit(1024, [frame(true, 0, 1, 1, [[0, 0, 1], [2, 69, 0.5]])]);
    t.setMs(16);
    t.ctxs[0]!.currentTime = 1024 / 48000;
    const f = t.host.vizFrame();
    expect(f).toBe(before);
    expect(f.kick).toBe(1);
    expect(f.notes[0]).toMatchObject({ role: 'arp', pitch: 69 });
    expect(f.playing).toBe(true);
    expect(f.spectrum.length).toBe(64);
    expect(f.wave.length).toBe(512);
  });

  it('applies a frame to the picture only when its sound is heard', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.outputLatency = 0.05;
    t.nodes[0]!.emit(48000, [frame(true, 0, 48, 48, [[0, 0, 1]])]);
    ctx.currentTime = 1.0;
    expect(t.host.vizFrame().kick).toBe(0);
    ctx.currentTime = 1.06;
    expect(t.host.vizFrame().kick).toBe(1);
  });

  it('resumes a suspended context on a gesture or when the tab comes back', async () => {
    const t = setup();
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.state = 'suspended';
    const n = ctx.resumes;
    t.wake();
    await Promise.resolve();
    expect(ctx.resumes).toBe(n + 1);
    expect(t.host.contextState).toBe('running');
    t.wake();
    await Promise.resolve();
    expect(ctx.resumes).toBe(n + 1);
  });

  it('gives the output stream only once running, and the same one each time', async () => {
    const t = setup();
    expect(() => t.host.outputStream()).toThrow(/Start/);
    await t.host.start();
    const s = t.host.outputStream();
    expect(t.host.outputStream()).toBe(s);
    expect(t.nodes[0]!.connections.length).toBe(3);
  });

  it('reports a fault from the worklet', async () => {
    const t = setup();
    await t.host.start();
    const errors = console.error;
    console.error = () => undefined;
    try {
      t.nodes[0]!.port.onmessage?.({ data: { fault: 'RangeError: boom' } } as MessageEvent<FromWorklet>);
    } finally {
      console.error = errors;
    }
    expect(t.host.state).toBe('failed');
    expect(t.host.error).toBe(ENGINE_STOPPED);
  });

  it('says a fault in plain words and keeps the exception for the console', async () => {
    for (const how of ['message', 'processorerror'] as const) {
      const t = setup();
      t.host.setSong(testSong());
      await t.host.start();
      const logged: string[] = [];
      const errors = console.error;
      console.error = (...args: unknown[]) => void logged.push(args.map(String).join(' '));
      try {
        if (how === 'message') t.nodes[0]!.port.onmessage?.({ data: { fault: 'TypeError: song.tracks.slice is not a function' } } as MessageEvent<FromWorklet>);
        else t.nodes[0]!.onprocessorerror!();
      } finally {
        console.error = errors;
      }
      expect(t.host.state).toBe('failed');
      expect(t.host.error).toBe('The sound engine stopped. Press play to start it again.');
      expect(t.host.error).not.toMatch(/Error|slice|function|processorerror/);
      expect(logged.length).toBe(1);
      expect(logged[0]).toContain(how === 'message' ? 'TypeError: song.tracks.slice is not a function' : 'processorerror');
      // What the message promises: starting again (what the studio's play control does when the
      // host is not running) brings the sound back with the song, and the play then goes through.
      await t.host.start();
      t.host.play();
      expect(t.host.state).toBe('running');
      expect(t.host.error).toBe('');
      expect(t.nodes[1]!.sent.map((m) => m.type)).toEqual(['song', 'play']);
    }
  });
});

/** Run `fn` with console.error silenced (a fault logs one line on purpose). */
function quiet(fn: () => void): void {
  const errors = console.error;
  console.error = () => undefined;
  try {
    fn();
  } finally {
    console.error = errors;
  }
}

// Review 2026-12-03 (docs/reviews/engine-review-20261203.md): each test is the reviewer's
// demonstration for that finding, moved here with the suite's fakes and its assertion unchanged,
// followed by checks of the same fix from other sides.
describe('audio host, review findings', () => {
  it('review 4: restarting a faulted processor restores the song and recorder output', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const stream = t.host.outputStream();
    t.host.play();
    t.nodes[0]!.emit(48000, [frame(true, 0, 48, 48)]);
    t.setMs(1000);
    t.ctxs[0]!.currentTime = 1;
    t.host.positionNow();
    quiet(() => t.nodes[0]!.onprocessorerror!());
    const afterFault = t.host.position().playing;
    await t.host.start();
    t.host.play();
    const observed = {
      oldContextCloses: t.ctxs[0]!.closes,
      sameStream: t.host.outputStream() === stream,
      messages: t.nodes[1]!.sent.map((m) => m.type),
      audibleTime: t.host.diagnostics().audibleTime,
      playingAfterFault: afterFault,
    };
    expect(observed).toEqual({ oldContextCloses: 1, sameStream: false, messages: ['song', 'play'], audibleTime: 0, playingAfterFault: false });
  });

  it('review 4: a fault reported by the worklet tears down the same way, and the old node is ignored after', async () => {
    const t = setup();
    t.host.setSong(testSong());
    t.host.setLoop(1);
    await t.host.start();
    t.host.play();
    t.nodes[0]!.emit(48000, [frame(true, 0, 48, 48)]);
    t.ctxs[0]!.currentTime = 1;
    quiet(() => t.nodes[0]!.port.onmessage?.({ data: { fault: 'RangeError: boom' } } as MessageEvent<FromWorklet>));
    expect(t.host.state).toBe('failed');
    expect(t.host.error).toBe(ENGINE_STOPPED);
    expect(t.ctxs[0]!.closes).toBe(1);
    expect(t.host.positionNow().playing).toBe(false);
    expect(t.host.vizFrame().playing).toBe(false);
    expect(() => t.host.outputStream()).toThrow(/Start/);
    // A late message from the dead node changes nothing.
    t.nodes[0]!.emit(49024, [frame(true, 0, 49, 49)]);
    expect(t.host.position().playing).toBe(false);
    await t.host.start();
    expect(t.host.state).toBe('running');
    expect(t.host.error).toBe('');
    // The song and the loop come back; the play does not (the visitor presses it again).
    expect(t.nodes[1]!.sent).toEqual([{ type: 'song', song: testSong() }, { type: 'loop', section: 1 }]);
  });

  it('review 15: a running listener can play the queued song', async () => {
    const t = setup();
    t.host.setSong(testSong());
    t.host.onState(() => {
      if (t.host.state === 'running') t.host.play();
    });
    await t.host.start();
    expect(t.nodes[0]!.sent.map((m) => m.type)).toEqual(['song', 'play']);
  });

  it('review 16: panic preserves the last knob value queued before it', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    t.host.setParam('trk-bass', 'mix.gain', -18);
    t.host.panic();
    t.runFrame();
    expect(t.nodes[0]!.sent.map((m) => m.type)).toEqual(['song', 'param', 'panic']);
    expect(t.nodes[0]!.sent[1]).toEqual({ type: 'param', target: 'trk-bass', id: 'mix.gain', value: -18 });
  });

  it('review 16: a panic before start keeps the queued knob value and drops the queued play', async () => {
    const t = setup();
    t.host.setSong(testSong());
    t.host.setParam('trk-bass', 'mix.gain', -18);
    t.host.play();
    t.host.panic();
    await t.host.start();
    expect(t.nodes[0]!.sent.map((m) => m.type)).toEqual(['song', 'param']);
  });

  it('review 18: the stop frame takes effect on the audible clock', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.outputLatency = 0.1;
    t.nodes[0]!.emit(0.98 * 48000, [frame(true, 0, 47.04, 47.04)]);
    t.nodes[0]!.emit(48000, [frame(false, 0, 48, 48)]);
    t.setMs(1000);
    ctx.currentTime = 1;
    const p = t.host.positionNow();
    expect({ playing: p.playing, tick: +p.tick.toFixed(1) }).toEqual({ playing: true, tick: 43.2 });
    // position() is the engine's latest word; the picture follows the playhead.
    expect(t.host.position().playing).toBe(false);
    ctx.currentTime = 1.1;
    expect(t.host.positionNow()).toEqual({ playing: false, section: 0, tick: 48, songTick: 48 });
    expect(t.host.vizFrame().playing).toBe(false);
  });

  it('review 18: a play after a stop starts the playhead when it is heard, from where the engine says', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.outputLatency = 0.05;
    t.nodes[0]!.emit(48000, [frame(false, 0, 30, 30)]);
    ctx.currentTime = 1.06;
    expect(t.host.positionNow()).toEqual({ playing: false, section: 0, tick: 30, songTick: 30 });
    t.host.play(0, 0);
    t.nodes[0]!.emit(48000 + 1024, [frame(true, 0, 0, 0)]);
    // The play is not heard yet.
    expect(t.host.positionNow().playing).toBe(false);
    ctx.currentTime = 1.0213 + 0.05 + 0.01;
    const p = t.host.positionNow();
    expect(p.playing).toBe(true);
    expect(p.tick).toBeCloseTo(0.48, 1);
  });

  it('review 19: an old kick is expired on the first draw after a hidden interval', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    t.host.vizFrame();
    t.nodes[0]!.emit(0.1 * 48000, [frame(true, 0, 4.8, 4.8, [[0, 0, 1]])]);
    for (let i = 1; i <= 45; i++) t.nodes[0]!.emit((0.1 + i / 48) * 48000, [frame(true, 0, 4.8 + i, 4.8 + i)]);
    t.setMs(1100);
    t.ctxs[0]!.currentTime = 1.1;
    expect(t.host.vizFrame().kick).toBe(0);
  });

  it('review 19: a kick heard just now still flashes, decayed by its age, and VizFrame.time follows the wall clock', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const f0 = t.host.vizFrame().time;
    t.nodes[0]!.emit(0.98 * 48000, [frame(true, 0, 47, 47, [[0, 0, 1]])]);
    t.setMs(1000);
    t.ctxs[0]!.currentTime = 1;
    const f = t.host.vizFrame();
    // Heard 20 ms ago: exp(-0.02 / 0.06).
    expect(f.kick).toBeCloseTo(Math.exp(-0.02 / 0.06), 6);
    expect(f.time - f0).toBeCloseTo(1, 9);
  });

  it('review 20: a queued drum frame keeps its track identity across a reorder', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    t.nodes[0]!.emit(48000, [frame(true, 0, 48, 48, [[0, 0, 1]])]);
    const s = testSong();
    s.tracks.reverse();
    t.host.setSong(s);
    t.setMs(1000);
    t.ctxs[0]!.currentTime = 1;
    const v = t.host.vizFrame();
    expect({ kick: v.kick, notes: v.notes.map((n) => n.pitch) }).toEqual({ kick: 1, notes: [] });
  });

  it('review 20: a frame the engine made before a reorder, arriving after it, is read against its own song', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const s = testSong();
    s.tracks.reverse();
    t.host.setSong(s);
    // Stamped by the worklet as made under song 1 (the original order), though song 2 was sent.
    t.nodes[0]!.emit(48000, [frame(true, 0, 48, 48, [[0, 0, 1]])], 1);
    // And one made under song 2: track 2 is now the drums.
    t.nodes[0]!.emit(49024, [frame(true, 0, 49, 49, [[2, 1, 1]])], 2);
    t.setMs(1030);
    t.ctxs[0]!.currentTime = 1.03;
    const v = t.host.vizFrame();
    expect(v.kick).toBeGreaterThan(0.5);
    expect(v.snare).toBeGreaterThan(0.5);
    expect(v.notes.length).toBe(0);
    expect(v.roles).toEqual(s.tracks.map((tr) => tr.role));
  });
});

describe('aligned output stream', () => {
  it('is the master output held back by the output latency, the delay the picture runs behind', async () => {
    const t = setup();
    expect(() => t.host.alignedOutputStream()).toThrow(/Start/);
    expect(t.host.outputDelay).toBe(0);
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.currentTime = 2;
    ctx.outputLatency = 0.05;
    const s = t.host.alignedOutputStream();
    expect(ctx.delays.length).toBe(1);
    const d = ctx.delays[0]!;
    expect(d.delayTime.value).toBeCloseTo(0.05, 9);
    expect(t.host.outputDelay).toBeCloseTo(0.05, 9);
    expect(t.nodes[0]!.connections).toContain(d);
    expect(d.connections.length).toBe(1);
    expect(t.host.alignedOutputStream()).toBe(s);
    expect(t.host.outputStream()).not.toBe(s);
    // A wobble under 5 ms leaves the delay alone; a real change moves it.
    ctx.currentTime = 3;
    ctx.outputLatency = 0.053;
    t.host.alignedOutputStream();
    expect(d.delayTime.value).toBeCloseTo(0.05, 9);
    ctx.currentTime = 4;
    ctx.outputLatency = 0.03;
    t.host.alignedOutputStream();
    expect(d.delayTime.value).toBeCloseTo(0.03, 9);
    expect(ctx.delays.length).toBe(1);
  });

  it('lines up with vizFrame: a kick rendered at X reaches the stream and the picture at X plus the delay', async () => {
    const t = setup();
    t.host.setSong(testSong());
    await t.host.start();
    const ctx = t.ctxs[0]!;
    ctx.outputLatency = 0.04;
    ctx.currentTime = 1;
    t.host.alignedOutputStream();
    const delay = t.host.outputDelay;
    t.host.vizFrame();
    t.nodes[0]!.emit(1.2 * 48000, [frame(true, 0, 57.6, 57.6, [[0, 0, 1]])]);
    ctx.currentTime = 1.2 + delay - 0.006;
    expect(t.host.vizFrame().kick).toBe(0);
    ctx.currentTime = 1.2 + delay;
    expect(t.host.vizFrame().kick).toBe(1);
  });
});

class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  posted: unknown[] = [];
  postMessage(m: unknown) {
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

describe('renderWavIn', () => {
  it('sends the job at 48 kHz, reports progress and resolves with an audio/wav blob', async () => {
    const w = new FakeWorker();
    const progress: number[] = [];
    const p = renderWavIn(() => w as unknown as Worker, testSong(), { section: 1, loops: 2, onProgress: (f) => progress.push(f) });
    expect(w.posted[0]).toMatchObject({ sampleRate: 48000, section: 1, loops: 2 });
    w.reply({ type: 'progress', fraction: 0.5 });
    w.reply({ type: 'done', wav: new ArrayBuffer(48), frames: 1, ms: 1 });
    const blob = await p;
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(48);
    expect(progress).toEqual([0.5]);
    expect(w.terminated).toBe(true);
  });

  it('cancels by terminating the worker', async () => {
    const w = new FakeWorker();
    const ac = new AbortController();
    const p = renderWavIn(() => w as unknown as Worker, testSong(), { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.terminated).toBe(true);
    const done = new AbortController();
    done.abort();
    await expect(renderWavIn(() => new FakeWorker() as unknown as Worker, testSong(), { signal: done.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('review 22: a synchronous render dispatch failure releases its worker', async () => {
    const w = {
      postMessage() {
        throw new Error('dispatch failed');
      },
      terminate: vi.fn(),
    };
    const ctrl = new AbortController();
    const remove = vi.spyOn(ctrl.signal, 'removeEventListener');
    await expect(renderWavIn(() => w as unknown as Worker, testSong(), { signal: ctrl.signal })).rejects.toThrow('dispatch failed');
    expect([w.terminate.mock.calls.length, remove.mock.calls.length]).toEqual([1, 1]);
    remove.mockRestore();
  });

  it('rejects with the worker error and terminates', async () => {
    const w = new FakeWorker();
    const p = renderWavIn(() => w as unknown as Worker, testSong());
    w.reply({ type: 'error', message: 'bad song' });
    await expect(p).rejects.toThrow(/bad song/);
    expect(w.terminated).toBe(true);
  });
});

describe('recorder and download helpers', () => {
  it('picks the first video type the browser supports', () => {
    expect(pickVideoType(() => true)).toBe('video/mp4;codecs=avc1,mp4a');
    expect(pickVideoType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp9,opus');
    expect(pickVideoType((t) => t === 'video/webm')).toBe('video/webm');
    expect(pickVideoType(() => false)).toBeNull();
    expect(
      pickVideoType(() => {
        throw new Error('no');
      }),
    ).toBeNull();
  });

  it('makes a file name from a title', () => {
    expect(fileNameFor('Night drive', 'wav')).toBe('night-drive.wav');
    expect(fileNameFor('  Neon / Rain!! ', '.webm')).toBe('neon-rain.webm');
    expect(fileNameFor('***', 'wav')).toBe('afterglow.wav');
  });
});
